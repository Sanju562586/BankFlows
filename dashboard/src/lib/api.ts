import type {
  AccountResponse,
  AccountTransactionResponse,
  AuthUser,
  CreateAccountRequest,
  FraudAlertResponse,
  FraudEvaluationRequest,
  FraudEvaluationResponse,
  NotificationChannel,
  NotificationRecord,
  PaymentRequest,
  PaymentResponse,
  ServiceHealth,
  TokenResponse,
} from "@/types/bankflow";

export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(message: string, status: number, body?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
    cache: "no-store",
  });

  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!res.ok) {
    const msg =
      typeof parsed === "object" &&
      parsed !== null &&
      "message" in parsed &&
      typeof (parsed as { message: unknown }).message === "string"
        ? (parsed as { message: string }).message
        : `Request failed with HTTP ${res.status}`;
    throw new ApiError(msg, res.status, parsed);
  }

  return parsed as T;
}

export const bankflowApi = {
  async issueToken(
    username = "admin-operator",
    role = "ROLE_ADMIN"
  ): Promise<TokenResponse> {
    return request<TokenResponse>("/api/gateway/auth/token", {
      method: "POST",
      body: JSON.stringify({ username, role }),
    });
  },

  async getAccounts(token: string): Promise<AccountResponse[]> {
    return request<AccountResponse[]>("/api/gateway/accounts", {}, token);
  },

  async createAccount(
    token: string,
    payload: CreateAccountRequest
  ): Promise<AccountResponse> {
    return request<AccountResponse>(
      "/api/gateway/accounts",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      token
    );
  },

  async getAllPayments(token: string): Promise<PaymentResponse[]> {
    return request<PaymentResponse[]>("/api/gateway/payments", {}, token);
  },

  async getPaymentsByAccount(
    token: string,
    accountId: string
  ): Promise<PaymentResponse[]> {
    return request<PaymentResponse[]>(
      `/api/gateway/payments?accountId=${encodeURIComponent(accountId)}`,
      {},
      token
    );
  },

  async getAccountTransactions(
    token: string,
    accountId: string
  ): Promise<{ content: AccountTransactionResponse[] }> {
    return request<{ content: AccountTransactionResponse[] }>(
      `/api/gateway/accounts/${encodeURIComponent(accountId)}/transactions`,
      {},
      token
    );
  },

  async ensureCustomerAccount(userId: string): Promise<{
    user: AuthUser;
    account: AccountResponse | null;
    token?: string;
  }> {
    return request("/api/auth/provision-account", {
      method: "POST",
      body: JSON.stringify({ userId }),
    });
  },

  async getPaymentById(
    token: string,
    transactionId: string
  ): Promise<PaymentResponse> {
    return request<PaymentResponse>(
      `/api/gateway/payments/${encodeURIComponent(transactionId)}`,
      {},
      token
    );
  },

  async initiatePayment(
    token: string,
    idempotencyKey: string,
    payload: PaymentRequest
  ): Promise<PaymentResponse> {
    return request<PaymentResponse>(
      "/api/gateway/payments",
      {
        method: "POST",
        headers: {
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(payload),
      },
      token
    );
  },

  async getFraudEvaluations(
    token: string
  ): Promise<FraudEvaluationResponse[]> {
    return request<FraudEvaluationResponse[]>(
      "/api/gateway/fraud/evaluations",
      {},
      token
    );
  },

  async getFraudAlerts(token: string): Promise<FraudAlertResponse[]> {
    return request<FraudAlertResponse[]>(
      "/api/gateway/fraud/alerts",
      {},
      token
    );
  },

  async evaluateFraud(
    token: string,
    payload: FraudEvaluationRequest
  ): Promise<FraudEvaluationResponse> {
    return request<FraudEvaluationResponse>(
      "/api/gateway/fraud/evaluate",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      token
    );
  },

  async getNotificationFeed(
    token: string,
    limit = 50
  ): Promise<NotificationRecord[]> {
    return request<NotificationRecord[]>(
      `/api/gateway/notifications/feed?limit=${limit}`,
      {},
      token
    );
  },

  async sendTestNotification(
    token: string,
    payload?: {
      customerId?: string;
      transactionId?: string;
      channel?: NotificationChannel;
      recipient?: string;
      subject?: string;
      message?: string;
    }
  ): Promise<NotificationRecord> {
    return request<NotificationRecord>(
      "/api/gateway/notifications/test",
      {
        method: "POST",
        body: JSON.stringify(payload ?? {}),
      },
      token
    );
  },

  async fetchHealth(): Promise<{
    checkedAt: string;
    services: ServiceHealth[];
    onlineCount: number;
    totalMicroservices: number;
  }> {
    return request("/api/health");
  },
};
