# System Architecture — OMNIBRAIN AI

## Architectural Layers

1. **Presentation Layer (`frontend/`)**
   - React 18, TypeScript, Vite, Tailwind CSS design tokens, Framer Motion transitions, Recharts analytics.
   - Distinct page architectures tailored per workflow (not a repeated dashboard template).
   - Automatic JWT access-token refresh with database-backed session revocation.

2. **API & Security Layer (`backend/app/api/v1/`, `backend/app/core/`)**
   - Modular FastAPI routers: `auth`, `providers`, `sessions`, `debates`, `benchmarks`, `research`, `workspace`.
   - Security middleware sets `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, latency timing, and rate-limit headers.
   - Dual authentication: JWT Bearer tokens (for browser sessions) and SHA-256-hashed `ob_live_...` API keys (for programmatic access).

3. **Provider Integration Layer (`backend/app/providers/`)**
   - `registry.py`: Single source of truth for verified provider specs, auth styles, model IDs, context windows, and reference pricing metadata.
   - `adapters.py`: Independent async REST adapters for OpenAI, Anthropic, Google Gemini, DeepSeek, Mistral, Cohere, Groq, and OpenRouter using `httpx.AsyncClient`.
   - `executor.py`: Concurrency-bounded (`asyncio.Semaphore`) fan-out executor resolving user-encrypted keys first, falling back to environment keys, and returning explicit `unconfigured` status when neither exists.

4. **Intelligence Engines (`backend/app/services/`)**
   - `evaluation.py`: Deterministic ground-truth evaluators (`exact`, `contains`, `numeric`, `json_schema`) + transparent structural/lexical heuristics (with `factual_correctness: None` by design).
   - `consensus.py`: Claim extraction, Jaccard clustering, polarity & numeric contradiction detection, uncited-claim flagging, synthesis generation preserving disagreements.
   - `benchmark.py`: Strict CSV & JSON dataset validator and parser.
   - `router_engine.py`: Explainable model selection scoring configured availability + real workspace benchmark history + verified catalog metadata.
   - `research.py`: Claim-to-source verification keeping `retrieved_source` and `model_generated` provenance separated.
   - `audit.py`: Security & governance audit event logger.

5. **Persistence Layer (`backend/app/models/`, `backend/app/db/`)**
   - SQLAlchemy 2.0 ORM supporting PostgreSQL (`psycopg`) in production/Docker and SQLite for zero-config local development.
   - Alembic migration environment configured at `backend/alembic/`.
