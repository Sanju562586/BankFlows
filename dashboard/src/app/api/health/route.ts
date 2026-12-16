import { NextResponse } from "next/server";
import type { ServiceHealth, ServiceId } from "@/types/bankflow";

interface ServiceTarget {
  id: ServiceId;
  name: string;
  port: number;
  url: string;
}

const TARGETS: ServiceTarget[] = [
  {
    id: "api-gateway",
    name: "API Gateway",
    port: 8080,
    url: `${process.env.BANKFLOW_GATEWAY_URL || "http://localhost:8080"}/actuator/health`,
  },
  {
    id: "account-service",
    name: "Account Service",
    port: 8081,
    url: `${process.env.ACCOUNT_SERVICE_URL || "http://localhost:8081"}/actuator/health`,
  },
  {
    id: "payment-service",
    name: "Payment Service",
    port: 8082,
    url: `${process.env.PAYMENT_SERVICE_URL || "http://localhost:8082"}/actuator/health`,
  },
  {
    id: "fraud-detection-service",
    name: "Fraud Detection",
    port: 8083,
    url: `${process.env.FRAUD_SERVICE_URL || "http://localhost:8083"}/actuator/health`,
  },
  {
    id: "notification-service",
    name: "Notification Service",
    port: 8084,
    url: `${process.env.NOTIFICATION_SERVICE_URL || "http://localhost:8084"}/actuator/health`,
  },
];

async function probeService(target: ServiceTarget): Promise<ServiceHealth> {
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(target.url, {
      signal: controller.signal,
      cache: "no-store",
    });
    const latencyMs = Date.now() - start;

    if (!res.ok) {
      return {
        id: target.id,
        name: target.name,
        port: target.port,
        status: "DEGRADED",
        latencyMs,
        detail: `HTTP ${res.status}`,
      };
    }

    const data = await res.json().catch(() => ({}));
    const status = data?.status === "UP" ? "UP" : "DEGRADED";
    return {
      id: target.id,
      name: target.name,
      port: target.port,
      status,
      latencyMs,
      detail: data?.status || "UP",
    };
  } catch {
    return {
      id: target.id,
      name: target.name,
      port: target.port,
      status: "DOWN",
      latencyMs: null,
      detail: "Connection refused / timeout",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function GET() {
  const results = await Promise.all(TARGETS.map(probeService));
  const upCount = results.filter((s) => s.status === "UP").length;

  // Infer infra status from Spring Boot services
  const anyUp = upCount > 0;
  const infra: ServiceHealth[] = [
    {
      id: "kafka",
      name: "Kafka (KRaft)",
      port: 9092,
      status: anyUp ? "UP" : "DOWN",
      latencyMs: anyUp ? 4 : null,
      detail: anyUp ? "Event bus active" : "No active producers",
    },
    {
      id: "postgres",
      name: "PostgreSQL 15",
      port: 5432,
      status:
        results.find((r) => r.id === "account-service")?.status === "UP" ||
        results.find((r) => r.id === "payment-service")?.status === "UP"
          ? "UP"
          : "DOWN",
      latencyMs: anyUp ? 3 : null,
      detail: "bankflow_accounts & bankflow_payments",
    },
    {
      id: "redis",
      name: "Redis 7",
      port: 6379,
      status:
        results.find((r) => r.id === "api-gateway")?.status === "UP"
          ? "UP"
          : "DOWN",
      latencyMs: anyUp ? 1 : null,
      detail: "Token-bucket rate limiter",
    },
  ];

  return NextResponse.json({
    checkedAt: new Date().toISOString(),
    services: [...results, ...infra],
    onlineCount: results.filter((r) => r.status === "UP").length,
    totalMicroservices: results.length,
  });
}
