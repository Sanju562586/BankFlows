import { NextRequest, NextResponse } from "next/server";
import {
  findUserById,
  findUserByIdentifier,
  toPublicUser,
  updateUserAccountId,
} from "@/lib/userStore";

const GATEWAY_URL =
  process.env.BANKFLOW_GATEWAY_URL?.replace(/\/$/, "") ||
  "http://localhost:8080";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      userId?: string;
      identifier?: string;
    };
    const user = body.userId
      ? await findUserById(body.userId)
      : body.identifier
      ? await findUserByIdentifier(body.identifier)
      : undefined;

    if (!user) {
      return NextResponse.json({ message: "User not found." }, { status: 404 });
    }
    if (!user.verified) {
      return NextResponse.json(
        { message: "User is not verified yet." },
        { status: 403 }
      );
    }
    if (user.role !== "ROLE_CUSTOMER") {
      return NextResponse.json({ user: toPublicUser(user), account: null });
    }

    const tokRes = await fetch(`${GATEWAY_URL}/auth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: user.username,
        role: user.role,
      }),
    });
    if (!tokRes.ok) {
      return NextResponse.json(
        { message: "API Gateway unavailable for account provisioning." },
        { status: 503 }
      );
    }
    const tokData = (await tokRes.json()) as { token: string };
    const jwtToken = tokData.token;

    // Check if an account already exists in account-service for this customer
    const listRes = await fetch(`${GATEWAY_URL}/accounts`, {
      headers: { Authorization: `Bearer ${jwtToken}` },
      cache: "no-store",
    });
    let existingAccount: Record<string, unknown> | null = null;
    if (listRes.ok) {
      const allAccounts = (await listRes.json()) as Array<Record<string, unknown>>;
      existingAccount =
        allAccounts.find(
          (a) =>
            (user.accountId && a.id === user.accountId) ||
            a.customerId === user.customerId ||
            String(a.email || "").toLowerCase() === user.email.toLowerCase()
        ) || null;
    }

    if (existingAccount) {
      const resolvedId = String(existingAccount.id);
      const updatedUser =
        user.accountId !== resolvedId
          ? (await updateUserAccountId(user.id, resolvedId)) || user
          : user;
      return NextResponse.json({
        user: toPublicUser(updatedUser),
        account: existingAccount,
        token: jwtToken,
      });
    }

    // Create ₹1,00,000 opening account in account-service
    const createRes = await fetch(`${GATEWAY_URL}/accounts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${jwtToken}`,
      },
      body: JSON.stringify({
        customerId: user.customerId,
        customerName: user.fullName,
        email: user.email,
        phoneNumber: user.phoneNumber,
        currency: "INR",
        initialBalance: 100000,
      }),
    });

    if (!createRes.ok) {
      const errText = await createRes.text();
      return NextResponse.json(
        { message: `Failed to provision live account: ${errText}` },
        { status: createRes.status }
      );
    }

    const createdAccount = (await createRes.json()) as Record<string, unknown>;
    const updatedUser =
      (await updateUserAccountId(user.id, String(createdAccount.id))) || user;

    return NextResponse.json({
      user: toPublicUser(updatedUser),
      account: createdAccount,
      token: jwtToken,
    });
  } catch (err) {
    return NextResponse.json(
      {
        message:
          err instanceof Error ? err.message : "Account provisioning failed.",
      },
      { status: 500 }
    );
  }
}
