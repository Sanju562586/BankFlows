"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, bankflowApi } from "@/lib/api";
import {
  createDemoAccount,
  createDemoNotification,
  createDemoPayment,
  createInitialDemoState,
  simulateFraudScore,
  validatePaymentLimits,
  type DemoState,
} from "@/lib/simulator";
import type {
  AccountResponse,
  AuthUser,
  CreateAccountRequest,
  DashboardMode,
  FraudAlertResponse,
  FraudEvaluationRequest,
  FraudEvaluationResponse,
  KafkaEventLog,
  KafkaTopic,
  NotificationChannel,
  NotificationRecord,
  PaymentRequest,
  PaymentResponse,
  ServiceHealth,
  TokenResponse,
} from "@/types/bankflow";

const TOKEN_STORAGE_KEY = "bankflow_jwt_token";
const USER_STORAGE_KEY = "bankflow_current_user";

export interface RegisterPayload {
  fullName: string;
  username: string;
  email: string;
  phoneNumber: string;
  password: string;
}

export interface RegisterResult {
  requiresVerification: boolean;
  email: string;
  username: string;
  deliveredVia: "resend" | "sendgrid" | "smtp" | "demo";
  devOtp?: string;
  message: string;
}

export interface ResendOtpResult {
  email: string;
  deliveredVia: "resend" | "sendgrid" | "smtp" | "demo";
  devOtp?: string;
  message: string;
}

export interface UseBankFlowReturn {
  mode: DashboardMode;
  setMode: (m: DashboardMode) => void;
  autoRefresh: boolean;
  setAutoRefresh: (v: boolean) => void;
  isLoading: boolean;
  lastSyncedAt: string | null;
  backendError: string | null;
  tokenInfo: TokenResponse | null;
  token: string | null;
  currentUser: AuthUser | null;
  authReady: boolean;
  login: (identifier: string, password: string) => Promise<AuthUser>;
  register: (payload: RegisterPayload) => Promise<RegisterResult>;
  verifyOtp: (identifier: string, otp: string) => Promise<AuthUser>;
  resendOtp: (identifier: string) => Promise<ResendOtpResult>;
  logout: () => void;
  authenticate: (username?: string, role?: string) => Promise<void>;
  refreshNow: () => Promise<void>;

  accounts: AccountResponse[];
  payments: PaymentResponse[];
  evaluations: FraudEvaluationResponse[];
  alerts: FraudAlertResponse[];
  notifications: NotificationRecord[];
  kafkaEvents: KafkaEventLog[];
  services: ServiceHealth[];

  selectedTxId: string | null;
  setSelectedTxId: (id: string | null) => void;
  selectedTransaction: PaymentResponse | null;

  initiatePayment: (
    req: PaymentRequest,
    idempotencyKey?: string
  ) => Promise<PaymentResponse>;
  createAccount: (req: CreateAccountRequest) => Promise<AccountResponse>;
  evaluateFraud: (
    req: FraudEvaluationRequest
  ) => Promise<FraudEvaluationResponse>;
  sendTestNotification: (
    channel?: NotificationChannel,
    message?: string
  ) => Promise<NotificationRecord>;
  clearKafkaEvents: () => void;
}

export function useBankFlowData(): UseBankFlowReturn {
  const [mode, setMode] = useState<DashboardMode>("live");
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [backendError, setBackendError] = useState<string | null>(null);

  // Auth state
  const [token, setToken] = useState<string | null>(null);
  const [tokenInfo, setTokenInfo] = useState<TokenResponse | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);

  // Live data state
  const [liveAccounts, setLiveAccounts] = useState<AccountResponse[]>([]);
  const [livePayments, setLivePayments] = useState<PaymentResponse[]>([]);
  const [liveEvaluations, setLiveEvaluations] = useState<
    FraudEvaluationResponse[]
  >([]);
  const [liveAlerts, setLiveAlerts] = useState<FraudAlertResponse[]>([]);
  const [liveNotifications, setLiveNotifications] = useState<
    NotificationRecord[]
  >([]);
  const [liveKafkaEvents, setLiveKafkaEvents] = useState<KafkaEventLog[]>([]);
  const [liveServices, setLiveServices] = useState<ServiceHealth[]>([
    { id: "api-gateway", name: "API Gateway", port: 8080, status: "DOWN", latencyMs: null },
    { id: "account-service", name: "Account Service", port: 8081, status: "DOWN", latencyMs: null },
    { id: "payment-service", name: "Payment Service", port: 8082, status: "DOWN", latencyMs: null },
    { id: "fraud-detection-service", name: "Fraud Detection", port: 8083, status: "DOWN", latencyMs: null },
    { id: "notification-service", name: "Notification Service", port: 8084, status: "DOWN", latencyMs: null },
    { id: "kafka", name: "Kafka (KRaft)", port: 9092, status: "DOWN", latencyMs: null },
    { id: "postgres", name: "PostgreSQL 15", port: 5432, status: "DOWN", latencyMs: null },
    { id: "redis", name: "Redis 7", port: 6379, status: "DOWN", latencyMs: null },
  ]);

  // Demo simulator state
  const [demo, setDemo] = useState<DemoState>(() => createInitialDemoState());

  // Selected transaction for Saga Stepper
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);

  // Track seen items in Live mode to emit Kafka event terminal entries
  const seenKeysRef = useRef<Set<string>>(new Set());
  const offsetCounterRef = useRef<number>(100);
  const provisioningRef = useRef<boolean>(false);
  const demoRef = useRef<DemoState>(demo);
  useEffect(() => {
    demoRef.current = demo;
  }, [demo]);

  const pushLiveKafkaEvent = useCallback(
    (
      dedupKey: string,
      topic: KafkaTopic,
      key: string,
      eventType: string,
      payload: Record<string, unknown>,
      timestamp?: string
    ) => {
      if (seenKeysRef.current.has(dedupKey)) return;
      seenKeysRef.current.add(dedupKey);
      offsetCounterRef.current += 1;
      const entry: KafkaEventLog = {
        id: `live-${dedupKey}`,
        topic,
        partition: Math.abs(key.split("").reduce((a, c) => a + c.charCodeAt(0), 0)) % 4,
        offset: offsetCounterRef.current,
        key,
        eventType,
        timestamp: timestamp || new Date().toISOString(),
        payload,
      };
      setLiveKafkaEvents((prev) => [entry, ...prev].slice(0, 150));
    },
    []
  );

  // Load saved JWT & User on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(TOKEN_STORAGE_KEY);
      if (saved) setToken(saved);
      const savedUser = localStorage.getItem(USER_STORAGE_KEY);
      if (savedUser) {
        const parsed = JSON.parse(savedUser) as AuthUser;
        setCurrentUser(parsed);
      }
    } catch {
      // ignore storage errors
    } finally {
      setAuthReady(true);
    }
  }, []);

  const ensureDemoUserAccount = useCallback((user: AuthUser) => {
    if (user.role !== "ROLE_CUSTOMER") return;
    setDemo((prev) => {
      const exists = prev.accounts.some(
        (a) =>
          a.customerId === user.customerId ||
          (user.accountId && a.id === user.accountId)
      );
      if (exists) return prev;
      const hash = Math.abs(
        user.customerId
          .split("")
          .reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 7)
      );
      const suffix = String(100000 + (hash % 900000));
      const newAcc: AccountResponse = {
        id: user.accountId || `acc-${user.customerId.slice(-6)}`,
        accountNumber: `4091${suffix}`,
        customerId: user.customerId,
        customerName: user.fullName,
        email: user.email,
        phoneNumber: user.phoneNumber,
        currency: "INR",
        balance: 100000,
        status: "ACTIVE",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      return {
        ...prev,
        accounts: [newAcc, ...prev.accounts],
      };
    });
  }, []);

  useEffect(() => {
    if (currentUser) {
      ensureDemoUserAccount(currentUser);
    }
  }, [currentUser, ensureDemoUserAccount]);

  const login = useCallback(
    async (identifier: string, password: string): Promise<AuthUser> => {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        const err = new Error(data?.message || "Login failed") as Error & {
          requiresVerification?: boolean;
          email?: string;
        };
        err.requiresVerification = Boolean(data?.requiresVerification);
        err.email = data?.email;
        throw err;
      }
      const user = data.user as AuthUser;
      setCurrentUser(user);
      if (data.token) {
        setToken(data.token);
        try {
          localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
        } catch {
          // ignore
        }
      }
      try {
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
      } catch {
        // ignore
      }
      ensureDemoUserAccount(user);
      return user;
    },
    [ensureDemoUserAccount]
  );

  const register = useCallback(
    async (payload: RegisterPayload): Promise<RegisterResult> => {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.message || "Registration failed");
      }
      return data as RegisterResult;
    },
    []
  );

  const verifyOtp = useCallback(
    async (identifier: string, otp: string): Promise<AuthUser> => {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, otp, mode }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.message || "OTP verification failed");
      }
      const user = data.user as AuthUser;
      setCurrentUser(user);
      if (data.token) {
        setToken(data.token);
        try {
          localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
        } catch {
          // ignore
        }
      }
      try {
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
      } catch {
        // ignore
      }
      ensureDemoUserAccount(user);
      return user;
    },
    [mode, ensureDemoUserAccount]
  );

  const resendOtp = useCallback(
    async (identifier: string): Promise<ResendOtpResult> => {
      const res = await fetch("/api/auth/resend-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.message || "Failed to resend OTP");
      }
      return data as ResendOtpResult;
    },
    []
  );

  const logout = useCallback(() => {
    setCurrentUser(null);
    setToken(null);
    setTokenInfo(null);
    try {
      localStorage.removeItem(USER_STORAGE_KEY);
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const authenticate = useCallback(
    async (username = "admin-operator", role = "ROLE_ADMIN") => {
      const res = await bankflowApi.issueToken(username, role);
      setToken(res.token);
      setTokenInfo(res);
      try {
        localStorage.setItem(TOKEN_STORAGE_KEY, res.token);
      } catch {
        // ignore
      }
      setBackendError(null);
      return;
    },
    []
  );

  const fetchLive = useCallback(async () => {
    setIsLoading(true);
    try {
      // 1. Always probe actuator health
      const healthRes = await bankflowApi.fetchHealth();
      setLiveServices(healthRes.services);

      const gatewayUp =
        healthRes.services.find((s) => s.id === "api-gateway")?.status === "UP";

      if (!gatewayUp) {
        setBackendError(
          "API Gateway (localhost:8080) is offline. Start backend services or switch to Demo Mode."
        );
        setLastSyncedAt(new Date().toISOString());
        return;
      }

      // 2. Ensure JWT token exists
      let activeToken = token;
      if (!activeToken && currentUser) {
        const tok = await bankflowApi.issueToken(
          currentUser.username,
          currentUser.role
        );
        activeToken = tok.token;
        setToken(tok.token);
        setTokenInfo(tok);
        try {
          localStorage.setItem(TOKEN_STORAGE_KEY, tok.token);
        } catch {
          // ignore
        }
      }
      if (!activeToken) {
        setLastSyncedAt(new Date().toISOString());
        return;
      }

      // 3. Fetch core datasets in parallel
      let [accountsRes, evalsRes, alertsRes, notifsRes] =
        await Promise.allSettled([
          bankflowApi.getAccounts(activeToken),
          bankflowApi.getFraudEvaluations(activeToken),
          bankflowApi.getFraudAlerts(activeToken),
          bankflowApi.getNotificationFeed(activeToken, 50),
        ]);

      // If 401, refresh token for the CURRENT user (never escalate privileges!)
      if (
        accountsRes.status === "rejected" &&
        accountsRes.reason instanceof ApiError &&
        accountsRes.reason.status === 401
      ) {
        if (!currentUser) {
          setLastSyncedAt(new Date().toISOString());
          return;
        }
        const tok = await bankflowApi.issueToken(
          currentUser.username,
          currentUser.role
        );
        activeToken = tok.token;
        setToken(tok.token);
        setTokenInfo(tok);
        try {
          localStorage.setItem(TOKEN_STORAGE_KEY, tok.token);
        } catch {
          // ignore
        }
        [accountsRes, evalsRes, alertsRes, notifsRes] =
          await Promise.allSettled([
            bankflowApi.getAccounts(activeToken),
            bankflowApi.getFraudEvaluations(activeToken),
            bankflowApi.getFraudAlerts(activeToken),
            bankflowApi.getNotificationFeed(activeToken, 50),
          ]);
      }

      let accountsList =
        accountsRes.status === "fulfilled" ? accountsRes.value : [];

      // Auto-provision ₹1,00,000 live account if a verified customer doesn't have one yet
      if (
        currentUser?.role === "ROLE_CUSTOMER" &&
        accountsRes.status === "fulfilled" &&
        !provisioningRef.current
      ) {
        const matched = accountsList.find(
          (a) =>
            a.customerId === currentUser.customerId ||
            (currentUser.accountId && a.id === currentUser.accountId) ||
            a.email.toLowerCase() === currentUser.email.toLowerCase()
        );
        if (!matched) {
          provisioningRef.current = true;
          try {
            const provisioned = await bankflowApi.ensureCustomerAccount(
              currentUser.id
            );
            if (provisioned.account) {
              accountsList = [provisioned.account, ...accountsList];
            }
            if (provisioned.user) {
              setCurrentUser(provisioned.user);
              try {
                localStorage.setItem(
                  USER_STORAGE_KEY,
                  JSON.stringify(provisioned.user)
                );
              } catch {
                // ignore
              }
            }
          } catch {
            // Will retry on next sync if transient
          } finally {
            provisioningRef.current = false;
          }
        }
      }

      setLiveAccounts(accountsList);

      // Emit account-events for newly observed accounts
      for (const acc of accountsList) {
        pushLiveKafkaEvent(
          `acc-${acc.id}`,
          "account-events",
          acc.id,
          "AccountCreatedEvent",
          {
            accountId: acc.id,
            customerName: acc.customerName,
            balance: acc.balance,
            currency: acc.currency,
          },
          acc.createdAt
        );
      }

      // Fetch payments: Admin fetches all payments in one call; Customer fetches their account's payments
      let sortedPayments: PaymentResponse[] = [];
      if (currentUser?.role === "ROLE_CUSTOMER") {
        const myAcc = accountsList.find(
          (a) =>
            a.customerId === currentUser.customerId ||
            (currentUser.accountId && a.id === currentUser.accountId) ||
            a.email.toLowerCase() === currentUser.email.toLowerCase()
        );
        if (myAcc) {
          try {
            sortedPayments = await bankflowApi.getPaymentsByAccount(
              activeToken!,
              myAcc.id
            );
          } catch {
            sortedPayments = [];
          }
        }
      } else {
        try {
          sortedPayments = await bankflowApi.getAllPayments(activeToken!);
        } catch {
          // Fallback to per-account fetch if needed
          if (accountsList.length > 0) {
            const paymentResults = await Promise.allSettled(
              accountsList.map((acc) =>
                bankflowApi.getPaymentsByAccount(activeToken!, acc.id)
              )
            );
            const mergedMap = new Map<string, PaymentResponse>();
            for (const r of paymentResults) {
              if (r.status === "fulfilled") {
                for (const p of r.value) {
                  mergedMap.set(p.transactionId, p);
                }
              }
            }
            sortedPayments = Array.from(mergedMap.values());
          }
        }
      }

      sortedPayments.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      setLivePayments(sortedPayments);

      for (const p of sortedPayments) {
        pushLiveKafkaEvent(
          `txn-init-${p.transactionId}`,
          "txn-events",
          p.transactionId,
          "TransactionInitiatedEvent",
          {
            transactionId: p.transactionId,
            fromAccountId: p.fromAccountId,
            toAccountId: p.toAccountId,
            amount: p.amount,
            paymentMode: p.paymentMode,
          },
          p.createdAt
        );
        if (p.status === "COMPLETED") {
          pushLiveKafkaEvent(
            `txn-done-${p.transactionId}`,
            "balance-updates",
            p.fromAccountId,
            "BalanceUpdatedEvent",
            {
              transactionId: p.transactionId,
              status: p.status,
              amount: p.amount,
            },
            p.updatedAt
          );
        } else if (
          p.status === "REJECTED" ||
          p.status === "COMPENSATED" ||
          p.status === "FAILED"
        ) {
          pushLiveKafkaEvent(
            `txn-rej-${p.transactionId}`,
            "txn-rejected",
            p.transactionId,
            "TransactionRejectedEvent",
            {
              transactionId: p.transactionId,
              status: p.status,
              reason: p.failureReason,
            },
            p.updatedAt
          );
        }
      }

      if (evalsRes.status === "fulfilled") {
        setLiveEvaluations(evalsRes.value);
        for (const ev of evalsRes.value) {
          if (ev.decision === "APPROVE" || ev.decision === "FLAG") {
            pushLiveKafkaEvent(
              `eval-app-${ev.transactionId}`,
              "txn-approved",
              ev.transactionId,
              "TransactionApprovedEvent",
              {
                transactionId: ev.transactionId,
                riskScore: ev.riskScore,
                riskLevel: ev.riskLevel,
                decision: ev.decision,
              },
              ev.evaluatedAt
            );
          }
        }
      }

      if (alertsRes.status === "fulfilled") {
        setLiveAlerts(alertsRes.value);
        for (const al of alertsRes.value) {
          pushLiveKafkaEvent(
            `alert-${al.transactionId}`,
            "fraud-alerts",
            al.transactionId,
            "FraudAlertEvent",
            {
              transactionId: al.transactionId,
              riskScore: al.riskScore,
              riskLevel: al.riskLevel,
              reason: al.reason,
            },
            al.alertedAt
          );
        }
      }

      if (notifsRes.status === "fulfilled") {
        setLiveNotifications(notifsRes.value);
      }

      setBackendError(null);
      setLastSyncedAt(new Date().toISOString());
    } catch (err) {
      setBackendError(
        err instanceof Error ? err.message : "Failed to sync with backend"
      );
    } finally {
      setIsLoading(false);
    }
  }, [token, currentUser, pushLiveKafkaEvent]);

  // Poll in Live mode
  useEffect(() => {
    if (mode !== "live") return;
    fetchLive();
    if (!autoRefresh) return;
    const id = setInterval(fetchLive, 4000);
    return () => clearInterval(id);
  }, [mode, autoRefresh, fetchLive]);

  const accounts = mode === "live" ? liveAccounts : demo.accounts;
  const payments = mode === "live" ? livePayments : demo.payments;
  const evaluations = mode === "live" ? liveEvaluations : demo.evaluations;
  const alerts = mode === "live" ? liveAlerts : demo.alerts;
  const notifications = mode === "live" ? liveNotifications : demo.notifications;
  const kafkaEvents = mode === "live" ? liveKafkaEvents : demo.kafkaEvents;
  const services = mode === "live" ? liveServices : demo.services;

  // Keep selectedTxId valid
  useEffect(() => {
    if (payments.length === 0) {
      if (selectedTxId !== null) setSelectedTxId(null);
      return;
    }
    if (!selectedTxId || !payments.some((p) => p.transactionId === selectedTxId)) {
      setSelectedTxId(payments[0].transactionId);
    }
  }, [payments, selectedTxId]);

  const selectedTransaction = useMemo(
    () => payments.find((p) => p.transactionId === selectedTxId) || null,
    [payments, selectedTxId]
  );

  // Actions
  const initiatePayment = useCallback(
    async (req: PaymentRequest, idempotencyKey?: string): Promise<PaymentResponse> => {
      const key =
        idempotencyKey?.trim() ||
        `idem-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;

      if (mode === "live") {
        if (!token) throw new Error("Not authenticated with API Gateway");
        const created = await bankflowApi.initiatePayment(token, key, req);
        setLivePayments((prev) => [
          created,
          ...prev.filter((p) => p.transactionId !== created.transactionId),
        ]);
        setSelectedTxId(created.transactionId);
        // Trigger follow-up refreshes so Saga progression updates immediately
        setTimeout(() => {
          fetchLive();
        }, 700);
        setTimeout(() => {
          fetchLive();
        }, 1800);
        return created;
      }

      // Demo mode simulation: check idempotency key first
      const existing = demoRef.current.payments.find(
        (p) => p.idempotencyKey === key
      );
      if (existing) {
        const samePayload =
          existing.fromAccountId === req.fromAccountId.trim() &&
          existing.toAccountId === req.toAccountId.trim() &&
          Number(existing.amount) === Number(req.amount) &&
          existing.paymentMode === req.paymentMode;
        if (!samePayload) {
          throw new Error(
            `Idempotency-Key '${key}' was already used with a different payment payload`
          );
        }
        setSelectedTxId(existing.transactionId);
        return existing;
      }

      const limitErr = validatePaymentLimits(
        req.paymentMode,
        req.amount,
        req.fromAccountId,
        req.toAccountId
      );
      if (limitErr) throw new Error(limitErr);

      const srcByIdOrNum = demoRef.current.accounts.find(
        (a) =>
          a.id === req.fromAccountId.trim() ||
          a.accountNumber === req.fromAccountId.trim()
      );
      const dstByIdOrNum = demoRef.current.accounts.find(
        (a) =>
          a.id === req.toAccountId.trim() ||
          a.accountNumber === req.toAccountId.trim()
      );
      if (srcByIdOrNum && dstByIdOrNum && srcByIdOrNum.id === dstByIdOrNum.id) {
        throw new Error("Self-transfer is not allowed (same account)");
      }

      const normalizedReq: PaymentRequest = {
        ...req,
        fromAccountId: srcByIdOrNum ? srcByIdOrNum.id : req.fromAccountId.trim(),
        toAccountId: dstByIdOrNum ? dstByIdOrNum.id : req.toAccountId.trim(),
      };

      const cutoffMs = Date.now() - 60_000;
      const recentTxnsCount = demoRef.current.payments.filter(
        (p) =>
          p.fromAccountId === normalizedReq.fromAccountId &&
          new Date(p.createdAt).getTime() >= cutoffMs
      ).length;

      const newTx = createDemoPayment(normalizedReq, key);
      setSelectedTxId(newTx.transactionId);

      setDemo((prev) => ({
        ...prev,
        payments: [newTx, ...prev.payments],
        kafkaEvents: [
          {
            id: `evt-${Date.now()}-1`,
            topic: "txn-events",
            partition: 1,
            offset: prev.kafkaEvents.length + 1050,
            key: newTx.transactionId,
            eventType: "TransactionInitiatedEvent",
            timestamp: new Date().toISOString(),
            payload: {
              transactionId: newTx.transactionId,
              fromAccountId: normalizedReq.fromAccountId,
              toAccountId: normalizedReq.toAccountId,
              amount: normalizedReq.amount,
              paymentMode: normalizedReq.paymentMode,
            },
          },
          ...prev.kafkaEvents,
        ],
      }));

      // Step 2: Fraud evaluation after 700ms
      setTimeout(() => {
        const evalRes = simulateFraudScore(
          {
            transactionId: newTx.transactionId,
            fromAccountId: normalizedReq.fromAccountId,
            toAccountId: normalizedReq.toAccountId,
            amount: normalizedReq.amount,
            paymentMode: normalizedReq.paymentMode,
          },
          recentTxnsCount
        );

        setDemo((prev) => {
          const isFraud = evalRes.decision === "REJECT";
          const nextAlerts = isFraud
            ? [
                {
                  transactionId: newTx.transactionId,
                  fromAccountId: normalizedReq.fromAccountId,
                  toAccountId: normalizedReq.toAccountId,
                  amount: normalizedReq.amount,
                  riskScore: evalRes.riskScore,
                  riskLevel: evalRes.riskLevel,
                  decision: evalRes.decision,
                  reason: `Fraud score ${evalRes.riskScore.toFixed(2)} (${evalRes.riskLevel})`,
                  triggeredRuleCodes: evalRes.signals.map((s) => s.ruleCode),
                  alertedAt: new Date().toISOString(),
                },
                ...prev.alerts,
              ]
            : prev.alerts;

          const updatedPayments = prev.payments.map((p) =>
            p.transactionId === newTx.transactionId
              ? {
                  ...p,
                  status: isFraud ? ("REJECTED" as const) : ("APPROVED" as const),
                  sagaState: isFraud ? "REJECTED_BY_FRAUD" : "DEBITING_SOURCE",
                  failureReason: isFraud
                    ? `Blocked by Fraud Engine (score ${evalRes.riskScore.toFixed(2)})`
                    : null,
                  updatedAt: new Date().toISOString(),
                }
              : p
          );

          const srcAcc = prev.accounts.find(
            (a) => a.id === normalizedReq.fromAccountId
          );
          const notif = isFraud
            ? createDemoNotification(
                "EMAIL",
                srcAcc?.customerId || normalizedReq.fromAccountId,
                newTx.transactionId,
                srcAcc?.email || "security@bankflow.in",
                "Fraud Alert: Transaction Blocked",
                `Payment ${newTx.transactionId} of ₹${normalizedReq.amount} was blocked.`
              )
            : null;

          return {
            ...prev,
            evaluations: [evalRes, ...prev.evaluations],
            alerts: nextAlerts,
            payments: updatedPayments,
            notifications: notif
              ? [notif, ...prev.notifications]
              : prev.notifications,
            kafkaEvents: [
              {
                id: `evt-${Date.now()}-2`,
                topic: isFraud ? "fraud-alerts" : "txn-approved",
                partition: 2,
                offset: prev.kafkaEvents.length + 1051,
                key: newTx.transactionId,
                eventType: isFraud
                  ? "FraudAlertEvent"
                  : "TransactionApprovedEvent",
                timestamp: new Date().toISOString(),
                payload: {
                  transactionId: newTx.transactionId,
                  riskScore: evalRes.riskScore,
                  decision: evalRes.decision,
                },
              },
              ...prev.kafkaEvents,
            ],
          };
        });

        // Step 3: Saga Debit/Credit completion if approved
        if (evalRes.decision !== "REJECT") {
          setTimeout(() => {
            setDemo((prev) => {
              const src = prev.accounts.find(
                (a) => a.id === normalizedReq.fromAccountId
              );
              const dst = prev.accounts.find(
                (a) => a.id === normalizedReq.toAccountId
              );

              const insufficient = !src || src.balance < normalizedReq.amount;
              const missingDst = !dst;

              let finalStatus: PaymentResponse["status"] = "COMPLETED";
              let finalSaga = "COMPLETED";
              let failureReason: string | null = null;

              let nextAccounts = prev.accounts;
              if (insufficient) {
                finalStatus = "FAILED";
                finalSaga = "DEBIT_FAILED";
                failureReason = "Insufficient balance in source account";
              } else if (missingDst) {
                finalStatus = "COMPENSATED";
                finalSaga = "COMPENSATED";
                failureReason = `Destination ${normalizedReq.toAccountId} not found; source refunded`;
              } else {
                nextAccounts = prev.accounts.map((a) => {
                  if (a.id === normalizedReq.fromAccountId) {
                    return {
                      ...a,
                      balance: Number(
                        (a.balance - normalizedReq.amount).toFixed(2)
                      ),
                      updatedAt: new Date().toISOString(),
                    };
                  }
                  if (a.id === normalizedReq.toAccountId) {
                    return {
                      ...a,
                      balance: Number(
                        (a.balance + normalizedReq.amount).toFixed(2)
                      ),
                      updatedAt: new Date().toISOString(),
                    };
                  }
                  return a;
                });
              }

              const notif = createDemoNotification(
                "SMS",
                src?.customerId || normalizedReq.fromAccountId,
                newTx.transactionId,
                src?.phoneNumber || "+91-9876543210",
                `Payment ${finalStatus}`,
                `Transfer of ₹${normalizedReq.amount.toLocaleString("en-IN")} (${normalizedReq.paymentMode}) -> ${finalStatus}`
              );

              return {
                ...prev,
                accounts: nextAccounts,
                payments: prev.payments.map((p) =>
                  p.transactionId === newTx.transactionId
                    ? {
                        ...p,
                        status: finalStatus,
                        sagaState: finalSaga,
                        failureReason,
                        updatedAt: new Date().toISOString(),
                      }
                    : p
                ),
                notifications: [notif, ...prev.notifications],
                kafkaEvents: [
                  {
                    id: `evt-${Date.now()}-3`,
                    topic: "balance-updates",
                    partition: 0,
                    offset: prev.kafkaEvents.length + 1052,
                    key: req.fromAccountId,
                    eventType: "BalanceUpdatedEvent",
                    timestamp: new Date().toISOString(),
                    payload: {
                      transactionId: newTx.transactionId,
                      status: finalStatus,
                      amount: req.amount,
                    },
                  },
                  ...prev.kafkaEvents,
                ],
              };
            });
          }, 950);
        }
      }, 750);

      return newTx;
    },
    [mode, token, fetchLive]
  );

  const createAccount = useCallback(
    async (req: CreateAccountRequest): Promise<AccountResponse> => {
      if (mode === "live") {
        if (!token) throw new Error("Not authenticated with API Gateway");
        const created = await bankflowApi.createAccount(token, req);
        setLiveAccounts((prev) => [created, ...prev]);
        return created;
      }

      const acc = createDemoAccount(req);
      setDemo((prev) => ({
        ...prev,
        accounts: [acc, ...prev.accounts],
        kafkaEvents: [
          {
            id: `evt-${Date.now()}`,
            topic: "account-events",
            partition: 0,
            offset: prev.kafkaEvents.length + 1060,
            key: acc.id,
            eventType: "AccountCreatedEvent",
            timestamp: new Date().toISOString(),
            payload: {
              accountId: acc.id,
              customerName: acc.customerName,
              initialBalance: acc.balance,
            },
          },
          ...prev.kafkaEvents,
        ],
      }));
      return acc;
    },
    [mode, token]
  );

  const evaluateFraud = useCallback(
    async (req: FraudEvaluationRequest): Promise<FraudEvaluationResponse> => {
      if (mode === "live") {
        if (!token) throw new Error("Not authenticated with API Gateway");
        const res = await bankflowApi.evaluateFraud(token, req);
        setLiveEvaluations((prev) => [res, ...prev]);
        return res;
      }

      const res = simulateFraudScore(
        req,
        demoRef.current.payments.filter(
          (p) =>
            p.fromAccountId === req.fromAccountId &&
            new Date(p.createdAt).getTime() >= Date.now() - 60_000
        ).length
      );
      setDemo((prev) => ({
        ...prev,
        evaluations: [res, ...prev.evaluations],
      }));
      return res;
    },
    [mode, token]
  );

  const sendTestNotification = useCallback(
    async (
      channel: NotificationChannel = "SMS",
      message?: string
    ): Promise<NotificationRecord> => {
      if (mode === "live") {
        if (!token) throw new Error("Not authenticated with API Gateway");
        const rec = await bankflowApi.sendTestNotification(token, {
          channel,
          message,
        });
        setLiveNotifications((prev) => [rec, ...prev]);
        return rec;
      }

      const rec = createDemoNotification(
        channel,
        "cust-demo",
        selectedTxId || "txn-demo",
        channel === "EMAIL" ? "ops@bankflow.in" : "+91-9876543210",
        "BankFlow Operator Test",
        message || `Test ${channel} alert dispatched from BankFlow Dashboard`
      );
      setDemo((prev) => ({
        ...prev,
        notifications: [rec, ...prev.notifications],
      }));
      return rec;
    },
    [mode, token, selectedTxId]
  );

  const clearKafkaEvents = useCallback(() => {
    if (mode === "live") {
      setLiveKafkaEvents([]);
    } else {
      setDemo((prev) => ({ ...prev, kafkaEvents: [] }));
    }
  }, [mode]);

  return {
    mode,
    setMode,
    autoRefresh,
    setAutoRefresh,
    isLoading,
    lastSyncedAt,
    backendError,
    tokenInfo,
    token,
    currentUser,
    authReady,
    login,
    register,
    verifyOtp,
    resendOtp,
    logout,
    authenticate,
    refreshNow: fetchLive,
    accounts,
    payments,
    evaluations,
    alerts,
    notifications,
    kafkaEvents,
    services,
    selectedTxId,
    setSelectedTxId,
    selectedTransaction,
    initiatePayment,
    createAccount,
    evaluateFraud,
    sendTestNotification,
    clearKafkaEvents,
  };
}
