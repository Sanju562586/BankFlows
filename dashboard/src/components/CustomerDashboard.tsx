"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Bell,
  CheckCircle2,
  Landmark,
  LogOut,
  Play,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { SagaStepper } from "@/components/SagaStepper";
import type {
  AccountResponse,
  AuthUser,
  DashboardMode,
  NotificationRecord,
  PaymentMode,
  PaymentRequest,
  PaymentResponse,
  TransactionStatus,
} from "@/types/bankflow";

interface CustomerDashboardProps {
  user: AuthUser;
  mode: DashboardMode;
  onModeChange: (m: DashboardMode) => void;
  onLogout: () => void;
  onRefreshNow: () => void;
  isLoading: boolean;
  backendError: string | null;
  accounts: AccountResponse[];
  payments: PaymentResponse[];
  notifications: NotificationRecord[];
  onInitiatePayment: (
    req: PaymentRequest,
    idempotencyKey?: string
  ) => Promise<PaymentResponse>;
}

function statusBadge(status: TransactionStatus): string {
  switch (status) {
    case "COMPLETED":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "PENDING_FRAUD_CHECK":
    case "INITIATED":
    case "APPROVED":
      return "border-indigo-200 bg-indigo-50 text-indigo-700";
    case "COMPENSATED":
      return "border-amber-200 bg-amber-50 text-amber-700";
    case "REJECTED":
    case "FRAUD_FLAGGED":
    case "FAILED":
      return "border-rose-200 bg-rose-50 text-rose-700";
    default:
      return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

export function CustomerDashboard({
  user,
  mode,
  onModeChange,
  onLogout,
  onRefreshNow,
  isLoading,
  backendError,
  accounts,
  payments,
  notifications,
  onInitiatePayment,
}: CustomerDashboardProps) {
  const myAccount = useMemo(
    () =>
      accounts.find(
        (a) =>
          a.customerId === user.customerId ||
          (user.accountId && a.id === user.accountId) ||
          a.email.toLowerCase() === user.email.toLowerCase()
      ) || null,
    [accounts, user]
  );

  const otherAccounts = useMemo(
    () => accounts.filter((a) => a.id !== myAccount?.id),
    [accounts, myAccount]
  );

  const myPayments = useMemo(() => {
    if (!myAccount) return [];
    return payments.filter(
      (p) =>
        p.fromAccountId === myAccount.id || p.toAccountId === myAccount.id
    );
  }, [payments, myAccount]);

  const myNotifications = useMemo(() => {
    return notifications.filter(
      (n) =>
        n.customerId === user.customerId ||
        (myAccount && n.customerId === myAccount.id)
    );
  }, [notifications, user.customerId, myAccount]);

  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);
  const selectedTx =
    myPayments.find((p) => p.transactionId === selectedTxId) ||
    myPayments[0] ||
    null;

  // Send Money Form
  const [toAccountId, setToAccountId] = useState("");
  const [amount, setAmount] = useState("2500");
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("UPI");
  const [remarks, setRemarks] = useState("");
  const [sending, setSending] = useState(false);
  const [txMsg, setTxMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!toAccountId && otherAccounts.length > 0) {
      setToAccountId(otherAccounts[0].id);
    }
  }, [otherAccounts, toAccountId]);

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (!myAccount) {
      setTxMsg({
        type: "err",
        text: "Your account is not provisioned yet. Switch to Demo Mode or start the backend.",
      });
      return;
    }
    if (!toAccountId.trim()) {
      setTxMsg({ type: "err", text: "Please enter a recipient account ID." });
      return;
    }
    setSending(true);
    setTxMsg(null);
    try {
      const res = await onInitiatePayment({
        fromAccountId: myAccount.id,
        toAccountId: toAccountId.trim(),
        amount: Number(amount),
        paymentMode,
        remarks: remarks || undefined,
      });
      setSelectedTxId(res.transactionId);
      setTxMsg({
        type: "ok",
        text: `Transfer initiated (${res.transactionId}) · Status: ${res.status}`,
      });
      setRemarks("");
    } catch (err) {
      setTxMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Transfer failed",
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm">
              <Landmark className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-slate-900">
                  BankFlow
                </span>
                <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                  Personal Banking
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Welcome back, {user.fullName}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => onModeChange("live")}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  mode === "live"
                    ? "bg-white text-emerald-700 shadow-sm ring-1 ring-emerald-200"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Radio className="h-3.5 w-3.5" />
                Live
              </button>
              <button
                type="button"
                onClick={() => onModeChange("demo")}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  mode === "demo"
                    ? "bg-white text-amber-700 shadow-sm ring-1 ring-amber-200"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Play className="h-3.5 w-3.5" />
                Demo
              </button>
            </div>

            {mode === "live" && (
              <button
                type="button"
                onClick={onRefreshNow}
                disabled={isLoading}
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`}
                />
                Sync
              </button>
            )}

            <button
              type="button"
              onClick={onLogout}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {mode === "live" && backendError && (
          <div className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800 sm:px-6">
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-2">
              <span>{backendError}</span>
              <button
                type="button"
                onClick={() => onModeChange("demo")}
                className="rounded-lg bg-amber-100 px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-200"
              >
                Use Demo Mode
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* Top Row: Balance Card + Send Money */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Account Card */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 p-6 text-white shadow-lg shadow-slate-900/10 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
                  <Wallet className="h-4 w-4 text-emerald-400" />
                  Primary Savings Account
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                  <ShieldCheck className="h-3 w-3" />
                  Verified
                </span>
              </div>

              <div className="mt-6">
                <div className="text-xs uppercase tracking-wider text-slate-400">
                  Available Balance
                </div>
                <div className="mt-1 font-mono text-3xl font-bold tracking-tight sm:text-4xl">
                  {myAccount
                    ? `₹${Number(myAccount.balance).toLocaleString("en-IN", {
                        minimumFractionDigits: 2,
                      })}`
                    : mode === "demo"
                    ? "₹1,00,000.00"
                    : "Syncing..."}
                </div>
              </div>
            </div>

            <div className="mt-8 grid grid-cols-2 gap-4 border-t border-white/10 pt-4 text-xs">
              <div>
                <div className="text-slate-400">Account ID</div>
                <div className="mt-0.5 font-mono font-semibold text-white">
                  {myAccount?.id || "Pending Sync"}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Account Number</div>
                <div className="mt-0.5 font-mono font-semibold text-white">
                  {myAccount?.accountNumber || "4091••••••"}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Account Holder</div>
                <div className="mt-0.5 font-medium text-white">
                  {user.fullName}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Registered Phone</div>
                <div className="mt-0.5 font-mono text-slate-200">
                  {user.phoneNumber}
                </div>
              </div>
            </div>
          </div>

          {/* Send Money Form */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Send Money
                </h2>
                <p className="text-xs text-slate-500">
                  Instant idempotent transfers protected by AI Fraud Detection
                </p>
              </div>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600">
                UPI ≤ ₹1L · IMPS ≤ ₹5L · NEFT
              </span>
            </div>

            <form onSubmit={handleTransfer} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700">
                    Recipient Account ID
                  </label>
                  <input
                    type="text"
                    required
                    list="customer-recipients"
                    value={toAccountId}
                    onChange={(e) => setToAccountId(e.target.value)}
                    placeholder="e.g. acc-102 or 10-digit account no."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/10"
                  />
                  <datalist id="customer-recipients">
                    {otherAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.customerName} ({a.accountNumber})
                      </option>
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700">
                    Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 font-mono text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/10"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700">
                    Payment Rail
                  </label>
                  <select
                    value={paymentMode}
                    onChange={(e) =>
                      setPaymentMode(e.target.value as PaymentMode)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white"
                  >
                    <option value="UPI">UPI (Instant · Max ₹1,00,000)</option>
                    <option value="IMPS">IMPS (Max ₹5,00,000)</option>
                    <option value="NEFT">NEFT (Uncapped)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700">
                    Remarks (Optional)
                  </label>
                  <input
                    type="text"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Dinner split, invoice, rent..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white"
                  />
                </div>
              </div>

              {txMsg && (
                <div
                  className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                    txMsg.type === "ok"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-rose-200 bg-rose-50 text-rose-700"
                  }`}
                >
                  {txMsg.type === "ok" && (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  )}
                  {txMsg.text}
                </div>
              )}

              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {sending ? "Processing Transfer..." : "Send Money"}
              </button>
            </form>
          </div>
        </div>

        {/* Saga Stepper for Customer's Selected Transaction */}
        <SagaStepper transaction={selectedTx} />

        {/* Bottom Row: My Transactions + My Notifications */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-8">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">
              My Transaction History
            </h2>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">Transaction</th>
                    <th className="px-3 py-2.5">Direction</th>
                    <th className="px-3 py-2.5">Mode</th>
                    <th className="px-3 py-2.5 text-right">Amount</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {myPayments.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-3 py-8 text-center text-slate-500"
                      >
                        No transactions yet. Send money above to get started.
                      </td>
                    </tr>
                  ) : (
                    myPayments.map((tx) => {
                      const isOutgoing = tx.fromAccountId === myAccount?.id;
                      return (
                        <tr
                          key={tx.transactionId}
                          onClick={() => setSelectedTxId(tx.transactionId)}
                          className={`cursor-pointer transition ${
                            selectedTx?.transactionId === tx.transactionId
                              ? "bg-indigo-50/70"
                              : "hover:bg-slate-50"
                          }`}
                        >
                          <td className="px-3 py-2.5 font-mono font-medium text-indigo-700">
                            <span className="inline-flex items-center gap-1">
                              {tx.transactionId}
                              <ArrowUpRight className="h-3 w-3 opacity-50" />
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-slate-600">
                            {isOutgoing
                              ? `To ${tx.toAccountId}`
                              : `From ${tx.fromAccountId}`}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                              {tx.paymentMode}
                            </span>
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono font-semibold ${
                              isOutgoing ? "text-slate-900" : "text-emerald-700"
                            }`}
                          >
                            {isOutgoing ? "-" : "+"}₹
                            {Number(tx.amount).toLocaleString("en-IN")}
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadge(
                                tx.status
                              )}`}
                            >
                              {tx.status}
                            </span>
                            {tx.failureReason && (
                              <div className="mt-0.5 max-w-[220px] truncate text-[10px] text-rose-600" title={tx.failureReason}>
                                {tx.failureReason}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right text-[11px] text-slate-500">
                            {new Date(tx.createdAt).toLocaleTimeString()}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-4">
            <div className="mb-3 flex items-center gap-2">
              <Bell className="h-4 w-4 text-indigo-600" />
              <h2 className="text-sm font-semibold text-slate-900">
                Alerts &amp; Notifications
              </h2>
            </div>
            <div className="space-y-2">
              {myNotifications.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No alerts for your account yet.
                </p>
              ) : (
                myNotifications.map((n) => (
                  <div
                    key={n.notificationId}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900">
                        {n.subject}
                      </span>
                      <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600 ring-1 ring-slate-200">
                        {n.channel}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{n.message}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
