export type PaymentMode = "UPI" | "IMPS" | "NEFT";

export type TransactionStatus =
  | "INITIATED"
  | "PENDING_FRAUD_CHECK"
  | "FRAUD_FLAGGED"
  | "APPROVED"
  | "REJECTED"
  | "COMPLETED"
  | "COMPENSATED"
  | "FAILED";

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type FraudDecision = "APPROVE" | "REJECT" | "FLAG";

export type NotificationChannel = "SMS" | "EMAIL" | "PUSH";

export type NotificationStatus = "PENDING" | "RETRYING" | "SENT" | "FAILED";

export type DashboardMode = "live" | "demo";

export type UserRole = "ROLE_CUSTOMER" | "ROLE_ADMIN";

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  role: UserRole;
  accountId: string | null;
  customerId: string;
  verified: boolean;
  createdAt: string;
}

export interface TokenResponse {
  token: string;
  tokenType: string;
  expiresInSeconds: number;
  subject: string;
  roles: string[];
}

export interface AccountResponse {
  id: string;
  accountNumber: string;
  customerId: string;
  customerName: string;
  email: string;
  phoneNumber: string;
  currency: string;
  balance: number;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface AccountTransactionResponse {
  id: number;
  transactionId: string;
  accountId: string;
  amount: number;
  operationType: "DEBIT" | "CREDIT";
  description?: string | null;
  counterpartyAccount?: string | null;
  balanceAfter: number;
  createdAt: string;
}

export interface CreateAccountRequest {
  customerId: string;
  customerName: string;
  email: string;
  phoneNumber: string;
  currency?: string;
  initialBalance: number;
}

export interface PaymentRequest {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  paymentMode: PaymentMode;
  remarks?: string;
}

export interface PaymentResponse {
  transactionId: string;
  idempotencyKey: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  currency: string;
  paymentMode: PaymentMode;
  status: TransactionStatus;
  sagaState: string;
  remarks?: string | null;
  failureReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FraudRuleSignal {
  ruleCode: string;
  weightAdded: number;
  detail: string;
}

export interface FraudEvaluationRequest {
  transactionId?: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  paymentMode: PaymentMode;
  clientIp?: string;
  deviceFingerprint?: string;
  userAgent?: string;
  occurredAt?: string;
}

export interface FraudEvaluationResponse {
  transactionId: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  paymentMode: PaymentMode;
  recentTxnsInWindow: number;
  riskScore: number;
  riskLevel: RiskLevel;
  decision: FraudDecision;
  signals: FraudRuleSignal[];
  evaluatedAt: string;
}

export interface FraudAlertResponse {
  transactionId: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  riskScore: number;
  riskLevel: RiskLevel;
  decision: FraudDecision;
  reason: string;
  triggeredRuleCodes: string[];
  alertedAt: string;
}

export interface NotificationRecord {
  notificationId: string;
  customerId: string;
  transactionId: string;
  channel: NotificationChannel;
  recipient: string;
  subject: string;
  message: string;
  status: NotificationStatus;
  attempts: number;
  lastError?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type KafkaTopic =
  | "txn-events"
  | "txn-approved"
  | "fraud-alerts"
  | "txn-rejected"
  | "account-events"
  | "balance-updates";

export interface KafkaEventLog {
  id: string;
  topic: KafkaTopic;
  partition: number;
  offset: number;
  key: string;
  eventType: string;
  timestamp: string;
  payload: Record<string, unknown>;
}

export type ServiceId =
  | "api-gateway"
  | "account-service"
  | "payment-service"
  | "fraud-detection-service"
  | "notification-service"
  | "kafka"
  | "postgres"
  | "redis";

export interface ServiceHealth {
  id: ServiceId;
  name: string;
  port: number;
  status: "UP" | "DOWN" | "DEGRADED" | "SIMULATED";
  latencyMs: number | null;
  detail?: string;
}
