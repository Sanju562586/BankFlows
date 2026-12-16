import { NextRequest, NextResponse } from "next/server";
import {
  findUserByIdentifier,
  toPublicUser,
  verifyPassword,
} from "@/lib/userStore";

const GATEWAY_URL =
  process.env.BANKFLOW_GATEWAY_URL?.replace(/\/$/, "") ||
  "http://localhost:8080";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { identifier, password } = body as {
      identifier?: string;
      password?: string;
    };

    if (!identifier?.trim() || !password) {
      return NextResponse.json(
        { message: "Username/email and password are required." },
        { status: 400 }
      );
    }

    const user = await findUserByIdentifier(identifier);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return NextResponse.json(
        { message: "Invalid credentials. Please check your username and password." },
        { status: 401 }
      );
    }

    if (!user.verified) {
      return NextResponse.json(
        {
          requiresVerification: true,
          email: user.email,
          username: user.username,
          message:
            "Email verification required. Please enter the OTP sent to your email.",
        },
        { status: 403 }
      );
    }

    let jwtToken: string | null = null;
    let expiresInSeconds = 86400;

    try {
      const tokRes = await fetch(`${GATEWAY_URL}/auth/token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: user.username,
          role: user.role,
        }),
      });
      if (tokRes.ok) {
        const tokData = await tokRes.json();
        jwtToken = tokData.token;
        expiresInSeconds = tokData.expiresInSeconds || 86400;
      }
    } catch {
      // Gateway offline; user can still operate in Demo Mode
    }

    return NextResponse.json({
      user: toPublicUser(user),
      token: jwtToken,
      expiresInSeconds,
    });
  } catch {
    return NextResponse.json(
      { message: "Invalid login request." },
      { status: 400 }
    );
  }
}
