"use client";

import React, { useState } from "react";
import { ShieldAlert, ShieldCheck, Sparkles } from "lucide-react";
import type {
  FraudAlertResponse,
  FraudEvaluationRequest,
  FraudEvaluationResponse,
  PaymentMode,
} from "@/types/bankflow";

interface FraudDetectionRadarProps {
  evaluations: FraudEvaluationResponse[];
  alerts: FraudAlertResponse[];
  onEvaluateFraud: (
    req: FraudEvaluationRequest
  ) => Promise<FraudEvaluationResponse>;
}

export function FraudDetectionRadar({
  evaluations,
  alerts,
  onEvaluateFraud,
}: FraudDetectionRadarProps) {
  const latest = evaluations[0] || null;
  const score = latest ? latest.riskScore : 0.12;

  const [testAmount, setTestAmount] = useState("65000");
  const [testMode, setTestMode] = useState<PaymentMode>("UPI");
  const [testing, setTesting] = useState(false);
  const [probeError, setProbeError] = useState<string | null>(null);

  const radius = 72;
  const circumference = Math.PI * radius;
  const dashOffset = circumference * (1 - Math.min(1, Math.max(0, score)));

  const scoreColor =
    score >= 0.75 ? "#e11d48" : score >= 0.45 ? "#d97706" : "#059669";

  const bandLabel =
    score >= 0.75
      ? "AUTO-BLOCK (>=0.75)"
      : score >= 0.45
      ? "FLAG BAND (0.45-0.74)"
      : "AUTO-APPROVE (<0.45)";

  async function handleTestScore(e: React.FormEvent) {
    e.preventDefault();
    setTesting(true);
    setProbeError(null);
    try {
      await onEvaluateFraud({
        transactionId: `txn-probe-${Date.now().toString(36)}`,
        fromAccountId: "acc-101",
        toAccountId: "acc-102",
        amount: Number(testAmount) || 50000,
        paymentMode: testMode,
      });
    } catch (err) {
      setProbeError(
        err instanceof Error ? err.message : "Failed to evaluate fraud score"
      );
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Fraud Detection Radar
            </h2>
            <p className="text-xs text-slate-500">
              XGBoost + Groq Llama-3.1-70B hybrid scoring
            </p>
          </div>
          {latest && (
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                latest.decision === "REJECT"
                  ? "border-rose-200 bg-rose-50 text-rose-700"
                  : latest.decision === "FLAG"
                  ? "border-amber-200 bg-amber-50 text-amber-700"
                  : "border-emerald-200 bg-emerald-50 text-emerald-700"
              }`}
            >
              {latest.decision} · {latest.riskLevel}
            </span>
          )}
        </div>

        {/* Semi-circular Radar Gauge */}
        <div className="flex flex-col items-center py-2">
          <svg
            viewBox="0 0 180 105"
            className="w-52 overflow-visible"
            aria-label="Fraud Risk Score Gauge"
          >
            <path
              d="M 18 90 A 72 72 0 0 1 162 90"
              fill="none"
              stroke="#e2e8f0"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <path
              d="M 18 90 A 72 72 0 0 1 162 90"
              fill="none"
              stroke={scoreColor}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-all duration-500"
            />
            <text
              x="90"
              y="72"
              textAnchor="middle"
              className="fill-slate-900 font-mono text-2xl font-bold"
            >
              {(score * 100).toFixed(1)}%
            </text>
            <text
              x="90"
              y="90"
              textAnchor="middle"
              className="fill-slate-500 font-mono text-[9px]"
            >
              {bandLabel}
            </text>
          </svg>
        </div>

        {/* Latest Rule Signals */}
        {latest && (
          <div className="mt-2 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span className="font-mono font-semibold text-indigo-700">
                {latest.transactionId}
              </span>
              <span>₹{Number(latest.amount).toLocaleString("en-IN")}</span>
            </div>
            {latest.signals.map((sig, idx) => (
              <div
                key={`${sig.ruleCode}-${idx}`}
                className="flex items-start justify-between gap-2 text-[11px]"
              >
                <div className="flex items-center gap-1.5 text-slate-700">
                  {sig.ruleCode.includes("GROQ") ? (
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  ) : sig.weightAdded > 0 ? (
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  )}
                  <span>{sig.detail}</span>
                </div>
                {sig.weightAdded > 0 && (
                  <span className="shrink-0 font-mono font-semibold text-rose-600">
                    +{sig.weightAdded.toFixed(2)}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Recent Alerts */}
        {alerts.length > 0 && (
          <div className="mt-3">
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-rose-600">
              Recent Fraud Alerts ({alerts.length})
            </div>
            <div className="max-h-28 space-y-1.5 overflow-y-auto pr-1">
              {alerts.slice(0, 4).map((al) => (
                <div
                  key={al.transactionId}
                  className="rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1.5 text-[11px]"
                >
                  <div className="flex justify-between font-mono font-semibold text-rose-800">
                    <span>{al.transactionId}</span>
                    <span>Score: {al.riskScore.toFixed(2)}</span>
                  </div>
                  <div className="truncate text-rose-700/80">{al.reason}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Interactive Scorer Probe */}
      {probeError && (
        <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700">
          {probeError}
        </div>
      )}
      <form
        onSubmit={handleTestScore}
        className="mt-4 flex items-center gap-2 border-t border-slate-200 pt-3"
      >
        <input
          type="number"
          min="1"
          value={testAmount}
          onChange={(e) => setTestAmount(e.target.value)}
          className="w-28 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
          placeholder="Amount ₹"
        />
        <select
          value={testMode}
          onChange={(e) => setTestMode(e.target.value as PaymentMode)}
          className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500"
        >
          <option value="UPI">UPI</option>
          <option value="IMPS">IMPS</option>
          <option value="NEFT">NEFT</option>
        </select>
        <button
          type="submit"
          disabled={testing}
          className="ml-auto rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
        >
          {testing ? "Scoring..." : "Probe Score"}
        </button>
      </form>
    </div>
  );
}
