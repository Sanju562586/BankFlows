"use client";

import React from "react";
import {
  ArrowLeftRight,
  Bell,
  Server,
  ShieldAlert,
  Terminal,
  Wallet,
} from "lucide-react";
import type {
  AccountResponse,
  FraudAlertResponse,
  KafkaEventLog,
  NotificationRecord,
  PaymentResponse,
  ServiceHealth,
} from "@/types/bankflow";

interface SystemOverviewProps {
  services: ServiceHealth[];
  accounts: AccountResponse[];
  payments: PaymentResponse[];
  alerts: FraudAlertResponse[];
  kafkaEvents: KafkaEventLog[];
  notifications: NotificationRecord[];
}

function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function SystemOverview({
  services,
  accounts,
  payments,
  alerts,
  kafkaEvents,
  notifications,
}: SystemOverviewProps) {
  const microservices = services.filter(
    (s) => !["kafka", "postgres", "redis"].includes(s.id)
  );
  const onlineCount = microservices.filter(
    (s) => s.status === "UP" || s.status === "SIMULATED"
  ).length;

  const totalLiquidity = accounts.reduce(
    (sum, a) => sum + Number(a.balance || 0),
    0
  );
  const completedCount = payments.filter((p) => p.status === "COMPLETED").length;
  const rejectedCount = payments.filter((p) => p.status === "REJECTED").length;
  const compensatedCount = payments.filter(
    (p) => p.status === "COMPENSATED"
  ).length;
  const sentNotifs = notifications.filter((n) => n.status === "SENT").length;
  const failedNotifs = notifications.filter(
    (n) => n.status === "FAILED"
  ).length;

  const cards = [
    {
      label: "Microservices",
      value: `${onlineCount} / ${microservices.length}`,
      sub:
        onlineCount === microservices.length
          ? "All services healthy"
          : "Partial / Offline",
      icon: Server,
      accent:
        onlineCount === microservices.length
          ? "text-emerald-600 bg-emerald-50"
          : "text-amber-600 bg-amber-50",
    },
    {
      label: "Accounts & Liquidity",
      value: formatINR(totalLiquidity),
      sub: `${accounts.length} active accounts`,
      icon: Wallet,
      accent: "text-indigo-600 bg-indigo-50",
    },
    {
      label: "Transactions",
      value: String(payments.length),
      sub: `${completedCount} ok · ${rejectedCount} blocked · ${compensatedCount} comp`,
      icon: ArrowLeftRight,
      accent: "text-blue-600 bg-blue-50",
    },
    {
      label: "Fraud Alerts",
      value: String(alerts.length),
      sub: alerts[0] ? `Latest: ${alerts[0].riskLevel}` : "No active alerts",
      icon: ShieldAlert,
      accent:
        alerts.length > 0
          ? "text-rose-600 bg-rose-50"
          : "text-emerald-600 bg-emerald-50",
    },
    {
      label: "Kafka Events",
      value: String(kafkaEvents.length),
      sub: "6 topics · KRaft bus",
      icon: Terminal,
      accent: "text-violet-600 bg-violet-50",
    },
    {
      label: "Notifications",
      value: String(notifications.length),
      sub: `${sentNotifs} sent · ${failedNotifs} failed`,
      icon: Bell,
      accent: "text-amber-600 bg-amber-50",
    },
  ];

  return (
    <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm transition hover:border-slate-300 hover:shadow"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">
                {card.label}
              </span>
              <div className={`rounded-lg p-1.5 ${card.accent}`}>
                <Icon className="h-3.5 w-3.5" />
              </div>
            </div>
            <div className="mt-2.5 text-xl font-bold tracking-tight text-slate-900">
              {card.value}
            </div>
            <div className="mt-1 truncate text-[11px] text-slate-500">
              {card.sub}
            </div>
          </div>
        );
      })}
    </section>
  );
}
