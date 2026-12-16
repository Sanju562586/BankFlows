import { NextRequest, NextResponse } from "next/server";
import {
  findUserByIdentifier,
  hashOtp,
  incrementOtpAttempts,
  markUserVerified,
  toPublicUser,
} from "@/lib/userStore";

const GATEWAY_URL =
  process.env.BANKFLOW_GATEWAY_URL?.replace(/\/$/, "") ||
  "http://localhost:8080";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { identifier, otp, mode = "live" } = body as {
      identifier?: string;
      otp?: string;
      mode?: "live" | "demo";
    };

    if (!identifier?.trim() || !otp?.trim()) {
      return NextResponse.json(
        { message: "Email/username and 6-digit OTP are required." },
        { status: 400 }
      );
    }

    const user = await findUserByIdentifier(identifier);
    if (!user) {
      return NextResponse.json(
        { message: "Account not found." },
        { status: 404 }
      );
    }

    if (user.verified) {
      return NextResponse.json(
        { message: "Email is already verified. Please sign in." },
        { status: 400 }
      );
    }

    if (
      !user.otpCodeHash ||
      !user.otpExpiresAt ||
      new Date(user.otpExpiresAt).getTime() < Date.now()
    ) {
      return NextResponse.json(
        { message: "OTP has expired. Please request a new verification code." },
        { status: 400 }
      );
    }

    if (hashOtp(otp) !== user.otpCodeHash) {
      const attempts = await incrementOtpAttempts(user.id);
      if (attempts >= 5) {
        return NextResponse.json(
          {
            message:
              "Too many invalid OTP attempts. Please click 'Resend OTP' for a new code.",
          },
          { status: 429 }
        );
      }
      return NextResponse.json(
        {
          message: `Invalid OTP code (${5 - attempts} attempts remaining). Please double-check and try again.`,
        },
        { status: 400 }
      );
    }

    let accountId: string | null = user.accountId;
    let jwtToken: string | null = null;
    let expiresInSeconds = 86400;

    // Provision ₹1,00,000 account in Live Backend if Gateway is reachable
    if (mode === "live") {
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

          if (!accountId) {
            const accRes = await fetch(`${GATEWAY_URL}/accounts`, {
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
            if (accRes.ok) {
              const accData = await accRes.json();
              accountId = accData.id;
            }
          }
        }
      } catch {
        // Gateway offline; user still verified for Demo Mode
      }
    }

    const verifiedUser = await markUserVerified(user.id, accountId);
    if (!verifiedUser) {
      return NextResponse.json(
        { message: "Failed to verify account." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      user: toPublicUser(verifiedUser),
      token: jwtToken,
      expiresInSeconds,
      initialBalance: 100000,
    });
  } catch {
    return NextResponse.json(
      { message: "Invalid verification request." },
      { status: 400 }
    );
  }
}
