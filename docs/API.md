# API Reference — OMNIBRAIN AI (`/api/v1`)

Interactive OpenAPI / Swagger UI is served automatically at `http://localhost:8000/docs`.

## Authentication
- `POST /api/v1/auth/register` — Create user + organization + session
- `POST /api/v1/auth/login` — Authenticate and receive JWT + refresh token
- `POST /api/v1/auth/refresh` — Rotate refresh token and issue new access token
- `POST /api/v1/auth/logout` — Revoke current session
- `GET /api/v1/auth/me` — Get current user profile
- `POST /api/v1/auth/forgot-password` — Issue single-use reset token
- `POST /api/v1/auth/reset-password` — Complete reset and revoke prior sessions

## Providers & Models
- `GET /api/v1/providers/catalog` — Public verified provider & model catalog
- `GET /api/v1/providers` — Authenticated catalog with credential status & observed metrics
- `PUT /api/v1/providers/{provider_id}/credential` — Encrypt & save provider API key
- `DELETE /api/v1/providers/{provider_id}/credential` — Delete stored user key
- `POST /api/v1/providers/{provider_id}/test` — Live authenticated health check

## Playground, Comparison & Consensus
- `GET /api/v1/sessions` — List saved comparison sessions
- `POST /api/v1/sessions/execute` — Execute prompt concurrently across selected models
- `GET /api/v1/sessions/{session_id}` — Session detail + responses + evaluations + insights
- `DELETE /api/v1/sessions/{session_id}` — Delete session
- `POST /api/v1/sessions/{session_id}/retry` — Retry one failed/unconfigured model response
- `POST /api/v1/sessions/{session_id}/evaluate/human` — Record human reviewer rating
- `POST /api/v1/sessions/{session_id}/consensus` — Regenerate consensus report (structural or LLM-assisted)

## AI Debate Room
- `GET /api/v1/debates` / `POST /api/v1/debates` / `GET /api/v1/debates/{id}` / `DELETE /api/v1/debates/{id}`

## Benchmark Laboratory
- `GET /api/v1/benchmarks/datasets` / `POST /api/v1/benchmarks/datasets` / `GET /api/v1/benchmarks/datasets/{id}` / `DELETE /api/v1/benchmarks/datasets/{id}`
- `GET /api/v1/benchmarks/experiments` / `POST /api/v1/benchmarks/experiments/run` / `GET /api/v1/benchmarks/experiments/{id}`

## Router & Research
- `POST /api/v1/router/recommend` — Explainable model recommendations
- `GET /api/v1/research` / `POST /api/v1/research` / `GET /api/v1/research/{id}` / `DELETE /api/v1/research/{id}`
- `POST /api/v1/research/{id}/sources` — Attach source & re-verify claims
- `POST /api/v1/research/{id}/claims` — Add & verify claim against sources
- `POST /api/v1/research/{id}/run` — Execute models against attached sources
- `GET /api/v1/research/{id}/export` — Export Markdown audit report

## Developer, Usage & Settings
- `GET /api/v1/dashboard/overview`
- `GET /api/v1/developer/keys` / `POST /api/v1/developer/keys` / `DELETE /api/v1/developer/keys/{id}` / `GET /api/v1/developer/logs`
- `GET /api/v1/usage/summary` / `PUT /api/v1/usage/limits`
- `PUT /api/v1/settings/profile` / `GET /api/v1/settings/sessions` / `DELETE /api/v1/settings/sessions/{id}`
- `GET /api/v1/settings/audit` / `GET /api/v1/settings/export` / `POST /api/v1/settings/delete-account`
