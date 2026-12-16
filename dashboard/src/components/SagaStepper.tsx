"use client";

import React from "react";
import {
  CheckCircle2,
  Clock,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import type { PaymentResponse } from "@/types/bankflow";

interface SagaStepperProps {
  transaction: PaymentResponse | null;
}

interface StepItem {
  key: string;
  label: string;
  detail: string;
  state: "done" | "active" | "error" | "compensated" | "pending";
}

function buildSteps(tx: PaymentResponse): StepItem[] {
  const s = tx.status;
  const saga = (tx.sagaState || "").toUpperCase();

  const isPendingFraud = s === "PENDING_FRAUD_CHECK" || s === "INITIATED";
  const isRejected = s === "REJECTED" || s === "FRAUD_FLAGGED";
  const isCompensated = s === "COMPENSATED";
  const isFailed = s === "FAILED";
  const isCompleted = s === "COMPLETED";

  const step1: StepItem = {
    key: "init",
    label: "1. Payment Reserved",
    detail: `Idempotency key stored · ${tx.paymentMode}`,
    state: "done",
  };

  const step2: StepItem = {
    key: "fraud",
    label: "2. Fraud Scoring",
    detail: isPendingFraud
      ? "Awaiting XGBoost / Groq evaluation..."
      : isRejected
      ? "Blocked by Fraud Detection Service"
      : "Approved by Fraud Engine",
    state: isPendingFraud ? "active" : isRejected ? "error" : "done",
  };

  const step3: StepItem = {
    key: "debit",
    label: "3. Debit Source",
    detail:
      isRejected || isPendingFraud
        ? "Skipped / Waiting"
        : saga === "DEBITING_SOURCE"
        ? `Debiting ${tx.fromAccountId}...`
        : isFailed && saga.includes("DEBIT")
        ? "Source debit failed"
        : `Debited ${tx.fromAccountId}`,
    state:
      isRejected || isPendingFraud
        ? "pending"
        : saga === "DEBITING_SOURCE"
        ? "active"
        : isFailed && saga.includes("DEBIT")
        ? "error"
        : "done",
  };

  const step4: StepItem = {
    key: "credit",
    label: "4. Credit Destination",
    detail:
      isRejected || isPendingFraud
        ? "Skipped / Waiting"
        : isCompensated
        ? `Credit to ${tx.toAccountId} failed`
        : saga === "CREDITING_DESTINATION"
        ? `Crediting ${tx.toAccountId}...`
        : isCompleted
        ? `Credited ${tx.toAccountId}`
        : isFailed
        ? "Not completed"
        : "Pending",
    state:
      isRejected || isPendingFraud
        ? "pending"
        : isCompensated
        ? "error"
        : saga === "CREDITING_DESTINATION"
        ? "active"
        : isCompleted
        ? "done"
        : isFailed
        ? "error"
        : "pending",
  };

  const step5: StepItem = {
    key: "outcome",
    label: isCompensated
      ? "5. Compensated (Refunded)"
      : isRejected
      ? "5. Rejected"
      : isFailed
      ? "5. Failed"
      : "5. Completed",
    detail: isCompensated
      ? `Source ${tx.fromAccountId} refunded`
      : isRejected
      ? "No money moved"
      : isCompleted
      ? "Saga finalized & ledger committed"
      : isFailed
      ? tx.failureReason || "Saga failed"
      : "In progress",
    state: isCompensated
      ? "compensated"
      : isRejected || isFailed
      ? "error"
      : isCompleted
      ? "done"
      : "pending",
  };

  return [step1, step2, step3, step4, step5];
}

export function SagaStepper({ transaction }: SagaStepperProps) {
  if (!transaction) {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <Clock className="h-8 w-8 text-slate-300" />
        <p className="mt-2 text-sm font-medium text-slate-700">
          No Transaction Selected
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Initiate a payment or click any row in the Transaction Monitor to
          inspect its Saga steps.
        </p>
      </div>
    );
  }

  const steps = buildSteps(transaction);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Saga Orchestration Stepper
          </h2>
          <p className="mt-0.5 font-mono text-xs text-indigo-600">
            {transaction.transactionId}
          </p>
        </div>
        <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-700">
          sagaState: {transaction.sagaState || transaction.status}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
        {steps.map((step) => {
          const styles = {
            done: "border-emerald-200 bg-emerald-50/70 text-emerald-800",
            active:
              "border-indigo-300 bg-indigo-50 text-indigo-800 ring-2 ring-indigo-500/15",
            error: "border-rose-200 bg-rose-50/70 text-rose-800",
            compensated: "border-amber-200 bg-amber-50/80 text-amber-800",
            pending: "border-slate-200 bg-slate-50/60 text-slate-400",
          }[step.state];

          const Icon =
            step.state === "done"
              ? CheckCircle2
              : step.state === "active"
              ? Clock
              : step.state === "compensated"
              ? RotateCcw
              : step.state === "error"
              ? XCircle
              : ShieldAlert;

          return (
            <div
              key={step.key}
              className={`rounded-xl border p-3 transition ${styles}`}
            >
              <div className="flex items-center gap-2">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    step.state === "active" ? "animate-pulse" : ""
                  }`}
                />
                <span className="text-xs font-semibold">{step.label}</span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed opacity-90">
                {step.detail}
              </p>
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
        <span>
          Idempotency:{" "}
          <code className="font-mono font-medium text-slate-900">
            {transaction.idempotencyKey}
          </code>
        </span>
        <span>
          Route:{" "}
          <code className="font-mono font-medium text-slate-900">
            {transaction.fromAccountId} → {transaction.toAccountId}
          </code>
        </span>
        {transaction.failureReason && (
          <span className="w-full font-medium text-rose-700">
            Reason: {transaction.failureReason}
          </span>
        )}
      </div>
    </div>
  );
}
