# Database Schema — OMNIBRAIN AI

All entities use UUID string primary keys, UTC timezone-aware timestamps, foreign keys with appropriate `ON DELETE` rules, and explicit ownership scoping (`user_id`).

| Table | Purpose | Key Indexes / Constraints |
|---|---|---|
| `organizations` | Multi-tenant org metadata & plan tier | `slug` unique |
| `users` | Account identity, salted `scrypt` password hash, role, preferences | `email` unique |
| `auth_sessions` | Rotatable DB-backed refresh sessions with revoke flag | `refresh_token_hash` unique, `user_id` |
| `password_reset_tokens` | Single-use hashed reset tokens with expiry | `token_hash` unique |
| `provider_credentials` | Fernet-encrypted user API keys & health status | unique(`user_id`, `provider_id`) |
| `comparison_sessions` | Multi-model prompt sessions & parameters | `user_id`, `task_category`, `created_at` |
| `model_responses` | Per-model outputs, status, latency, tokens, reference cost | `session_id`, (`provider_id`, `model_id`) |
| `evaluation_results` | Heuristic / ground-truth / human evaluations with method & limitations | `session_id`, `response_id` |
| `consensus_reports` | Synthesized verdict, agreements, disagreements, claim ledger | `session_id` |
| `debate_sessions` | Multi-round debate metadata & unresolved disagreements | `user_id`, `created_at` |
| `debate_turns` | Individual Opening / Critique / Revision turns | `debate_id` |
| `benchmark_datasets` | Uploaded CSV/JSON benchmark metadata | `user_id`, `domain` |
| `benchmark_cases` | Individual ground-truth test cases | `dataset_id` |
| `benchmark_experiments` | Reproducible run config snapshot & rollup summary | `user_id`, `dataset_id` |
| `benchmark_results` | Per-case per-model scores, pass/fail, latency, tokens | `experiment_id`, `case_id` |
| `research_projects` | Research notebooks & synthesis origin metadata | `user_id` |
| `research_sources` | User-provided / retrieved source excerpts | `project_id` |
| `research_claims` | Extracted claims tagged by origin & support status | `project_id` |
| `api_keys` | Hashed developer API keys (`ob_live_...`) & scopes | `key_hash` unique, `key_prefix` |
| `api_request_logs` | API-key call history & latencies | `user_id`, `created_at` |
| `usage_records` | Granular token/latency/cost ledger by feature & provider | `user_id`, `provider_id`, `feature` |
| `usage_limits` | Per-user monthly token & cost alert thresholds | `user_id` unique |
| `audit_events` | Security & governance audit log | `user_id`, `action`, `created_at` |
