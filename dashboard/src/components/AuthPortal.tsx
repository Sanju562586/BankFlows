"use client";

import React, { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Landmark,
  Lock,
  Mail,
  MailCheck,
  Phone,
  Play,
  Radio,
  RefreshCw,
  ShieldCheck,
  User,
} from "lucide-react";
import type {
  RegisterPayload,
  RegisterResult,
  ResendOtpResult,
} from "@/hooks/useBankFlowData";
import type { AuthUser, DashboardMode } from "@/types/bankflow";

interface AuthPortalProps {
  mode: DashboardMode;
  onModeChange: (m: DashboardMode) => void;
  onLogin: (identifier: string, password: string) => Promise<AuthUser>;
  onRegister: (payload: RegisterPayload) => Promise<RegisterResult>;
  onVerifyOtp: (identifier: string, otp: string) => Promise<AuthUser>;
  onResendOtp: (identifier: string) => Promise<ResendOtpResult>;
}

export function AuthPortal({
  mode,
  onModeChange,
  onLogin,
  onRegister,
  onVerifyOtp,
  onResendOtp,
}: AuthPortalProps) {
  const [tab, setTab] = useState<"login" | "signup" | "verify">("login");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Login state
  const [identifier, setIdentifier] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Signup state
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // OTP Verification state
  const [pendingEmail, setPendingEmail] = useState("");
  const [otpInput, setOtpInput] = useState("");
  const [devOtpPreview, setDevOtpPreview] = useState<string | null>(null);

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      await onLogin(identifier, loginPassword);
    } catch (err) {
      const e2 = err as Error & {
        requiresVerification?: boolean;
        email?: string;
      };
      if (e2.requiresVerification && e2.email) {
        setPendingEmail(e2.email);
        setTab("verify");
        setInfoMsg(e2.message);
      } else {
        setError(e2.message || "Authentication failed");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleSignupSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const res = await onRegister({
        fullName,
        username,
        email,
        phoneNumber,
        password,
      });
      setPendingEmail(res.email);
      setDevOtpPreview(res.devOtp || null);
      setInfoMsg(res.message);
      setOtpInput("");
      setTab("verify");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifySubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await onVerifyOtp(pendingEmail, otpInput);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "OTP verification failed"
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleResendOtp() {
    if (!pendingEmail) return;
    setError(null);
    setResending(true);
    try {
      const res = await onResendOtp(pendingEmail);
      setDevOtpPreview(res.devOtp || null);
      setInfoMsg(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to resend OTP");
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-indigo-50/40 px-4 py-10 sm:px-6 lg:px-8">
      {/* Top minimal bar */}
      <div className="mx-auto mb-10 flex max-w-6xl items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white shadow-md shadow-slate-900/15">
            <Landmark className="h-5 w-5" />
          </div>
          <div>
            <span className="text-lg font-bold tracking-tight text-slate-900">
              BankFlow
            </span>
            <span className="ml-2 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
              Digital Banking
            </span>
          </div>
        </div>

        <div className="flex items-center rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
          <button
            type="button"
            onClick={() => onModeChange("live")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              mode === "live"
                ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            Live Backend
          </button>
          <button
            type="button"
            onClick={() => onModeChange("demo")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              mode === "demo"
                ? "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <Play className="h-3.5 w-3.5" />
            Demo Simulator
          </button>
        </div>
      </div>

      {/* Main Split */}
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 lg:grid-cols-12">
        {/* Left Editorial Hero */}
        <div className="space-y-6 lg:col-span-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50/80 px-3 py-1 text-xs font-medium text-emerald-800">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Email-Verified Onboarding · ₹1,00,000 Opening Balance
          </div>

          <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            Modern banking,{" "}
            <span className="bg-gradient-to-r from-indigo-600 to-cyan-600 bg-clip-text text-transparent">
              verified &amp; protected
            </span>{" "}
            in real time.
          </h1>

          <p className="max-w-xl text-base leading-relaxed text-slate-600">
            Verify your email with a one-time 6-digit OTP to unlock your
            BankFlow account with ₹1,00,000 demo balance, transfer funds via
            UPI/IMPS/NEFT, and track every Saga step live.
          </p>

          <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
            {[
              {
                title: "Email OTP Verification",
                desc: "6-digit time-bound OTP sent to your registered email.",
              },
              {
                title: "₹1,00,000 Welcome Credit",
                desc: "Provisioned automatically upon email verification.",
              },
              {
                title: "Hybrid Fraud Shield",
                desc: "XGBoost scoring + Groq LLM review protects every transfer.",
              },
              {
                title: "Role-Based Access",
                desc: "Dedicated Customer Portal & Admin Operations Control Plane.",
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-slate-200/80 bg-white/80 p-3.5 shadow-sm"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <CheckCircle2 className="h-4 w-4 text-indigo-600" />
                  {item.title}
                </div>
                <p className="mt-1 text-xs text-slate-500">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Right Auth Card */}
        <div className="lg:col-span-6">
          <div className="mx-auto max-w-md rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xl shadow-slate-200/60 sm:p-8">
            {tab !== "verify" && (
              <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setTab("login");
                    setError(null);
                    setInfoMsg(null);
                  }}
                  className={`rounded-lg py-2 text-xs font-semibold transition ${
                    tab === "login"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab("signup");
                    setError(null);
                    setInfoMsg(null);
                  }}
                  className={`rounded-lg py-2 text-xs font-semibold transition ${
                    tab === "signup"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Create Account
                </button>
              </div>
            )}

            {error && (
              <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            {infoMsg && (
              <div className="mb-4 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-xs font-medium text-indigo-800">
                {infoMsg}
              </div>
            )}

            {tab === "verify" ? (
              <form onSubmit={handleVerifySubmit} className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <MailCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Verify your email
                    </h2>
                    <p className="text-xs text-slate-500">
                      Enter the 6-digit code sent to{" "}
                      <span className="font-semibold text-slate-700">
                        {pendingEmail}
                      </span>
                    </p>
                  </div>
                </div>

                {devOtpPreview && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                    <div className="font-semibold">
                      Demo Email Preview (SMTP not configured)
                    </div>
                    <div className="mt-1 flex items-center justify-between">
                      <span>Your 6-digit verification OTP:</span>
                      <code className="rounded bg-white px-2 py-0.5 font-mono text-sm font-bold tracking-widest text-slate-900 ring-1 ring-amber-200">
                        {devOtpPreview}
                      </code>
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700">
                    6-Digit OTP Code
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    value={otpInput}
                    onChange={(e) =>
                      setOtpInput(e.target.value.replace(/\D/g, ""))
                    }
                    placeholder="••••••"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.5em] text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/10"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading || otpInput.length !== 6}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-50"
                >
                  {loading
                    ? "Verifying & Activating..."
                    : "Verify OTP & Open Account"}
                  <ArrowRight className="h-4 w-4" />
                </button>

                <div className="flex items-center justify-between pt-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setTab("login");
                      setError(null);
                      setInfoMsg(null);
                    }}
                    className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-slate-800"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to Sign In
                  </button>

                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={resending}
                    className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:text-indigo-500 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${
                        resending ? "animate-spin" : ""
                      }`}
                    />
                    {resending ? "Sending..." : "Resend OTP"}
                  </button>
                </div>
              </form>
            ) : tab === "login" ? (
              <form
                onSubmit={handleLoginSubmit}
                autoComplete="off"
                className="space-y-4"
              >
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700">
                    Username or Email
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      name="login_identifier"
                      autoComplete="off"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="Enter username or email"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-3 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/10"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type={showLoginPassword ? "text" : "password"}
                      name="login_secret"
                      autoComplete="new-password"
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter password"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-10 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword((v) => !v)}
                      aria-label={
                        showLoginPassword ? "Hide password" : "Show password"
                      }
                      className="absolute right-2.5 top-2 rounded-md p-0.5 text-slate-400 transition hover:text-slate-700"
                    >
                      {showLoginPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50"
                >
                  {loading ? "Verifying..." : "Sign In"}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            ) : (
              <form
                onSubmit={handleSignupSubmit}
                autoComplete="off"
                className="space-y-3.5"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Aarav Sharma"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/10"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Username
                    </label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="aarav"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/10"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="aarav@example.com"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-3 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/10"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Phone Number
                  </label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="tel"
                      required
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      placeholder="+91-9876543210"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-3 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/10"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        type={showSignupPassword ? "text" : "password"}
                        autoComplete="new-password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Min 6 chars"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-3 pr-9 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSignupPassword((v) => !v)}
                        aria-label={
                          showSignupPassword ? "Hide password" : "Show password"
                        }
                        className="absolute right-2.5 top-2.5 text-slate-400 transition hover:text-slate-700"
                      >
                        {showSignupPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Confirm
                    </label>
                    <div className="relative">
                      <input
                        type={showConfirmPassword ? "text" : "password"}
                        autoComplete="new-password"
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repeat"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-3 pr-9 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        aria-label={
                          showConfirmPassword
                            ? "Hide confirm password"
                            : "Show confirm password"
                        }
                        className="absolute right-2.5 top-2.5 text-slate-400 transition hover:text-slate-700"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] text-emerald-800">
                  We&apos;ll send a 6-digit OTP to verify your email and credit{" "}
                  <strong>₹1,00,000.00</strong> opening balance.
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-50"
                >
                  {loading
                    ? "Sending Verification OTP..."
                    : "Send Email OTP & Continue"}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
