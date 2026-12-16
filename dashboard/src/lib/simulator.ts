import type {
  AccountResponse,
  CreateAccountRequest,
  FraudAlertResponse,
  FraudDecision,
  FraudEvaluationRequest,
  FraudEvaluationResponse,
  FraudRuleSignal,
  KafkaEventLog,
  NotificationChannel,
  NotificationRecord,
  PaymentMode,
  PaymentRequest,
  PaymentResponse,
  RiskLevel,
  ServiceHealth,
} from "@/types/bankflow";

export interface DemoState {
  accounts: AccountResponse[];
  payments: PaymentResponse[];
  evaluations: FraudEvaluationResponse[];
  alerts: FraudAlertResponse[];
  notifications: NotificationRecord[];
  kafkaEvents: KafkaEventLog[];
  services: ServiceHealth[];
}

function nowIso(offsetMs = 0): string {
  return new Date(Date.now() + offsetMs).toISOString();
}

export function createInitialDemoState(): DemoState {
  const accounts: AccountResponse[] = [
    {
      id: "acc-101",
      accountNumber: "4091001821",
      customerId: "cust-aarav",
      customerName: "Aarav Sharma",
      email: "aarav.sharma@bankflow.in",
      phoneNumber: "+91-9876543210",
      currency: "INR",
      balance: 245000.0,
      status: "ACTIVE",
      createdAt: nowIso(-86400000 * 14),
      updatedAt: nowIso(-120000),
    },
    {
      id: "acc-102",
      accountNumber: "4091001822",
      customerId: "cust-priya",
      customerName: "Priya Nair",
      email: "priya.nair@bankflow.in",
      phoneNumber: "+91-9820112233",
      currency: "INR",
      balance: 182500.5,
      status: "ACTIVE",
      createdAt: nowIso(-86400000 * 10),
      updatedAt: nowIso(-180000),
    },
    {
      id: "acc-103",
      accountNumber: "4091001823",
      customerId: "cust-rohan",
      customerName: "Rohan Mehta",
      email: "rohan.mehta@bankflow.in",
      phoneNumber: "+91-9911223344",
      currency: "INR",
      balance: 540000.0,
      status: "ACTIVE",
      createdAt: nowIso(-86400000 * 7),
      updatedAt: nowIso(-300000),
    },
    {
      id: "acc-104",
      accountNumber: "4091001824",
      customerId: "cust-ananya",
      customerName: "Ananya Iyer",
      email: "ananya.iyer@bankflow.in",
      phoneNumber: "+91-9765432109",
      currency: "INR",
      balance: 96400.75,
      status: "ACTIVE",
      createdAt: nowIso(-86400000 * 3),
      updatedAt: nowIso(-420000),
    },
  ];

  const payments: PaymentResponse[] = [
    {
      transactionId: "txn-9f2a41c8",
      idempotencyKey: "idem-upi-8821",
      fromAccountId: "acc-101",
      toAccountId: "acc-102",
      amount: 12500,
      currency: "INR",
      paymentMode: "UPI",
      status: "COMPLETED",
      sagaState: "COMPLETED",
      remarks: "Monthly rent split",
      failureReason: null,
      createdAt: nowIso(-240000),
      updatedAt: nowIso(-236000),
    },
    {
      transactionId: "txn-4b7e19d2",
      idempotencyKey: "idem-imps-7710",
      fromAccountId: "acc-103",
      toAccountId: "acc-104",
      amount: 94000,
      currency: "INR",
      paymentMode: "UPI",
      status: "REJECTED",
      sagaState: "REJECTED_BY_FRAUD",
      remarks: "Urgent vendor payout",
      failureReason:
        "Fraud score 0.84 (CRITICAL): Exceeds 5x 30-day average + high UPI ticket size",
      createdAt: nowIso(-180000),
      updatedAt: nowIso(-178000),
    },
    {
      transactionId: "txn-7c1d88a5",
      idempotencyKey: "idem-neft-6604",
      fromAccountId: "acc-102",
      toAccountId: "acc-103",
      amount: 42000,
      currency: "INR",
      paymentMode: "IMPS",
      status: "COMPLETED",
      sagaState: "COMPLETED",
      remarks: "Invoice #INV-2041 (Groq LLM approved)",
      failureReason: null,
      createdAt: nowIso(-95000),
      updatedAt: nowIso(-91000),
    },
    {
      transactionId: "txn-2e8f53b1",
      idempotencyKey: "idem-comp-5519",
      fromAccountId: "acc-104",
      toAccountId: "acc-999-missing",
      amount: 8500,
      currency: "INR",
      paymentMode: "UPI",
      status: "COMPENSATED",
      sagaState: "COMPENSATED",
      remarks: "Destination credit failure test",
      failureReason: "Destination account acc-999-missing not found; source refunded",
      createdAt: nowIso(-45000),
      updatedAt: nowIso(-41000),
    },
  ];

  const evaluations: FraudEvaluationResponse[] = [
    {
      transactionId: "txn-9f2a41c8",
      fromAccountId: "acc-101",
      toAccountId: "acc-102",
      amount: 12500,
      paymentMode: "UPI",
      recentTxnsInWindow: 1,
      riskScore: 0.14,
      riskLevel: "LOW",
      decision: "APPROVE",
      signals: [
        {
          ruleCode: "BASELINE_NORMAL",
          weightAdded: 0.0,
          detail: "Amount within 1.0x 30-day account average (₹15,000)",
        },
      ],
      evaluatedAt: nowIso(-238000),
    },
    {
      transactionId: "txn-4b7e19d2",
      fromAccountId: "acc-103",
      toAccountId: "acc-104",
      amount: 94000,
      paymentMode: "UPI",
      recentTxnsInWindow: 4,
      riskScore: 0.84,
      riskLevel: "CRITICAL",
      decision: "REJECT",
      signals: [
        {
          ruleCode: "AMOUNT_GT_5X_AVG",
          weightAdded: 1.85,
          detail: "Amount ₹94,000 is 6.27x 30-day average",
        },
        {
          ruleCode: "VELOCITY_HIGH",
          weightAdded: 0.75,
          detail: "4 transactions in last 60 minutes",
        },
        {
          ruleCode: "LARGE_UPI_TICKET",
          weightAdded: 0.7,
          detail: "UPI transfer above ₹80,000 threshold",
        },
      ],
      evaluatedAt: nowIso(-179000),
    },
    {
      transactionId: "txn-7c1d88a5",
      fromAccountId: "acc-102",
      toAccountId: "acc-103",
      amount: 42000,
      paymentMode: "IMPS",
      recentTxnsInWindow: 2,
      riskScore: 0.48,
      riskLevel: "MEDIUM",
      decision: "APPROVE",
      signals: [
        {
          ruleCode: "AMOUNT_GT_2_5X_AVG",
          weightAdded: 0.95,
          detail: "Amount ₹42,000 is 2.8x 30-day average",
        },
        {
          ruleCode: "GROQ_LLM_ADJUDICATED",
          weightAdded: 0.0,
          detail:
            "Ambiguous band (0.35-0.75): Llama-3.1-70B judged legitimate invoice settlement",
        },
      ],
      evaluatedAt: nowIso(-93000),
    },
  ];

  const alerts: FraudAlertResponse[] = [
    {
      transactionId: "txn-4b7e19d2",
      fromAccountId: "acc-103",
      toAccountId: "acc-104",
      amount: 94000,
      riskScore: 0.84,
      riskLevel: "CRITICAL",
      decision: "REJECT",
      reason: "Auto-blocked: score 0.84 > 0.75 threshold (6.27x avg + velocity)",
      triggeredRuleCodes: [
        "AMOUNT_GT_5X_AVG",
        "VELOCITY_HIGH",
        "LARGE_UPI_TICKET",
      ],
      alertedAt: nowIso(-179000),
    },
  ];

  const notifications: NotificationRecord[] = [
    {
      notificationId: "notif-1001",
      customerId: "cust-aarav",
      transactionId: "txn-9f2a41c8",
      channel: "SMS",
      recipient: "+91-9876543210",
      subject: "Payment Completed",
      message: "₹12,500.00 sent to acc-102 via UPI (txn-9f2a41c8).",
      status: "SENT",
      attempts: 1,
      lastError: null,
      createdAt: nowIso(-235000),
      updatedAt: nowIso(-235000),
    },
    {
      notificationId: "notif-1002",
      customerId: "cust-rohan",
      transactionId: "txn-4b7e19d2",
      channel: "EMAIL",
      recipient: "rohan.mehta@bankflow.in",
      subject: "Security Alert: Payment Blocked",
      message:
        "UPI transfer of ₹94,000.00 was blocked by Fraud Detection (Risk: CRITICAL).",
      status: "SENT",
      attempts: 1,
      lastError: null,
      createdAt: nowIso(-177000),
      updatedAt: nowIso(-177000),
    },
    {
      notificationId: "notif-1003",
      customerId: "cust-priya",
      transactionId: "txn-7c1d88a5",
      channel: "PUSH",
      recipient: "cust-priya-device-01",
      subject: "IMPS Transfer Completed",
      message: "₹42,000.00 credited to acc-103.",
      status: "SENT",
      attempts: 1,
      lastError: null,
      createdAt: nowIso(-90000),
      updatedAt: nowIso(-90000),
    },
  ];

  const kafkaEvents: KafkaEventLog[] = [
    {
      id: "evt-1",
      topic: "txn-events",
      partition: 2,
      offset: 1041,
      key: "txn-9f2a41c8",
      eventType: "TransactionInitiatedEvent",
      timestamp: nowIso(-240000),
      payload: {
        transactionId: "txn-9f2a41c8",
        fromAccountId: "acc-101",
        toAccountId: "acc-102",
        amount: 12500,
        paymentMode: "UPI",
      },
    },
    {
      id: "evt-2",
      topic: "txn-approved",
      partition: 2,
      offset: 882,
      key: "txn-9f2a41c8",
      eventType: "TransactionApprovedEvent",
      timestamp: nowIso(-238000),
      payload: {
        transactionId: "txn-9f2a41c8",
        riskScore: 0.14,
        decision: "APPROVE",
      },
    },
    {
      id: "evt-3",
      topic: "balance-updates",
      partition: 0,
      offset: 419,
      key: "acc-101",
      eventType: "BalanceUpdatedEvent",
      timestamp: nowIso(-236000),
      payload: {
        accountId: "acc-101",
        operation: "DEBIT",
        amount: 12500,
        newBalance: 245000,
      },
    },
    {
      id: "evt-4",
      topic: "fraud-alerts",
      partition: 1,
      offset: 114,
      key: "txn-4b7e19d2",
      eventType: "FraudAlertEvent",
      timestamp: nowIso(-179000),
      payload: {
        transactionId: "txn-4b7e19d2",
        riskScore: 0.84,
        riskLevel: "CRITICAL",
        reason: "AMOUNT_GT_5X_AVG + VELOCITY_HIGH",
      },
    },
    {
      id: "evt-5",
      topic: "txn-approved",
      partition: 3,
      offset: 883,
      key: "txn-7c1d88a5",
      eventType: "TransactionApprovedEvent",
      timestamp: nowIso(-93000),
      payload: {
        transactionId: "txn-7c1d88a5",
        riskScore: 0.48,
        adjudicator: "GROQ_LLAMA_3_1_70B",
      },
    },
  ];

  const services: ServiceHealth[] = [
    {
      id: "api-gateway",
      name: "API Gateway",
      port: 8080,
      status: "SIMULATED",
      latencyMs: 6,
      detail: "JWT + Redis Rate Limiter (Demo)",
    },
    {
      id: "account-service",
      name: "Account Service",
      port: 8081,
      status: "SIMULATED",
      latencyMs: 11,
      detail: "Pessimistic Lock + Ledger (Demo)",
    },
    {
      id: "payment-service",
      name: "Payment Service",
      port: 8082,
      status: "SIMULATED",
      latencyMs: 14,
      detail: "Saga Orchestrator (Demo)",
    },
    {
      id: "fraud-detection-service",
      name: "Fraud Detection",
      port: 8083,
      status: "SIMULATED",
      latencyMs: 19,
      detail: "XGBoost + Groq LLM (Demo)",
    },
    {
      id: "notification-service",
      name: "Notification Service",
      port: 8084,
      status: "SIMULATED",
      latencyMs: 9,
      detail: "SMS/Email/Push Retry (Demo)",
    },
    {
      id: "kafka",
      name: "Kafka (KRaft)",
      port: 9092,
      status: "SIMULATED",
      latencyMs: 3,
      detail: "6 topics active (Demo)",
    },
    {
      id: "postgres",
      name: "PostgreSQL 15",
      port: 5432,
      status: "SIMULATED",
      latencyMs: 4,
      detail: "In-memory ledger (Demo)",
    },
    {
      id: "redis",
      name: "Redis 7",
      port: 6379,
      status: "SIMULATED",
      latencyMs: 1,
      detail: "Token bucket (Demo)",
    },
  ];

  return {
    accounts,
    payments,
    evaluations,
    alerts,
    notifications,
    kafkaEvents,
    services,
  };
}

export function simulateFraudScore(
  req: FraudEvaluationRequest,
  recentTxnsCount = 0
): FraudEvaluationResponse {
  const highAmountThreshold = 50000;
  const blockThreshold = 0.75;
  const flagThreshold = 0.45;
  const maxTxnsInWindow = 3;

  let score = 0.05;
  const signals: FraudRuleSignal[] = [];

  if (req.amount >= highAmountThreshold * 2) {
    const weight = 0.55;
    score += weight;
    signals.push({
      ruleCode: "VERY_HIGH_AMOUNT",
      weightAdded: weight,
      detail: `Amount >= 2x high-amount threshold (${highAmountThreshold * 2})`,
    });
  } else if (req.amount >= highAmountThreshold) {
    const weight = 0.35;
    score += weight;
    signals.push({
      ruleCode: "HIGH_AMOUNT",
      weightAdded: weight,
      detail: `Amount >= high-amount threshold (${highAmountThreshold})`,
    });
  }

  if (req.paymentMode === "UPI" && req.amount > 75000) {
    const weight = 0.25;
    score += weight;
    signals.push({
      ruleCode: "HIGH_VALUE_UPI_TRANSFER",
      weightAdded: weight,
      detail: "UPI transfer exceeds 75000",
    });
  } else if (req.paymentMode === "IMPS" && req.amount > 200000) {
    const weight = 0.2;
    score += weight;
    signals.push({
      ruleCode: "HIGH_VALUE_IMPS_TRANSFER",
      weightAdded: weight,
      detail: "IMPS transfer exceeds 200000",
    });
  }

  if (recentTxnsCount >= maxTxnsInWindow) {
    const weight = 0.35;
    score += weight;
    signals.push({
      ruleCode: "HIGH_VELOCITY",
      weightAdded: weight,
      detail: `${recentTxnsCount} transactions in active velocity window`,
    });
  } else if (recentTxnsCount >= 2) {
    const weight = 0.15;
    score += weight;
    signals.push({
      ruleCode: "ELEVATED_VELOCITY",
      weightAdded: weight,
      detail: `${recentTxnsCount} transactions in active velocity window`,
    });
  }

  // IST time check (UTC+5:30)
  const refDate = req.occurredAt ? new Date(req.occurredAt) : new Date();
  const istMinutes = (refDate.getUTCHours() * 60 + refDate.getUTCMinutes() + 330) % 1440;
  const istHour = Math.floor(istMinutes / 60);
  if ((istHour >= 23 || istHour < 5) && req.amount > 25000) {
    const weight = 0.2;
    score += weight;
    signals.push({
      ruleCode: "LATE_NIGHT_HIGH_VALUE_TRANSFER",
      weightAdded: weight,
      detail: "Transfer > 25000 during late-night window (23:00-05:00 IST)",
    });
  }

  const riskScore = Number(Math.min(0.99, Math.max(0.01, score)).toFixed(4));

  let riskLevel: RiskLevel = "LOW";
  if (riskScore >= 0.8) riskLevel = "CRITICAL";
  else if (riskScore >= 0.6) riskLevel = "HIGH";
  else if (riskScore >= flagThreshold) riskLevel = "MEDIUM";

  let decision: FraudDecision = "APPROVE";
  if (riskScore >= blockThreshold) decision = "REJECT";
  else if (riskScore >= flagThreshold) decision = "FLAG";

  if (decision === "FLAG") {
    signals.push({
      ruleCode: "MEDIUM_RISK_BAND_FLAGGED",
      weightAdded: 0,
      detail: `Score falls in flag band [${flagThreshold}, ${blockThreshold})`,
    });
  }
  if (signals.length === 0) {
    signals.push({
      ruleCode: "NORMAL_TRANSACTION_PATTERN",
      weightAdded: 0,
      detail: "No risk rules triggered",
    });
  }

  return {
    transactionId:
      req.transactionId || `txn-${Math.random().toString(16).slice(2, 10)}`,
    fromAccountId: req.fromAccountId,
    toAccountId: req.toAccountId,
    amount: req.amount,
    paymentMode: req.paymentMode,
    recentTxnsInWindow: recentTxnsCount,
    riskScore,
    riskLevel,
    decision,
    signals,
    evaluatedAt: nowIso(),
  };
}

export function createDemoAccount(req: CreateAccountRequest): AccountResponse {
  const shortId = Math.random().toString(16).slice(2, 10);
  return {
    id: `acc-${shortId}`,
    accountNumber: `4091${Math.floor(100000 + Math.random() * 900000)}`,
    customerId: req.customerId,
    customerName: req.customerName,
    email: req.email,
    phoneNumber: req.phoneNumber,
    currency: req.currency || "INR",
    balance: req.initialBalance,
    status: "ACTIVE",
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
}

export function createDemoPayment(
  req: PaymentRequest,
  idempotencyKey: string
): PaymentResponse {
  return {
    transactionId: `txn-${Math.random().toString(16).slice(2, 10)}`,
    idempotencyKey,
    fromAccountId: req.fromAccountId,
    toAccountId: req.toAccountId,
    amount: req.amount,
    currency: "INR",
    paymentMode: req.paymentMode,
    status: "PENDING_FRAUD_CHECK",
    sagaState: "STARTED",
    remarks: req.remarks || null,
    failureReason: null,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
}

export function createDemoNotification(
  channel: NotificationChannel,
  customerId: string,
  transactionId: string,
  recipient: string,
  subject: string,
  message: string
): NotificationRecord {
  return {
    notificationId: `notif-${Math.random().toString(16).slice(2, 10)}`,
    customerId,
    transactionId,
    channel,
    recipient,
    subject,
    message,
    status: "SENT",
    attempts: 1,
    lastError: null,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
}

export function validatePaymentLimits(
  mode: PaymentMode,
  amount: number,
  fromAccountId: string,
  toAccountId: string
): string | null {
  const from = fromAccountId.trim();
  const to = toAccountId.trim();
  if (!from || !to) {
    return "Source and destination accounts are required";
  }
  if (from.toLowerCase() === to.toLowerCase()) {
    return "Self-transfer is not allowed (fromAccountId == toAccountId)";
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return "Amount must be greater than zero";
  }
  if (mode === "UPI" && amount > 100000) {
    return "UPI limit exceeded (max ₹1,00,000)";
  }
  if (mode === "IMPS" && amount > 500000) {
    return "IMPS limit exceeded (max ₹5,00,000)";
  }
  return null;
}
