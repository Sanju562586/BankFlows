import { NextRequest, NextResponse } from "next/server";
import { sendOtpEmail } from "@/lib/mailer";
import {
  createCustomerUser,
  deleteUserById,
  findUserByIdentifier,
  generateOtp,
  hashOtp,
} from "@/lib/userStore";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      fullName,
      username,
      email,
      phoneNumber,
      password,
    } = body as {
      fullName?: string;
      username?: string;
      email?: string;
      phoneNumber?: string;
      password?: string;
    };

    if (!fullName?.trim() || fullName.trim().length < 2) {
      return NextResponse.json(
        { message: "Full name is required (min 2 characters)." },
        { status: 400 }
      );
    }
    if (!username?.trim() || username.trim().length < 3) {
      return NextResponse.json(
        { message: "Username is required (min 3 characters)." },
        { status: 400 }
      );
    }
    if (!email?.trim() || !EMAIL_RE.test(email.trim())) {
      return NextResponse.json(
        { message: "A valid email address is required." },
        { status: 400 }
      );
    }
    if (!phoneNumber?.trim() || phoneNumber.trim().length < 8) {
      return NextResponse.json(
        { message: "A valid phone number is required." },
        { status: 400 }
      );
    }
    if (!password || password.length < 6) {
      return NextResponse.json(
        { message: "Password must be at least 6 characters." },
        { status: 400 }
      );
    }

    if (
      (await findUserByIdentifier(username)) ||
      (await findUserByIdentifier(email))
    ) {
      return NextResponse.json(
        { message: "Username or email is already registered." },
        { status: 409 }
      );
    }

    const customerId = `cust-${username
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")}-${Date.now().toString(36).slice(-4)}`;

    const otp = generateOtp();
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    const created = await createCustomerUser({
      username,
      fullName,
      email,
      phoneNumber,
      password,
      accountId: null,
      customerId,
      otpCodeHash: hashOtp(otp),
      otpExpiresAt,
    });

    let delivery;
    try {
      delivery = await sendOtpEmail(
        created.email,
        created.fullName,
        otp
      );
    } catch (mailErr) {
      await deleteUserById(created.id).catch(() => undefined);
      throw mailErr;
    }

    return NextResponse.json(
      {
        requiresVerification: true,
        email: created.email,
        username: created.username,
        deliveredVia: delivery.deliveredVia,
        devOtp: delivery.devOtp,
        message:
          delivery.deliveredVia === "demo"
            ? `Email provider not configured — use the demo OTP below for ${created.email}.`
            : `Verification OTP sent to ${created.email}.`,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        message:
          err instanceof Error
            ? err.message
            : "Registration failed.",
      },
      { status: 500 }
    );
  }
}
