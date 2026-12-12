# Payment Service

Payment initiation, idempotency enforcement, and Kafka infrastructure foundation for **BankFlow**. It validates payment requests, guarantees safe retries via persistent idempotency records, persists transaction state in PostgreSQL, and declares the platform's Kafka topics and error-handling consumer infrastructure.

---

## Architecture & Responsibilities

```text
+--------------------------------+
|      Client / API Gateway      |
+---------------+----------------+
                |  POST /payments (Idempotency-Key / X-Idempotency-Key)
                v
+--------------------------------+
|       PaymentController        |
|        /payments (:8082)       |
+---------------+----------------+
                |
                v
+--------------------------------+      Reserve & Cache        +----------------------------+
|       PaymentServiceImpl       | --------------------------> |   idempotency_records      |
|  (Validation & limit checks)   |                             |  (IN_PROGRESS / PROCESSED) |
+---------------+----------------+                             +----------------------------+
                |
                |  Persist Txn (PENDING_FRAUD_CHECK / STARTED)
                v
+--------------------------------+
|      payment_transactions      |  (PostgreSQL: bankflow_payments)
+--------------------------------+

Kafka Infrastructure (Payment Service):
  - KafkaTopicConfig    --[KafkaAdmin]--> Provisions 6 topics (txn-events, txn-approved,
                                          fraud-alerts, txn-rejected, account-events,
                                          balance-updates)
  - KafkaConsumerConfig --[3x Retry]----> Routes failed records to <topic>.DLT
```

- **Idempotent Payment Initiation**: Accepts `Idempotency-Key` (or `X-Idempotency-Key`), reserves an `IN_PROGRESS` record with `saveAndFlush` to catch concurrent races, and replays cached `PROCESSED` responses without creating duplicate transactions.
- **Payment Mode Guardrails**: Enforces positive amounts, blocks self-transfers (`fromAccountId == toAccountId`, case-insensitive), and validates configurable per-mode caps (`UPI`, `IMPS`, uncapped `NEFT`).
- **Kafka Platform Provisioning**: `KafkaTopicConfig` provisions all 6 core BankFlow Kafka topics on startup, while `KafkaConsumerConfig` configures manual-ack JSON consumers with a 3-attempt `FixedBackOff` retry policy and `<topic>.DLT` dead-letter routing.

> **Current Implementation Note**: `BankFlowEventPublisher` is implemented for async `KafkaTemplate` publishing, while `PaymentServiceImpl` currently handles persistence and idempotency without yet emitting `TransactionInitiatedEvent` or running Saga consumer orchestration (`KafkaProducerConfig` is a placeholder).

---

## Tech Stack

| Layer | Technology |
|---|---|
| Language | Java 17 |
| Framework | Spring Boot 3.2.5 (Web, Data JPA, Validation, Actuator) |
| Messaging | Spring Kafka (`ErrorHandlingDeserializer`, `JsonDeserializer`, `DeadLetterPublishingRecoverer`) |
| Persistence | PostgreSQL (runtime), H2 (tests) |
| Utilities | Lombok |
| Shared Contracts | `com.bankflow:common-dto` |

---

## Configuration

Configured in [`src/main/resources/application.yml`](src/main/resources/application.yml) and [`PaymentProperties.java`](src/main/java/com/bankflow/payment/config/PaymentProperties.java):

| Property | Default | Environment Variable |
|---|---|---|
| `server.port` | `8082` | `SERVER_PORT` |
| `spring.datasource.url` | `jdbc:postgresql://localhost:5432/bankflow_payments` | `SPRING_DATASOURCE_URL` |
| `spring.datasource.username` | `bankflow` | `SPRING_DATASOURCE_USERNAME` |
| `spring.datasource.password` | `bankflow_secret` | `SPRING_DATASOURCE_PASSWORD` |
| `spring.kafka.bootstrap-servers` | `localhost:9092` (Spring default) | `SPRING_KAFKA_BOOTSTRAP_SERVERS` |
| `bankflow.payment.limits.upi-max` | `100000.00` | — |
| `bankflow.payment.limits.imps-max` | `500000.00` | — |
| `bankflow.kafka.replication-factor` | `1` | — |
| `bankflow.kafka.retry.interval-ms` | `1000` | — |
| `bankflow.kafka.retry.max-attempts` | `3` | — |

---

## Database Schema (`bankflow_payments`)

| Table | Purpose | Key Columns |
|---|---|---|
| `payment_transactions` | Payment state and Saga tracking | `id` (PK, `txn-<uuid>`), `idempotency_key` (unique), `from_account_id`, `to_account_id`, `amount` (`DECIMAL(19,4)`), `currency` (`INR`), `payment_mode`, `status` (`PENDING_FRAUD_CHECK`), `saga_state` (`STARTED`), `remarks`, `failure_reason`, `version` |
| `idempotency_records` | Deduplication & cached replay store | `idempotency_key` (PK), `transaction_id`, `status` (`IN_PROGRESS` / `PROCESSED`), `http_status`, `response_body` (`TEXT`) |

---

## Kafka Topics & Consumer Config

`KafkaTopicConfig` declares the following `NewTopic` beans (created automatically on startup via `KafkaAdmin`):

| Topic | Partitions | Replication Factor |
|---|---:|---:|
| `txn-events` | 4 | `1` (configurable) |
| `txn-approved` | 4 | `1` (configurable) |
| `fraud-alerts` | 4 | `1` (configurable) |
| `txn-rejected` | 4 | `1` (configurable) |
| `account-events` | 1 | `1` (configurable) |
| `balance-updates` | 1 | `1` (configurable) |

`KafkaConsumerConfig` defaults:
- **Consumer Group**: `payment-service-group` (`auto.offset.reset=earliest`, `enable.auto.commit=false`, concurrency `2`).
- **Deserialization**: `ErrorHandlingDeserializer` wrapping `StringDeserializer` (key) and `JsonDeserializer` (value, trusted package `com.bankflow.*`, type headers enabled).
- **Dead-Letter Handling**: Retries failed records `3` times with `1000ms` fixed backoff before publishing to `<topic>.DLT`.

---

## API Reference

Base path: `/payments`

| Method | Endpoint | Success Status | Description |
|---|---|---|---|
| `POST` | `/payments` | `202 Accepted` | Initiate a payment (requires `Idempotency-Key` or `X-Idempotency-Key` header) |
| `GET` | `/payments/{id}` | `200 OK` | Fetch payment by transaction ID |
| `GET` | `/payments/idempotency/{key}` | `200 OK` | Fetch payment by idempotency key |
| `GET` | `/payments?accountId={accountId}` | `200 OK` | List payments where `accountId` is sender or receiver (newest first) |

### Validation & Error Mapping

Handled by `GlobalExceptionHandler` returning structured `ErrorResponse` JSON (`status`, `error`, `message`, `path`, `timestamp`, `validationErrors`):

| Condition | HTTP Status |
|---|---|
| Missing/blank `Idempotency-Key` (`> 128` chars), self-transfer, `amount <= 0`, exceeds `UPI`/`IMPS` limit, bean validation failure | `400 Bad Request` |
| Payment ID or idempotency key not found | `404 Not Found` |
| Duplicate or in-flight `IN_PROGRESS` idempotency key | `409 Conflict` |

---

## Request Examples

### Initiate a Payment
```powershell
$headers = @{ "Idempotency-Key" = "idem-pay-001" }
$body = '{
  "fromAccountId": "acc-101",
  "toAccountId": "acc-102",
  "amount": 1500.00,
  "paymentMode": "UPI",
  "remarks": "Invoice settlement"
}'

Invoke-RestMethod -Uri "http://localhost:8082/payments" -Method Post -Headers $headers -ContentType "application/json" -Body $body
```

Replaying the exact same request with `"Idempotency-Key": "idem-pay-001"` returns the cached `202 Accepted` `PaymentResponse` with the same `transactionId`.

---

## Running Locally

### Prerequisites
- JDK 17 & Maven 3.9+
- Infrastructure running (`docker compose -f infrastructure\docker-compose.yml up -d`, which creates `bankflow_payments` by default)

### Commands
```powershell
# Build shared DTO dependency (if not yet installed)
mvn -pl common-dto install

# Run automated tests (PaymentServiceApplicationTests - 4 integration tests with H2)
mvn -pl payment-service test

# Start the service
mvn -pl payment-service spring-boot:run
```

Health check: `http://localhost:8082/actuator/health`
