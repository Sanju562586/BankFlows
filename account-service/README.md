# Account Service

Core ledger and account-management microservice for **BankFlow**. It owns customer bank accounts, enforces strict balance invariants with pessimistic database locks, maintains an immutable double-entry audit ledger, and publishes account and balance domain events to Kafka.

---

## Architecture & Responsibilities

```text
+--------------------------------+
|  Client / Gateway / Services   |
+---------------+----------------+
                |  REST JSON (HTTP :8081)
                v
+--------------------------------+
|       AccountController        |
|           /accounts            |
+---------------+----------------+
                |
                v
+--------------------------------+      PESSIMISTIC_WRITE      +----------------------------+
|       AccountServiceImpl       | --------------------------> |         PostgreSQL         |
|  (Ordered locking & ledgering) |                             |     bankflow_accounts      |
+-------+----------------+-------+                             | accounts / account_txns    |
        |                |                                     +----------------------------+
        |                |  BalanceUpdatedEvent (key: accountId)
        |                +-----------------------------------> [ Kafka: balance-updates ]
        |
        |  AccountCreatedEvent (key: accountId)
        +----------------------------------------------------> [ Kafka: account-events  ]
```

- **Account Lifecycle**: Generates `acc-<8-char>` IDs and unique 10-digit account numbers, defaults currency to `INR`, sets status to `ACTIVE`, and records an `"Initial Deposit"` ledger entry when `initialBalance > 0`.
- **Deadlock-Safe Atomic Transfers**: Acquires `PESSIMISTIC_WRITE` row locks in deterministic account ID order (`fromAccountId.compareTo(toAccountId) < 0`) so concurrent transfers between the same pair of accounts never deadlock.
- **Double-Entry Audit Ledger**: Every credit, debit, and transfer writes immutable records to `account_transactions` with `balance_after` snapshots and counterparty tracking.
- **Resilient Event Publishing**: Emits `AccountCreatedEvent` (`account-events`) and `BalanceUpdatedEvent` (`balance-updates`) keyed by `accountId`.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Language | Java 17 |
| Framework | Spring Boot 3.2.5 (Web, Data JPA, Validation, Actuator) |
| Messaging | Spring Kafka (`StringSerializer` / `JsonSerializer`) |
| Persistence | PostgreSQL (runtime), H2 (unit tests) |
| Observability | Spring Boot Actuator + Micrometer Prometheus |
| Shared Contracts | `com.bankflow:common-dto` |

---

## Configuration

Configured in [`src/main/resources/application.yml`](src/main/resources/application.yml):

| Property | Default | Environment Variable |
|---|---|---|
| `server.port` | `8081` | `SERVER_PORT` |
| `spring.datasource.url` | `jdbc:postgresql://localhost:5432/bankflow_accounts` | `SPRING_DATASOURCE_URL` |
| `spring.datasource.username` | `bankflow` | `SPRING_DATASOURCE_USERNAME` |
| `spring.datasource.password` | `bankflow_secret` | `SPRING_DATASOURCE_PASSWORD` |
| `spring.kafka.bootstrap-servers` | `localhost:9092` | `SPRING_KAFKA_BOOTSTRAP_SERVERS` |
| `spring.jpa.hibernate.ddl-auto` | `update` | — |
| `management.endpoints.web.exposure.include` | `health,info,prometheus` | — |

---

## Database Schema (`bankflow_accounts`)

| Table | Purpose | Key Columns |
|---|---|---|
| `accounts` | Account state and optimistic lock `@Version` | `id` (PK), `account_number` (unique, 10 chars), `customer_id`, `balance` (`DECIMAL(19,4)`), `currency`, `status`, `version` |
| `account_transactions` | Immutable credit/debit audit trail | `id` (PK), `transaction_id`, `account_id`, `amount`, `operation_type` (`DEBIT`/`CREDIT`), `counterparty_account`, `balance_after`, `created_at` |

---

## Kafka Topics Published

| Topic | Key | Event Contract | Trigger |
|---|---|---|---|
| `account-events` | `accountId` | `AccountCreatedEvent` | Account creation (`POST /accounts`) |
| `balance-updates` | `accountId` | `BalanceUpdatedEvent` | Direct balance update or transfer (`DEBIT` & `CREDIT` events) |

> Producer uses `acks: all`, `retries: 3`, and `spring.json.add.type.headers: false`.

---

## API Reference

Base path: `/accounts`

| Method | Endpoint | Success Status | Description |
|---|---|---|---|
| `POST` | `/accounts` | `201 Created` | Create a new customer account |
| `GET` | `/accounts` | `200 OK` | List all accounts |
| `GET` | `/accounts/{id}` | `200 OK` | Lookup account by `id` or 10-digit `accountNumber` |
| `GET` | `/accounts/{id}/balance` | `200 OK` | Fetch current balance snapshot |
| `POST` | `/accounts/{id}/balance` | `200 OK` | Perform a `DEBIT` or `CREDIT` operation |
| `POST` | `/accounts/transfer` | `200 OK` | Atomically transfer funds between two accounts |
| `GET` | `/accounts/{id}/transactions` | `200 OK` | Paginated ledger history (`size=20` default, newest first) |

### Error Responses

| Exception | HTTP Status | Reason |
|---|---|---|
| `AccountNotFoundException` | `404 Not Found` | Account ID or account number does not exist |
| `InsufficientBalanceException` | `409 Conflict` | Debit or transfer exceeds available balance |
| `InvalidOperationException` | `400 Bad Request` | Inactive account, self-transfer, invalid operation type, or non-positive amount |
| `MethodArgumentNotValidException` | `400 Bad Request` | Bean validation failure on request body |

---

## Request Examples

### 1. Create an Account
```powershell
Invoke-RestMethod -Uri "http://localhost:8081/accounts" -Method Post -ContentType "application/json" -Body '{
  "customerId": "cust-1",
  "customerName": "Aarav Sharma",
  "email": "aarav@example.com",
  "phoneNumber": "+919876543210",
  "currency": "INR",
  "initialBalance": 5000.00
}'
```

### 2. Transfer Funds
```powershell
Invoke-RestMethod -Uri "http://localhost:8081/accounts/transfer" -Method Post -ContentType "application/json" -Body '{
  "fromAccountId": "acc-2151ff74",
  "toAccountId": "acc-2a9ac664",
  "amount": 1000.00,
  "description": "Rent payment"
}'
```

### 3. Direct Balance Debit / Credit
```powershell
Invoke-RestMethod -Uri "http://localhost:8081/accounts/acc-2151ff74/balance" -Method Post -ContentType "application/json" -Body '{
  "transactionId": "txn-1001",
  "operationType": "DEBIT",
  "amount": 250.00,
  "counterpartyAccountId": "acc-2a9ac664",
  "description": "Saga debit"
}'
```

---

## Running Locally

### Prerequisites
- JDK 17 & Maven 3.9+
- Infrastructure running (`docker compose -f infrastructure\docker-compose.yml up -d`)
- `bankflow_accounts` database created in PostgreSQL:
  ```powershell
  docker exec -it bankflow-postgres psql -U bankflow -d bankflow_payments -c "CREATE DATABASE bankflow_accounts;"
  ```

### Commands
```powershell
# Build shared DTO dependency (if not yet installed)
mvn -pl common-dto install

# Run unit tests (AccountServiceTest - 5 tests covering creation, concurrency, and transfers)
mvn -pl account-service test

# Start the service
mvn -pl account-service spring-boot:run
```

Health & metrics:
- Health: `http://localhost:8081/actuator/health`
- Prometheus metrics: `http://localhost:8081/actuator/prometheus`
