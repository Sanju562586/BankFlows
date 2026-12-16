import { NextRequest, NextResponse } from "next/server";
import { sendOtpEmail } from "@/lib/mailer";
import {
  findUserByIdentifier,
  generateOtp,
  hashOtp,
  setUserOtp,
} from "@/lib/userStore";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { identifier } = body as { identifier?: string };

    if (!identifier?.trim()) {
      return NextResponse.json(
        { message: "Email or username is required." },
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
        { message: "This account is already verified." },
        { status: 400 }
      );
    }

    const otp = generateOtp();
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    await setUserOtp(user.id, hashOtp(otp), otpExpiresAt);

    const delivery = await sendOtpEmail(user.email, user.fullName, otp);

    return NextResponse.json({
      email: user.email,
      deliveredVia: delivery.deliveredVia,
      devOtp: delivery.devOtp,
      message:
        delivery.deliveredVia === "demo"
          ? `Email provider not configured — use the new demo OTP for ${user.email}.`
          : `A new verification OTP was sent to ${user.email}.`,
    });
  } catch (err) {
    return NextResponse.json(
      {
        message:
          err instanceof Error ? err.message : "Failed to resend OTP.",
      },
      { status: 500 }
    );
  }
}
