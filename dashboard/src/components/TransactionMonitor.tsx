"use client";

import React, { useEffect, useState } from "react";
import { ArrowUpRight, Plus, Send, X } from "lucide-react";
import type {
  AccountResponse,
  CreateAccountRequest,
  PaymentMode,
  PaymentRequest,
  PaymentResponse,
  TransactionStatus,
} from "@/types/bankflow";

interface TransactionMonitorProps {
  accounts: AccountResponse[];
  payments: PaymentResponse[];
  selectedTxId: string | null;
  onSelectTx: (id: string) => void;
  onInitiatePayment: (
    req: PaymentRequest,
    idempotencyKey?: string
  ) => Promise<PaymentResponse>;
  onCreateAccount?: (req: CreateAccountRequest) => Promise<AccountResponse>;
}

function statusPill(status: TransactionStatus): string {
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

export function TransactionMonitor({
  accounts,
  payments,
  selectedTxId,
  onSelectTx,
  onInitiatePayment,
  onCreateAccount,
}: TransactionMonitorProps) {
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [amount, setAmount] = useState("12500");
  const [mode, setMode] = useState<PaymentMode>("UPI");
  const [remarks, setRemarks] = useState("");
  const [idemKey, setIdemKey] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Create Account Drawer state
  const [showCreateAcc, setShowCreateAcc] = useState(false);
  const [accCustomerName, setAccCustomerName] = useState("");
  const [accEmail, setAccEmail] = useState("");
  const [accPhone, setAccPhone] = useState("");
  const [accBalance, setAccBalance] = useState("100000");
  const [creatingAcc, setCreatingAcc] = useState(false);

  // Initialize default account selections once accounts load, without overriding manual edits
  useEffect(() => {
    if (!fromId && accounts.length > 0) {
      setFromId(accounts[0].id);
    }
    if (!toId && accounts.length > 1) {
      setToId(accounts[1].id);
    } else if (!toId && accounts.length === 1) {
      setToId(accounts[0].id);
    }
  }, [accounts, fromId, toId]);

  async function handlePaymentSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormMsg(null);
    if (!fromId.trim() || !toId.trim()) {
      setFormMsg({
        type: "err",
        text: "Create or select source & destination accounts first.",
      });
      return;
    }
    setSubmitting(true);
    try {
      const res = await onInitiatePayment(
        {
          fromAccountId: fromId.trim(),
          toAccountId: toId.trim(),
          amount: Number(amount),
          paymentMode: mode,
          remarks: remarks || undefined,
        },
        idemKey || undefined
      );
      setFormMsg({
        type: "ok",
        text: `Accepted ${res.transactionId} (${res.status})`,
      });
      setIdemKey("");
      setRemarks("");
    } catch (err) {
      setFormMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Payment failed",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateAccountSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!onCreateAccount) return;
    setFormMsg(null);
    setCreatingAcc(true);
    try {
      const slug = accCustomerName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")
        .slice(0, 12);
      const created = await onCreateAccount({
        customerId: `cust-${slug || "user"}-${Date.now().toString(36).slice(-4)}`,
        customerName: accCustomerName.trim(),
        email: accEmail.trim(),
        phoneNumber: accPhone.trim(),
        currency: "INR",
        initialBalance: Number(accBalance) || 0,
      });
      setFormMsg({
        type: "ok",
        text: `Created account ${created.id} (${created.accountNumber}) with ₹${Number(created.balance).toLocaleString("en-IN")}`,
      });
      setAccCustomerName("");
      setAccEmail("");
      setAccPhone("");
      setShowCreateAcc(false);
    } catch (err) {
      setFormMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to create account",
      });
    } finally {
      setCreatingAcc(false);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Transaction Monitor &amp; Ledger Administration
          </h2>
          <p className="text-xs text-slate-500">
            Admin view of all accounts, idempotent payments (UPI ≤ ₹1L, IMPS ≤
            ₹5L, NEFT), and live Saga states
          </p>
        </div>
        {onCreateAccount && (
          <button
            type="button"
            onClick={() => setShowCreateAcc((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
          >
            {showCreateAcc ? (
              <>
                <X className="h-3.5 w-3.5" /> Close
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" /> Create Account
              </>
            )}
          </button>
        )}
      </div>

      {showCreateAcc && onCreateAccount && (
        <form
          onSubmit={handleCreateAccountSubmit}
          className="mb-4 grid grid-cols-1 gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 sm:grid-cols-2 lg:grid-cols-5"
        >
          <input
            type="text"
            required
            value={accCustomerName}
            onChange={(e) => setAccCustomerName(e.target.value)}
            placeholder="Customer Name"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500"
          />
          <input
            type="email"
            required
            value={accEmail}
            onChange={(e) => setAccEmail(e.target.value)}
            placeholder="Email address"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500"
          />
          <input
            type="tel"
            required
            value={accPhone}
            onChange={(e) => setAccPhone(e.target.value)}
            placeholder="Phone (+91-...)"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500"
          />
          <input
            type="number"
            min="0"
            step="0.01"
            required
            value={accBalance}
            onChange={(e) => setAccBalance(e.target.value)}
            placeholder="Opening Balance ₹"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-indigo-500"
          />
          <button
            type="submit"
            disabled={creatingAcc}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
          >
            {creatingAcc ? "Creating..." : "Provision Account"}
          </button>
        </form>
      )}

      {/* Accounts Strip */}
      {accounts.length > 0 && (
        <div className="mb-4 flex gap-3 overflow-x-auto pb-1">
          {accounts.map((acc) => (
            <div
              key={acc.id}
              className="min-w-[195px] shrink-0 rounded-xl border border-slate-200 bg-slate-50/70 p-3"
            >
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-mono font-semibold text-indigo-700">
                  {acc.id}
                </span>
                <span className="text-slate-400">{acc.accountNumber}</span>
              </div>
              <div className="mt-0.5 truncate text-xs font-medium text-slate-900">
                {acc.customerName}
              </div>
              <div className="mt-1 font-mono text-sm font-bold text-emerald-700">
                ₹{Number(acc.balance).toLocaleString("en-IN")}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Initiate Payment Form */}
      <form
        onSubmit={handlePaymentSubmit}
        className="mb-4 grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-2 lg:grid-cols-6"
      >
        <div>
          <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-slate-500">
            From Account
          </label>
          <select
            value={fromId}
            onChange={(e) => setFromId(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500"
          >
            {accounts.length === 0 && <option value="">No accounts</option>}
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.id} ({a.customerName})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-slate-500">
            To Account
          </label>
          <input
            type="text"
            list="bankflow-accounts-list"
            value={toId}
            onChange={(e) => setToId(e.target.value)}
            placeholder="acc-102"
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500"
          />
          <datalist id="bankflow-accounts-list">
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.customerName}
              </option>
            ))}
          </datalist>
        </div>

        <div>
          <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-slate-500">
            Amount (₹)
          </label>
          <input
            type="number"
            min="1"
            step="0.01"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-indigo-500"
          />
        </div>

        <div>
          <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-slate-500">
            Mode
          </label>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as PaymentMode)}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500"
          >
            <option value="UPI">UPI (≤ ₹1L)</option>
            <option value="IMPS">IMPS (≤ ₹5L)</option>
            <option value="NEFT">NEFT (Uncapped)</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-slate-500">
            Idempotency Key
          </label>
          <input
            type="text"
            value={idemKey}
            onChange={(e) => setIdemKey(e.target.value)}
            placeholder="auto-generated"
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-indigo-500"
          />
        </div>

        <div className="flex items-end">
          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {submitting ? "Sending..." : "Execute"}
          </button>
        </div>
      </form>

      {formMsg && (
        <div
          className={`mb-3 rounded-xl border px-3 py-2 text-xs font-medium ${
            formMsg.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {formMsg.text}
        </div>
      )}

      {/* Transactions Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-3 py-2.5">Transaction ID</th>
              <th className="px-3 py-2.5">Route</th>
              <th className="px-3 py-2.5">Mode</th>
              <th className="px-3 py-2.5 text-right">Amount</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5">Saga State</th>
              <th className="px-3 py-2.5 text-right">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {payments.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-3 py-8 text-center text-slate-500"
                >
                  No payments recorded yet.
                </td>
              </tr>
            ) : (
              payments.map((tx) => {
                const isSelected = tx.transactionId === selectedTxId;
                return (
                  <tr
                    key={tx.transactionId}
                    onClick={() => onSelectTx(tx.transactionId)}
                    className={`cursor-pointer transition ${
                      isSelected ? "bg-indigo-50/70" : "hover:bg-slate-50"
                    }`}
                  >
                    <td className="px-3 py-2.5 font-mono font-medium text-indigo-700">
                      <div className="flex items-center gap-1">
                        {tx.transactionId}
                        <ArrowUpRight className="h-3 w-3 opacity-50" />
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-600">
                      {tx.fromAccountId} → {tx.toAccountId}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                        {tx.paymentMode}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900">
                      ₹{Number(tx.amount).toLocaleString("en-IN")}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusPill(
                          tx.status
                        )}`}
                      >
                        {tx.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500">
                      {tx.sagaState}
                    </td>
                    <td className="px-3 py-2.5 text-right text-[11px] text-slate-400">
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
  );
}
