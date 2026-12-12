# Fraud Detection Service

Real-time, rule-based transaction risk evaluation microservice for **BankFlow**. It consumes initiated payment events from Kafka and exposes a synchronous REST evaluation API, computes a weighted risk score using amount, payment-mode, sliding-window velocity, and late-night IST heuristics, and publishes approval or fraud-alert events downstream.

---

## Architecture & Event Flow

```text
[ Kafka: txn-events ]                             +----------------------------+
          |                                       |     Client / Postman       |
          | TransactionInitiatedEvent             +-------------+--------------+
          v                                                     |  POST /fraud/evaluate
+----------------------------------+                            v
|     FraudTransactionConsumer     |              +----------------------------+
|  (group: fraud-detection-group)  |              |  FraudController (:8083)   |
+-----------------+----------------+              +-------------+--------------+
                  |                                             |
                  +---------------------+-----------------------+
                                        |
                                        v
+------------------------------------------------------------------------------+
|                            FraudDetectionService                             |
|  * Sliding velocity window per fromAccountId (ConcurrentHashMap, 60s)        |
|  * In-memory audit ring buffers (max 100 recent evaluations & alerts)        |
+------------------+----------------------------------------+------------------+
                   |                                        ^
                   | request + recentTxnsCount              | FraudEvaluationResponse
                   v                                        |
+------------------------------------------------------------------------------+
|                         RuleBasedFraudScoringEngine                          |
|  Base (0.05) + Amount + Mode (UPI/IMPS) + Velocity + Late-Night IST (23-05)  |
+------------------------------------------------------------------------------+

Decision & Downstream Publishing (FraudDetectionService):
  * APPROVE / FLAG (score < 0.75)  --> [ Kafka: txn-approved ] (TransactionApprovedEvent)
  * REJECT         (score >= 0.75) --> [ Kafka: fraud-alerts ] (FraudAlertEvent)
```

- **Dual Ingress**: Evaluates transactions both asynchronously via Kafka (`txn-events`) and synchronously over HTTP (`POST /fraud/evaluate`).
- **In-Memory Sliding Velocity Window**: Tracks per-account transaction timestamps in a `ConcurrentHashMap<String, Deque<Instant>>` bounded by `velocity-window-seconds` (`60s` default).
- **In-Memory Audit Buffers**: Retains up to `100` recent evaluations and `100` recent fraud alerts for quick inspection via REST endpoints (no external database required).

---

## Tech Stack

| Layer | Technology |
|---|---|
| Language | Java 17 |
| Framework | Spring Boot 3.2.5 (Web, Actuator) |
| Messaging | Spring Kafka (`JsonSerializer` / `JsonDeserializer`) |
| Shared Contracts | `com.bankflow:common-dto` |

---

## Risk Scoring Rules & Thresholds

`RuleBasedFraudScoringEngine` starts from a base score of **`0.05`**, sums triggered rule weights, clamps the result to **`[0.01, 0.99]`** (rounded to 4 decimal places), and classifies both `RiskLevel` and `FraudDecision`.

### Scoring Rules

| Rule Code | Condition | Weight Added |
|---|---|---:|
| `VERY_HIGH_AMOUNT` | `amount >= 2 * high-amount-threshold` (default `100000.00`) | `+0.55` |
| `HIGH_AMOUNT` | `amount >= high-amount-threshold` (default `50000.00`, if not `VERY_HIGH_AMOUNT`) | `+0.35` |
| `HIGH_VALUE_UPI_TRANSFER` | `paymentMode == UPI` and `amount > 75000` | `+0.25` |
| `HIGH_VALUE_IMPS_TRANSFER` | `paymentMode == IMPS` and `amount > 200000` | `+0.20` |
| `HIGH_VELOCITY` | `recentTxnsCount >= max-txns-in-window` (default `3` in `60s`) | `+0.35` |
| `ELEVATED_VELOCITY` | `2 <= recentTxnsCount < max-txns-in-window` | `+0.15` |
| `LATE_NIGHT_HIGH_VALUE_TRANSFER` | `23:00–05:00` IST (`Asia/Kolkata`) and `amount > 25000` | `+0.20` |
| `MEDIUM_RISK_BAND_FLAGGED` | Added when `decision == FLAG` | `0.0` |
| `NORMAL_TRANSACTION_PATTERN` | Added when no risk rules fired | `0.0` |

### Risk Level & Decision Mapping

| Score Range (Default Thresholds) | `RiskLevel` | `FraudDecision` | Kafka Topic Published |
|---|---|---|---|
| `< 0.45` | `LOW` | `APPROVE` | `txn-approved` |
| `0.45 – 0.5999` | `MEDIUM` | `FLAG` | `txn-approved` |
| `0.60 – 0.7499` | `HIGH` | `FLAG` | `txn-approved` |
| `0.75 – 0.7999` | `HIGH` | `REJECT` | `fraud-alerts` |
| `>= 0.80` | `CRITICAL` | `REJECT` | `fraud-alerts` |

---

## Configuration

Configured in [`src/main/resources/application.yml`](src/main/resources/application.yml):

| Property | Default | Environment Variable / Notes |
|---|---|---|
| `server.port` | `8083` | `SERVER_PORT` |
| `spring.kafka.bootstrap-servers` | `localhost:9092` | `SPRING_KAFKA_BOOTSTRAP_SERVERS` |
| `spring.kafka.consumer.group-id` | `fraud-detection-group` | Consumes `txn-events` (`TransactionInitiatedEvent`) |
| `spring.kafka.producer.acks` | `all` | `retries: 3`, `enable.idempotence: true`, `JsonSerializer` |
| `bankflow.fraud.block-threshold` | `0.75` | Minimum score for `REJECT` |
| `bankflow.fraud.flag-threshold` | `0.45` | Minimum score for `FLAG` |
| `bankflow.fraud.high-amount-threshold` | `50000.00` | Base threshold for `HIGH_AMOUNT` (`2x` for `VERY_HIGH_AMOUNT`) |
| `bankflow.fraud.velocity-window-seconds` | `60` | Sliding window duration in seconds |
| `bankflow.fraud.max-txns-in-window` | `3` | Prior txn count threshold for `HIGH_VELOCITY` |

---

## Kafka Topics

| Direction | Topic | Event Contract | Notes |
|---|---|---|---|
| **Consumes** | `txn-events` | `TransactionInitiatedEvent` | Evaluates incoming transactions via `FraudTransactionConsumer` |
| **Produces** | `txn-approved` | `TransactionApprovedEvent` | Published on `APPROVE` and `FLAG` (`evaluationSource = "RULE_ENGINE"`) |
| **Produces** | `fraud-alerts` | `FraudAlertEvent` | Published on `REJECT` with triggered rule codes and rationale |

---

## API Reference

Base path: `/fraud`

| Method | Endpoint | Success Status | Description |
|---|---|---|---|
| `POST` | `/fraud/evaluate` | `200 OK` | Score a transaction synchronously and publish the resulting Kafka event |
| `GET` | `/fraud/evaluations` | `200 OK` | Return up to 100 most recent evaluations (newest first) |
| `GET` | `/fraud/alerts` | `200 OK` | Return up to 100 most recent `REJECT` fraud alerts (newest first) |

---

## Request Examples

### 1. Low-Risk Evaluation (`APPROVE`)
```powershell
Invoke-RestMethod -Uri "http://localhost:8083/fraud/evaluate" -Method Post -ContentType "application/json" -Body '{
  "transactionId": "txn-fraud-test-001",
  "fromAccountId": "acc-101",
  "toAccountId": "acc-102",
  "amount": 2500.00,
  "paymentMode": "UPI",
  "clientIp": "192.168.1.10",
  "deviceFingerprint": "dev-fp-101",
  "userAgent": "PostmanRuntime/7.0"
}'
```

### 2. High-Amount + Velocity Evaluation (`REJECT`)
Sending 4 rapid requests for the same `fromAccountId` with `amount: 50000.00` (`HIGH_AMOUNT` `+0.35`) triggers `ELEVATED_VELOCITY` (`0.55` → `FLAG`) on request #3 and `HIGH_VELOCITY` (`0.75` → `REJECT`) on request #4, emitting a `FraudAlertEvent` to `fraud-alerts`:

```powershell
1..4 | ForEach-Object {
    $body = @{
        transactionId = "txn-vel-$_"
        fromAccountId = "acc-velocity-1"
        toAccountId   = "acc-102"
        amount        = 50000.00
        paymentMode   = "UPI"
    } | ConvertTo-Json

    Invoke-RestMethod -Uri "http://localhost:8083/fraud/evaluate" -Method Post -ContentType "application/json" -Body $body |
        Select-Object transactionId, recentTxnsInWindow, riskScore, riskLevel, decision
}
```

---

## Running Locally

### Prerequisites
- JDK 17 & Maven 3.9+
- `bankflow-kafka` running with `txn-events`, `txn-approved`, and `fraud-alerts` topics created (either by starting `payment-service` once or creating them manually in Kafka)

### Commands
```powershell
# Build shared DTO dependency (if not yet installed)
mvn -pl common-dto install

# Compile & start the service
mvn -pl fraud-detection-service spring-boot:run
```

Health check: `http://localhost:8083/actuator/health`
