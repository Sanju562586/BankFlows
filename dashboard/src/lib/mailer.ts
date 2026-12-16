import nodemailer from "nodemailer";

export interface OtpDeliveryResult {
  deliveredVia: "resend" | "sendgrid" | "smtp" | "demo";
  devOtp?: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildHtmlEmail(fullName: string, otp: string): string {
  const safeName = escapeHtml(fullName);
  return `
    <div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;background:#ffffff;color:#0f172a;">
      <h2 style="margin:0 0 8px;font-size:20px;">Verify your BankFlow email</h2>
      <p style="margin:0 0 16px;font-size:14px;color:#475569;">Hello ${safeName}, use the 6-digit code below to verify your email and activate your ₹1,00,000 opening balance:</p>
      <div style="font-family:monospace;font-size:28px;font-weight:700;letter-spacing:6px;text-align:center;padding:14px;border-radius:10px;background:#f8fafc;border:1px solid #cbd5e1;color:#1e293b;">
        ${otp}
      </div>
      <p style="margin:16px 0 0;font-size:12px;color:#64748b;">This OTP expires in 10 minutes.</p>
    </div>
  `;
}

export async function sendOtpEmail(
  toEmail: string,
  fullName: string,
  otp: string
): Promise<OtpDeliveryResult> {
  const from =
    process.env.EMAIL_FROM ||
    process.env.SMTP_FROM ||
    process.env.SMTP_USER ||
    "no-reply@bankflow.in";
  const subject = `${otp} is your BankFlow verification code`;
  const text = `Hello ${fullName},\n\nYour BankFlow email verification OTP is: ${otp}\nThis code expires in 10 minutes.\n\nIf you did not request this, please ignore this email.`;
  const html = buildHtmlEmail(fullName, otp);

  // 1. Resend HTTPS API (works on all cloud/serverless hosts)
  if (process.env.RESEND_API_KEY) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [toEmail],
        subject,
        html,
        text,
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Resend email delivery failed: ${errText}`);
    }
    return { deliveredVia: "resend" };
  }

  // 2. SendGrid HTTPS API
  if (process.env.SENDGRID_API_KEY) {
    const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.SENDGRID_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: toEmail }] }],
        from: { email: from, name: "BankFlow Security" },
        subject,
        content: [
          { type: "text/plain", value: text },
          { type: "text/html", value: html },
        ],
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`SendGrid email delivery failed: ${errText}`);
    }
    return { deliveredVia: "sendgrid" };
  }

  // 3. Standard SMTP via Nodemailer
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const port = Number(process.env.SMTP_PORT || 587);

  if (host && user && pass) {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
    await transporter.sendMail({
      from: `"BankFlow Security" <${from}>`,
      to: toEmail,
      subject,
      text,
      html,
    });
    return { deliveredVia: "smtp" };
  }

  // 4. Local / explicit demo fallback
  const allowDemoOtp =
    process.env.NODE_ENV !== "production" ||
    process.env.ALLOW_DEMO_OTP === "true";

  if (!allowDemoOtp) {
    throw new Error(
      "No email provider configured in production. Set RESEND_API_KEY, SENDGRID_API_KEY, or SMTP_HOST/SMTP_USER/SMTP_PASS."
    );
  }

  console.info(
    `[BankFlow Mailer] Email provider not configured. Demo OTP for ${toEmail}: ${otp}`
  );
  return { deliveredVia: "demo", devOtp: otp };
}
