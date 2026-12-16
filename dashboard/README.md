# BankFlow Frontend Dashboard

Next.js 15 (App Router, TypeScript) & Tailwind CSS web application providing a **Customer Banking Portal**, **Email OTP Onboarding**, and an **Admin Control Plane** for the BankFlow microservices platform.

## Features

- **Role-Based Access**:
  - **Customer Portal** (`ROLE_CUSTOMER`): Account balance overview, idempotent money transfers (`UPI`, `IMPS`, `NEFT`), personal transaction history, live Saga step tracker, and customer notifications.
  - **Admin Control Plane** (`ROLE_ADMIN`): System overview KPIs, live Microservice Topology (`:8080–:8084`, Kafka, PostgreSQL, Redis), Transaction Monitor, Saga Orchestration Stepper, Fraud Detection Radar (`XGBoost` + `Groq Llama-3.1-70B`), Kafka Event Terminal, and Notification Feed.
- **Email OTP Verification**:
  - New customers register with full name, username, email, phone number, and password, verify via a 6-digit time-bound OTP, and receive an automatic **₹1,00,000** opening balance.
  - Supports **Resend HTTPS API**, **SendGrid HTTPS API**, **SMTP (Nodemailer)**, and a local development fallback.
- **Live Backend & Demo Simulator Modes**:
  - Connects to the BankFlow API Gateway (`http://localhost:8080`) via Next.js server-side proxy routes (`/api/gateway/[...path]` and `/api/health`).
  - Includes a built-in **Demo Simulator** mode when backend services are offline.

## Quick Start (Local Development)

1. Install dependencies:
   ```bash
   cd dashboard
   npm install
   ```
2. Configure environment variables (optional for local demo; copy `.env.example` to `.env.local` for PostgreSQL & real email delivery):
   ```bash
   cp .env.example .env.local
   ```
3. Start the development server on port `3000`:
   ```bash
   npm run dev
   ```

## Production & Docker Deployment

Build and run the standalone production container:

```bash
docker build -t bankflow-dashboard ./dashboard
docker run -p 3000:3000 --env-file ./dashboard/.env.local bankflow-dashboard
```

### Key Environment Variables

| Variable | Purpose |
| --- | --- |
| `BANKFLOW_GATEWAY_URL` | API Gateway base URL (default: `http://localhost:8080`) |
| `DATABASE_URL` | PostgreSQL connection string for persistent users & OTPs (falls back to `.data/users.json` locally) |
| `ADMIN_INITIAL_PASSWORD` | Initial password for seeded Admin account |
| `RESEND_API_KEY` / `SENDGRID_API_KEY` | HTTPS email API key for cloud/container deployments |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Standard SMTP credentials for Nodemailer |
| `ALLOW_DEMO_OTP` | Set `true` only if running a public demo without an email provider |
