# OMNIBRAIN AI

**Enterprise Multi-Model AI Intelligence, Evaluation, Benchmarking and Consensus Platform**

> *"One Question. Multiple AI Minds. One Evidence-Based Answer."*

---

## Overview

OMNIBRAIN AI is a multi-page enterprise SaaS application built for engineering teams, AI researchers, and organizations that want to interrogate multiple LLM providers concurrently, compare outputs transparently, surface disagreements rather than hiding them, benchmark models against ground-truth datasets, and route workloads based on real workspace measurements.

### Core Integrity Guarantees

- **Zero fabricated responses**: If an API key is missing for a provider, the adapter returns an explicit `unconfigured` status—never simulated AI text.
- **Epistemic transparency**: Majority agreement among models does **not** guarantee correctness. The Consensus Engine preserves disagreements and flags uncited claims.
- **Honest evaluation**: Heuristic evaluation leaves *Factual Correctness* intentionally unscored when external evidence or ground truth is absent.
- **Encrypted credentials**: User provider API keys are Fernet-encrypted at rest and never returned in API responses.
- **No hidden billing**: Cost figures are reference list estimates only. No payment processor is connected or charged.

---

## Architecture

```mermaid
flowchart LR
  UI["React + TypeScript + Vite<br/>14 Product Pages"] -->|JWT / ob_live_ API Key| API["FastAPI Backend<br/>Modular v1 Routers"]
  API --> DB["PostgreSQL / SQLite<br/>SQLAlchemy 2.0 + Alembic"]
  API --> EXEC["Concurrent Async Executor<br/>Timeouts, Retries & Usage Tracking"]
  EXEC --> P1["OpenAI Adapter"]
  EXEC --> P2["Anthropic Adapter"]
  EXEC --> P3["Gemini Adapter"]
  EXEC --> P4["DeepSeek / Mistral / Cohere / Groq / OpenRouter"]
  API --> ENG["Evaluation, Consensus, Debate,<br/>Benchmark, Router & Research Engines"]
```

---

## Implemented Pages (14)

1. **Product Landing Page** (`/`) — Editorial SaaS overview, live catalog integration, clearly labeled illustrative comparison preview, capabilities, security, API snippet, pricing architecture.
2. **Authentication** (`/login`, `/register`, `/forgot-password`, `/reset-password`) — Registration, sign-in, password reset token flow, rotatable DB-backed sessions.
3. **AI Command Center** (`/dashboard`) — Live DB telemetry, provider health strip, Recharts usage velocity, recent sessions & benchmarks.
4. **Multi-Model Playground** (`/playground`) — Concurrent dispatch across 8 provider adapters, independent failure handling, retries, latency/token/cost badges.
5. **Response Comparison Studio** (`/compare/:sessionId`) — Side-by-side matrix, heuristic criteria rubric with explicit methodology/limitations, unique terms & coverage analysis, human ratings.
6. **Consensus Intelligence Studio** (`/consensus/:sessionId`) — Claim extraction, agreement vs contradiction split rail, claim ledger, optional LLM-assisted synthesis.
7. **AI Debate Room** (`/debate`) — Multi-round Opening → Critique → Revision structured conversation timeline.
8. **Benchmark Laboratory** (`/benchmarks`) — CSV/JSON dataset upload & validation, deterministic ground-truth checks (`exact`, `contains`, `numeric`, `json_schema`), reproducible runs & charts.
9. **Model Intelligence Center** (`/models`) — Filterable catalog with verified metadata, live configuration state, observed latency, and benchmark averages.
10. **Intelligent Model Router** (`/router`) — Constraint-based recommendation engine with transparent explanations grounded in real benchmark runs.
11. **AI Research Workspace** (`/research`) — Strict separation between Retrieved/User-Provided Sources and Model-Generated content, claim verification matrix, Markdown export.
12. **Developer API Studio** (`/api-studio`) — Scoped API keys (`ob_live_...`, hashed with SHA-256), integration snippets, request logs, rate-limit info.
13. **Usage & Billing** (`/usage`) — Token & reference-cost breakdowns, configurable budget limits, CSV export.
14. **Settings & Security** (`/settings`) — Profile, Encrypted Provider API Vault with health tests, active sessions revocation, audit event log, JSON data export, account deletion.

---

## Quick Start (Local Development)

### 1. Environment Setup

```bash
cp .env.example .env
```

Generate secrets for production (recommended):
```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

### 2. Backend (FastAPI + SQLAlchemy)

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Interactive OpenAPI documentation: `http://localhost:8000/docs`

### 3. Frontend (React + Vite + TypeScript)

```bash
cd frontend
npm install
npm run dev
```

Open: `http://localhost:5173`

### 4. Docker Compose (Full Stack with PostgreSQL & Redis)

```bash
cp .env.example .env
docker compose up --build
```

---

## Running Tests

### Backend (`pytest`)

```bash
cd backend
pytest -v
```

### Frontend Typecheck & Production Build

```bash
cd frontend
npm run typecheck
npm run build
```

---

## Documentation Index

- [System Architecture](docs/ARCHITECTURE.md)
- [Database Schema](docs/DATABASE.md)
- [API Reference](docs/API.md)

---

## Known Limitations

- **SMTP email delivery**: Password reset issues a database-backed reset token; in non-production environments the token is returned in the response payload as `dev_reset_token` because no SMTP server is pre-configured.
- **External web retrieval**: The Research Workspace verifies claims against user-attached/retrieved source excerpts rather than performing autonomous web crawling.
- **Heuristic evaluation**: Non-benchmark Playground evaluations rely on deterministic structural/lexical checks; factual verification requires ground-truth datasets or external sources.
- **Reference pricing**: List pricing stored in `providers/registry.py` should be verified against each provider's live pricing page; OpenRouter rates are marked dynamic.
- **Payment processing**: Usage & Billing provides budget limits and reference-cost tracking only—no payment gateway is connected.
- **Local dev rate limiting**: Uses a thread-safe in-memory sliding window by default; configure `REDIS_URL` for multi-worker distributed rate limiting in production.
