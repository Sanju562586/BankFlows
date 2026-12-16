"use client";

import React, { useState } from "react";
import {
  BellRing,
  Cpu,
  Database,
  GitBranch,
  Layers,
  Shield,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import type { ServiceHealth, ServiceId } from "@/types/bankflow";

interface MicroserviceTopologyProps {
  services: ServiceHealth[];
}

const SERVICE_META: Record<
  ServiceId,
  { role: string; icon: React.ComponentType<{ className?: string }> }
> = {
  "api-gateway": {
    role: "Spring Cloud Gateway · JWT HMAC-SHA256 · Redis Rate Limiter",
    icon: Shield,
  },
  "account-service": {
    role: "PostgreSQL Ledger · PESSIMISTIC_WRITE Locks · Balance API",
    icon: Wallet,
  },
  "payment-service": {
    role: "Idempotency Key Store · Saga Orchestrator · UPI/IMPS/NEFT",
    icon: GitBranch,
  },
  "fraud-detection-service": {
    role: "XGBoost Risk Scorer · Groq Llama-3.1-70B Adjudicator",
    icon: ShieldAlert,
  },
  "notification-service": {
    role: "Spring Retry (3x Backoff) · SMS / Email / Push Dispatcher",
    icon: BellRing,
  },
  kafka: {
    role: "KRaft Event Bus · txn-events, txn-approved, fraud-alerts, balance-updates",
    icon: Layers,
  },
  postgres: {
    role: "bankflow_accounts & bankflow_payments (DB-per-service)",
    icon: Database,
  },
  redis: {
    role: "Token Bucket Rate Limiting Store (10-30 req/s)",
    icon: Cpu,
  },
};

function statusBadge(status: ServiceHealth["status"]) {
  switch (status) {
    case "UP":
      return {
        dot: "bg-emerald-500",
        pill: "border-emerald-200 bg-emerald-50 text-emerald-700",
        label: "UP",
      };
    case "SIMULATED":
      return {
        dot: "bg-amber-500",
        pill: "border-amber-200 bg-amber-50 text-amber-700",
        label: "DEMO",
      };
    case "DEGRADED":
      return {
        dot: "bg-orange-500",
        pill: "border-orange-200 bg-orange-50 text-orange-700",
        label: "DEGRADED",
      };
    default:
      return {
        dot: "bg-rose-500",
        pill: "border-rose-200 bg-rose-50 text-rose-700",
        label: "DOWN",
      };
  }
}

export function MicroserviceTopology({ services }: MicroserviceTopologyProps) {
  const [selectedId, setSelectedId] = useState<ServiceId>("api-gateway");

  const getService = (id: ServiceId) =>
    services.find((s) => s.id === id) || {
      id,
      name: id,
      port: 0,
      status: "DOWN" as const,
      latencyMs: null,
    };

  const gateway = getService("api-gateway");
  const coreIds: ServiceId[] = [
    "account-service",
    "payment-service",
    "fraud-detection-service",
    "notification-service",
  ];
  const infraIds: ServiceId[] = ["kafka", "postgres", "redis"];
  const selected = getService(selectedId);

  const renderNode = (svc: ServiceHealth, compact = false) => {
    const badge = statusBadge(svc.status);
    const Icon = SERVICE_META[svc.id]?.icon || Cpu;
    const isSelected = selectedId === svc.id;

    return (
      <button
        key={svc.id}
        type="button"
        onClick={() => setSelectedId(svc.id)}
        className={`flex flex-col justify-between rounded-xl border p-3 text-left transition ${
          isSelected
            ? "border-indigo-400 bg-indigo-50/60 ring-2 ring-indigo-500/15"
            : "border-slate-200 bg-slate-50/50 hover:border-slate-300 hover:bg-white"
        } ${compact ? "py-2.5" : ""}`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Icon className="h-4 w-4 text-indigo-600" />
            <span className="text-xs font-semibold text-slate-900">
              {svc.name}
            </span>
          </div>
          <span className={`h-2 w-2 rounded-full ${badge.dot}`} />
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-slate-500">
            :{svc.port}
          </span>
          <div className="flex items-center gap-1.5">
            {svc.latencyMs !== null && (
              <span className="font-mono text-[10px] text-slate-500">
                {svc.latencyMs}ms
              </span>
            )}
            <span
              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${badge.pill}`}
            >
              {badge.label}
            </span>
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Microservice Topology
          </h2>
          <p className="text-xs text-slate-500">
            Click any node to inspect port, health, and responsibility
          </p>
        </div>
        <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-600">
          HTTP/REST + Kafka KRaft
        </span>
      </div>

      <div className="space-y-3">
        <div className="mx-auto max-w-sm">{renderNode(gateway, true)}</div>

        <div className="flex justify-center">
          <div className="h-4 w-px bg-slate-300" />
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {coreIds.map((id) => renderNode(getService(id)))}
        </div>

        <div className="rounded-xl border border-violet-200 bg-violet-50/70 px-3 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-violet-800">
              Event Bus · Apache Kafka (KRaft)
            </span>
            <div className="flex flex-wrap gap-1.5 font-mono text-[10px] text-violet-700">
              {[
                "txn-events",
                "txn-approved",
                "fraud-alerts",
                "balance-updates",
              ].map((t) => (
                <span
                  key={t}
                  className="rounded border border-violet-200 bg-white px-1.5 py-0.5"
                >
                  {t}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {infraIds.map((id) => renderNode(getService(id), true))}
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-indigo-700">
            {selected.name} (:{selected.port})
          </span>
          <span className="font-mono text-[11px] text-slate-500">
            {selected.detail || selected.status}
          </span>
        </div>
        <p className="mt-1 text-slate-600">
          {SERVICE_META[selected.id]?.role}
        </p>
      </div>
    </div>
  );
}
