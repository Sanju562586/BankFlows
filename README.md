# BankFlow

**Event-Driven Banking & Payment Processing Platform** built with **Java 17**, **Spring Boot 3.2.5**, **Spring Cloud 2023.0.1**, **Apache Kafka (KRaft)**, **PostgreSQL 15**, and **Redis 7**.

BankFlow models a production-style financial microservices architecture featuring an authenticated reactive API gateway, deadlock-safe double-entry account ledgering, idempotent Saga-orchestrated payments with compensating refunds, real-time rule-based fraud scoring, and multi-channel asynchronous notifications with exponential-backoff retries.

---

## System Architecture
![SystemArchitecture](SystemArchitecture.png)

---

## Repository Layout

| Directory | Port | Purpose | Maven Reactor | Docs |
|---|---:|---|:---:|---|
| `common-dto` | — | Shared DTOs, enums, and Kafka event records | Yes | — |
| `api-gateway` | `8080` | Reactive gateway, JWT auth, Redis rate limiting, circuit breakers | Yes | — |
| `account-service` | `8081` | Customer accounts, atomic transfers, double-entry audit ledger | Yes | [README](account-service/README.md) |
| `payment-service` | `8082` | Payment initiation, idempotency store, Saga orchestrator, Kafka topics | Yes | [README](payment-service/README.md) |
| `fraud-detection-service` | `8083` | Rule-based risk scoring (amount, mode, sliding-window velocity, IST hours) | Yes | [README](fraud-detection-service/README.md) |
| `notification-service` | `8084` | Multi-channel dispatcher (`SMS`, `EMAIL`, `PUSH`) with Spring Retry | Yes | — |
| `dashboard` | — | Placeholder for Node.js dashboard application | No | — |
| `infrastructure` | — | Docker Compose stack for PostgreSQL and Kafka (KRaft) | No | — |

---

## Tech Stack

| Category | Technologies |
|---|---|
| **Runtime & Build** | Java 17, Apache Maven 3.9+ (multi-module reactor) |
| **Frameworks** | Spring Boot 3.2.5, Spring Cloud Gateway, Spring Data JPA, Spring Kafka, Spring Retry |
| **Security & Resilience** | JJWT (HMAC-SHA256), Resilience4j Reactor CircuitBreaker, Redis Token-Bucket Rate Limiter |
| **Data & Messaging** | PostgreSQL 15 (`bankflow_accounts`, `bankflow_payments`), H2 (tests), Apache Kafka (KRaft), Redis 7 |
| **Observability** | Spring Boot Actuator (`/actuator/health`, `/actuator/info`), Micrometer Prometheus |
| **CI/CD** | GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) |

---

## Prerequisites

Verify your local toolchain before starting:

```powershell
java -version     # JDK 17 required
mvn -version      # Apache Maven 3.9+ required
docker --version  # Docker Desktop / Docker Engine required
```

> Ensure ports `5432` (PostgreSQL), `6379` (Redis), `9092` / `29092` (Kafka), and `8080`–`8084` (microservices) are free.

---

## Running the Platform

### Step 1 — Start Infrastructure (PostgreSQL, Kafka, Redis)

1. Start **PostgreSQL** (`5432`) and **Kafka KRaft** (`9092` / `29092`) using Docker Compose:
   ```powershell
   docker compose -f infrastructure\docker-compose.yml up -d
   ```

2. Create the `bankflow_accounts` database (Compose initializes `bankflow_payments` automatically):
   ```powershell
   docker exec -it bankflow-postgres psql -U bankflow -d bankflow_payments -c "CREATE DATABASE bankflow_accounts;"
   ```

3. Start **Redis** (`6379`) for API Gateway rate limiting:
   ```powershell
   docker run -d --name bankflow-redis -p 6379:6379 redis:7-alpine
   ```

4. Verify all containers are running and healthy:
   ```powershell
   docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
   ```

### Step 2 — Build & Run Tests

From the repository root:

```powershell
# Run the full unit & integration test suite across all modules
mvn test

# Build and install all Maven artifacts into your local .m2 repository
mvn clean install
```

Build or verify an individual service with its required reactor dependencies:
```powershell
mvn -pl payment-service -am clean verify
```

### Step 3 — Start the Microservices

Start each service in its own terminal window in the recommended order below (starting `payment-service` first ensures all 6 Kafka topics are created automatically before other services subscribe):

| Order | Service | Command | Port |
|---:|---|---|---:|
| 1 | **Payment Service** | `mvn spring-boot:run -pl payment-service` | `8082` |
| 2 | **Account Service** | `mvn spring-boot:run -pl account-service` | `8081` |
| 3 | **Fraud Detection Service** | `mvn spring-boot:run -pl fraud-detection-service` | `8083` |
| 4 | **Notification Service** | `mvn spring-boot:run -pl notification-service` | `8084` |
| 5 | **API Gateway** | `mvn spring-boot:run -pl api-gateway` | `8080` |

Alternatively, run packaged JARs after `mvn clean package -DskipTests`:
```powershell
java -jar payment-service\target\payment-service-1.0.0-SNAPSHOT.jar
```

### Step 4 — Verify Service Health

Check that every service reports `"status": "UP"`:

```powershell
@(8080, 8081, 8082, 8083, 8084) | ForEach-Object {
    $res = Invoke-RestMethod -Uri "http://localhost:$_/actuator/health"
    [PSCustomObject]@{ Port = $_; Status = $res.status }
} | Format-Table -AutoSize
```

---

## API Gateway Routing & Authentication

All external traffic enters through **`http://localhost:8080`**:

| Route | Downstream Target | Rate Limit (Replenish / Burst) | Circuit Breaker Fallback |
|---|---|---:|---|
| `POST /auth/token` | Gateway (`AuthController`) | Open | — |
| `POST /auth/validate` | Gateway (`AuthController`) | Open | — |
| `/accounts/**` | `account-service` (`8081`) | `20` / `40` req/s | `/fallback/accounts` |
| `/payments/**` | `payment-service` (`8082`) | `10` / `20` req/s | `/fallback/payments` |
| `/fraud/**` | `fraud-detection-service` (`8083`) | `30` / `60` req/s | `/fallback/fraud` |
| `/notifications/**` | `notification-service` (`8084`) | `20` / `40` req/s | `/fallback/notifications` |

- Requests to protected routes must include `Authorization: Bearer <jwt>`.
- Open paths bypassing JWT validation: `/auth/**`, `/actuator/**`, `/swagger-ui/**`, `/swagger-ui.html`, `/v3/api-docs/**`, `/fallback/**`.

---

## Kafka Event Contracts & Topics

`payment-service` (`KafkaTopicConfig`) provisions the 6 core topics on startup (`KAFKA_AUTO_CREATE_TOPICS_ENABLE` is `"false"` in Docker Compose):

| Topic | Partitions | Producer(s) | Consumer(s) | Event Contract |
|---|---:|---|---|---|
| `txn-events` | 4 | `payment-service` | `fraud-detection-service` | `TransactionInitiatedEvent` |
| `txn-approved` | 4 | `fraud-detection-service` | `payment-service`, `notification-service` | `TransactionApprovedEvent` |
| `fraud-alerts` | 4 | `fraud-detection-service` | `payment-service`, `notification-service` | `FraudAlertEvent` |
| `txn-rejected` | 4 | `payment-service` | `notification-service` | `TransactionRejectedEvent` |
| `account-events` | 1 | `account-service` | — | `AccountCreatedEvent` |
| `balance-updates` | 1 | `account-service` | — | `BalanceUpdatedEvent` |

> `payment-service` routes consumer failures (after 3 retries with 1s fixed backoff) to `<topic>.DLT`.

---

## Environment Variables Reference

All services work out of the box locally with sensible defaults. Override via environment variables when deploying or customizing:

| Service | Variable | Default |
|---|---|---|
| **API Gateway** | `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` | `localhost` / `6379` / *(empty)* |
| | `JWT_SECRET` / `JWT_EXPIRATION_MS` / `JWT_ISSUER` | dev secret / `86400000` / `bankflow-api-gateway` |
| | `ACCOUNT_SERVICE_URL` / `PAYMENT_SERVICE_URL` | `http://localhost:8081` / `http://localhost:8082` |
| | `FRAUD_SERVICE_URL` / `NOTIFICATION_SERVICE_URL` | `http://localhost:8083` / `http://localhost:8084` |
| **Account Service** | `SPRING_DATASOURCE_URL` | `jdbc:postgresql://localhost:5432/bankflow_accounts` |
| | `SPRING_DATASOURCE_USERNAME` / `SPRING_DATASOURCE_PASSWORD` | `bankflow` / `bankflow_secret` |
| | `SPRING_KAFKA_BOOTSTRAP_SERVERS` | `localhost:9092` |
| **Payment Service** | `SPRING_DATASOURCE_URL` | `jdbc:postgresql://localhost:5432/bankflow_payments` |
| | `SPRING_DATASOURCE_USERNAME` / `SPRING_DATASOURCE_PASSWORD` | `bankflow` / `bankflow_secret` |
| | `SPRING_KAFKA_BOOTSTRAP_SERVERS` / `ACCOUNT_SERVICE_URL` | `localhost:9092` / `http://localhost:8081` |
| **Fraud Service** | `SPRING_KAFKA_BOOTSTRAP_SERVERS` | `localhost:9092` |
| **Notification Service** | `KAFKA_BOOTSTRAP_SERVERS` | `localhost:9092` |
| | `SMS_MOCK` / `EMAIL_MOCK` / `PUSH_MOCK` | `true` / `true` / `true` |
| | `SMS_SIMULATE_FAILURE` / `EMAIL_SIMULATE_FAILURE` / `PUSH_SIMULATE_FAILURE` | `false` / `false` / `false` |
| | `NOTIFICATION_MAX_HISTORY` | `200` |

---

## Troubleshooting

- **`FATAL: database "bankflow_accounts" does not exist`**: Run `docker exec -it bankflow-postgres psql -U bankflow -d bankflow_payments -c "CREATE DATABASE bankflow_accounts;"`.
- **Kafka topic does not exist**: Auto-topic creation is disabled in `infrastructure\docker-compose.yml`; start `payment-service` once so `KafkaTopicConfig` creates all 6 topics.
- **Docker container name conflict (`/bankflow-postgres` or `/bankflow-kafka`)**: Remove leftover containers from another project with `docker rm -f bankflow-postgres bankflow-kafka` before running `docker compose -f infrastructure\docker-compose.yml up -d`.
- **Port `8080`–`8084` already in use**: Check the owning process with `Get-NetTCPConnection -LocalPort <PORT> -State Listen` or override with `mvn spring-boot:run -pl <service> "-Dspring-boot.run.arguments=--server.port=<NEW_PORT>"`.

---

## Module & Git Conventions

- Java source and tests follow standard `src/main/java` and `src/test/java` layouts, with compiler release pinned to **Java 17**.
- Dependency versions are managed centrally via the Spring Boot (`3.2.5`) and Spring Cloud (`2023.0.1`) BOMs in the root [`pom.xml`](pom.xml).
- `common-dto` is a plain JAR library; all service modules are executable Spring Boot applications.
- Never commit real credentials, API keys, JWT signing secrets, or database passwords—use environment variables for non-local deployments.
- **Branches**: `main`, `develop`, `feature/<component>-<short-description>`, `fix/<component>-<short-description>`, `docs/<short-description>`
- **Commits**: Conventional prefixes (`feat:`, `fix:`, `test:`, `docs:`, `build:`, `chore:`)
