# Multi-Agent Onboarding Case Reviewer

A full-stack TypeScript application where multiple specialised AI agents collaborate under a central Supervisor/Orchestrator to review **synthetic (dummy)** banking customer onboarding cases, produce an explainable final recommendation (**Approve**, **Reject**, or **Refer for Manual Review**), and gate final status execution behind configurable autonomy policies with a full database-persisted audit trail.

> **Synthetic Data Notice:** All seeded cases, customer profiles, documents, watchlists, and identifiers are **100% synthetic/dummy data**. No real banking or PII data is stored or processed.

---

## 1. Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 19 + TypeScript + Vite + Lucide Icons |
| **Backend** | Node.js + TypeScript + Express + Zod |
| **Database** | Relational SQLite (`sql.js` WASM — zero native build issues, portable across OS/Node 20–24+, ANSI SQL schema easily migrated to PostgreSQL) |
| **AI & Orchestration** | Custom TypeScript Supervisor/Orchestrator supporting **OpenAI-compatible API**, **Google Gemini API**, and deterministic **Mocked AI fallback** |
| **Testing** | Vitest + Supertest (unit, fault-injection, autonomy policy, and REST API integration tests) |

---

## 2. Quick Setup & Run Instructions

### Prerequisites
- Node.js `>= 20.0.0` (verified on Node `v24.17.0`)
- npm `>= 10`

### Installation
```bash
npm install
```

### Environment Configuration
Copy `.env.example` to `.env` (optional — runs out of the box in Mock AI mode without API keys):
```bash
cp .env.example .env
```

Key environment variables:
- `LLM_MODE`: `auto` (default), `mock`, or `live`
- `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `OPENAI_MODEL`: enables OpenAI-compatible live LLM reasoning
- `GEMINI_API_KEY` / `GEMINI_MODEL`: enables Google Gemini live LLM reasoning (if `OPENAI_API_KEY` is blank)
- `DEFAULT_AUTONOMY_MODE`: `HUMAN_APPROVAL_REQUIRED` or `EXCEPTION_ONLY`
- `DATABASE_PATH`: defaults to `./data/onboarding.sqlite`
- `LLM_TIMEOUT_MS`: per-agent timeout guard (default `12000`)
- `AGENT_MAX_RETRIES`: retries before fail-closed fallback (default `2`)

### Seed Sample Cases (Optional — Auto-seeds on first server startup)
```bash
npm run seed
```
Pre-loaded synthetic scenarios:
1. `ONB-2026-1001` (**Aarav Mehta**) — Clean salaried applicant → **Approve** (auto-approves in `EXCEPTION_ONLY` mode)
2. `ONB-2026-1002` (**Vikramaditya Rao**) — Sanctions hit, expired/tampered ID, cash-intensive funds → **Reject**
3. `ONB-2026-1003` (**Priya Nair**) — Middle-name mismatch, freelance income variance, indirect PEP associate → **Refer for Manual Review**
4. `ONB-2026-1004` (**Daniel Okafor**) — Newly relocated expat with missing address proof & first payslip → **Refer for Manual Review**

### Run Development Servers (Backend + Frontend)
```bash
npm run dev
```
- Backend API: `http://localhost:4000`
- Frontend Dashboard: `http://localhost:5173`

*(Windows PowerShell note: if script execution policy blocks `npm`, use `npm.cmd run dev`.)*

### Run Automated Tests, Typecheck & Production Build
```bash
npm test
npm run typecheck
npm run build
```

---

## 3. System Architecture & Separation of Concerns

```text
React Dashboard (client/)
        │  REST JSON (strict shared/types.ts contracts)
        ▼
Express API Layer (server/src/routes/)
        │
        ▼
┌──────────────────────────────────────────────────────────┐
│  Supervisor Orchestrator (orchestrator/supervisor.ts)    │
│  • State machine & controlled typed hand-offs            │
│  • Timeouts, exponential backoff retries & Zod checks    │
│  • Fail-closed fallback on exhaustion                    │
│  • Step-by-step Execution Trace emission                 │
└───────────────┬──────────────────────────────────────────┘
                │
   ┌────────────┼────────────┐
   ▼            ▼            ▼
Identity     Employment   Risk & AML
Agent        & Financial  Compliance
(Read-only)  Agent        Agent (reads
             (Read-only)  upstream hand-offs)
                │
                ▼
     Policy Engine (pure & deterministic)
     • Weighted score, conflict check, autonomy gate
                │
                ▼
┌──────────────────────────────────────────────────────────┐
│ Deterministic Execution Layer (execution/actionExecutor) │
│ • ONLY layer allowed to mutate onboarding_cases.status   │
│ • Writes execution_actions + immutable audit_logs        │
└──────────────────────────────────────────────────────────┘
                │
                ▼
   Relational SQLite DB (server/src/db/schema.sql)
   onboarding_cases • review_runs • agent_executions
   execution_traces • execution_actions • audit_logs
```

### Specialised Agent Responsibilities
Each agent implements `SpecializedAgent<TInput, TOutput>` with a declared **goal**, **version**, **responsibility**, **strict Zod output schema**, **system/user prompt builders**, **execute()**, and **buildFallbackOutput()**:

1. **`IdentityVerificationAgent`** (`server/src/agents/identityVerificationAgent.ts`)
   - **Goal:** Validate government ID authenticity, expiry, biometric/liveness match, legal name/DOB consistency, and residential address proof freshness.
   - **Outputs:** `identityVerified`, `documentValid`, `nameMatchScore`, `addressConsistencyPassed`, structured `findings[]`, `missingEvidence[]`, and `handoffContext` (`verifiedFullName`, `documentExpired`, `hasIdentityConflict`, `hasAddressGap`, `issuingCountry`).
2. **`EmploymentFinancialAgent`** (`server/src/agents/employmentFinancialAgent.ts`)
   - **Goal:** Validate employer authenticity, income plausibility, expected deposit-to-income ratio, tax compliance, and source-of-funds legitimacy.
   - **Hand-off Consumed:** `identityHandoff` from `IdentityVerificationAgent`.
   - **Outputs:** `employmentVerified`, `incomeConsistencyPassed`, `incomeVariancePct`, `sourceOfFundsPlausible`, `findings[]`, `missingEvidence[]`, and financial `handoffContext`.
3. **`RiskComplianceAgent`** (`server/src/agents/riskComplianceAgent.ts`)
   - **Goal:** Evaluate sanctions/PEP/adverse media/jurisdictional exposure, AML red flags, and cross-agent recommendation conflicts.
   - **Hand-offs Consumed:** Structured summaries & contexts from both `IdentityVerificationAgent` and `EmploymentFinancialAgent`.
   - **Outputs:** `overallRiskLevel`, `sanctionsScreeningPassed`, `pepScreeningPassed`, `crossAgentConflicts[]`, `amlRedFlags[]`, `findings[]`, and compliance explanation.

---

## 4. Workflow, Orchestration, Retry & Autonomy Modes

1. **Sequential Hand-off Pipeline:** `IdentityVerificationAgent` → `EmploymentFinancialAgent` → `RiskComplianceAgent` → `PolicyEngine` → `ActionExecutor`.
2. **Contract Validation:** Every agent result (mock or live LLM) is parsed through strict **Zod schemas**. Invalid/incomplete outputs are rejected and treated as failures.
3. **Failure, Timeout & Retry Handling:**
   - Each agent runs inside a timeout wrapper (`LLM_TIMEOUT_MS`).
   - Transient failures/timeouts/malformed outputs trigger exponential backoff retries up to `AGENT_MAX_RETRIES`.
   - If retries are exhausted, the agent produces a **fail-closed `DEGRADED_FALLBACK` output** recommending `REFER_MANUAL_REVIEW` (or `REJECT` if sanctions hit exists). It never fails open or silently approves.
   - Every attempt, error, retry, fallback, and hand-off is recorded in `execution_traces` and viewable in the UI.
   - *Live Demo Feature:* Click **Fault Sim** in the UI to inject `RUNTIME_ERROR`, `TIMEOUT`, or `MALFORMED_OUTPUT` on any agent and watch retries/fallback in real time.
4. **Termination Conditions:**
   - `ALL_REQUIRED_AGENTS_COMPLETED`: all 3 agents passed schema validation.
   - `TERMINATED_WITH_DEGRADED_AGENT_FALLBACK`: one or more agents exhausted retries and fell back safely.
5. **Two Autonomy Modes:**
   - **`HUMAN_APPROVAL_REQUIRED`:** Always pauses at `AWAITING_HUMAN_APPROVAL` until a human reviewer clicks Approve / Manual Review / Reject (or Override with rationale).
   - **`EXCEPTION_ONLY`:** Clean, unanimous, low-risk cases (`APPROVE`, `LOW` risk, score `< 22`, avg confidence `>= 80%`, zero AML flags, zero agent fallbacks) execute `AUTO_APPROVE_CASE` deterministically. Any risk, conflict, missing evidence, or agent degradation halts auto-execution and transitions to `MANUAL_REVIEW_REQUIRED`.

---

## 5. Project Structure

```text
├── shared/types.ts                  # Single source of truth TS contracts
├── server/
│   ├── src/
│   │   ├── agents/                  # 3 specialised agents + base contract
│   │   ├── orchestrator/            # Supervisor + PolicyEngine
│   │   ├── execution/               # Deterministic ActionExecutor
│   │   ├── llm/                     # OpenAI-compatible + Gemini + Mock client
│   │   ├── db/                      # schema.sql, sql.js DB, repository, seed
│   │   ├── routes/                  # cases, reviews, audit, system APIs
│   │   ├── validation/              # Zod request & agent output schemas
│   │   └── __tests__/               # Vitest orchestrator & API tests
├── client/
│   └── src/
│       ├── components/              # Header, Sidebar, AgentCard, ExecutionTrace, Modals
│       ├── api/                     # Typed fetch client
│       └── App.tsx                  # Dashboard workspace
└── .env.example
```

---

## 6. Assumptions & Completed Functionality

- **Assumptions:** Single-tenant compliance review console with no external identity provider required for local evaluation; reviewer name is entered on override/confirmation dialogs for traceability. All currency figures are normalized to USD equivalents for synthetic risk ratios.
- **Completed:**
  - Create case via structured form (with Clean / Ambiguous / High-Risk quick presets)
  - Upload JSON case (drag-and-drop or paste) with strict Zod validation + sample JSON download
  - Select from 4 seeded synthetic banking scenarios
  - Dual autonomy mode switcher (`HUMAN_APPROVAL_REQUIRED` vs `EXCEPTION_ONLY`)
  - Real LLM provider support (OpenAI-compatible & Gemini) + zero-key Mock AI mode
  - Supervisor orchestrator with typed hand-offs, retries, timeouts, schema validation, and fail-closed fallback
  - Deterministic `ActionExecutor` strictly separated from AI recommendations
  - Interactive Execution Trace timeline with expandable input/output JSON snapshots
  - Human approve / reject / manual review / override modal with mandatory audit rationale
  - Full relational SQLite persistence (`onboarding_cases`, `review_runs`, `agent_executions`, `execution_traces`, `execution_actions`, `audit_logs`)
  - Automated unit & API integration tests via Vitest + Supertest

---

## 7. Known Limitations & Security Considerations

- **No Auth/RBAC Yet:** Intended as a local synthetic prototype; real deployment requires SSO/OIDC, role-based access (`ANALYST`, `SENIOR_COMPLIANCE`, `ADMIN`), and server-derived actor identity.
- **SQLite Concurrency:** `sql.js` persists a single file; excellent for local/demo portability, but production multi-instance deployments should swap `OnboardingRepository` to **PostgreSQL** (`pg` / Drizzle / Prisma) with row-level locking and connection pooling.
- **PII / Document Handling:** Current app stores synthetic metadata/extracted summaries instead of raw binary PDF/passport images. Live systems require encrypted object storage (S3/GCS with KMS), malware scanning, retention limits, and field-level PII redaction before sending data to external LLMs.
- **Prompt Injection & LLM Determinism:** Live LLM responses must stay strictly bounded by JSON schema validation, system prompt isolation, zero tool execution privileges, and deterministic policy overrides (e.g., sanctions hits always override LLM optimism).
- **Rate Limiting & Audit Immutability:** Add API rate limits, CSRF protection, request IDs, and append-only/WORM audit storage in production.

---

## 8. Productionisation Approach

1. **Data Layer:** Migrate `schema.sql` to PostgreSQL with versioned migrations, read replicas for reporting, and encrypted backups.
2. **Async Durable Workflows:** Move orchestration onto a durable queue/workflow engine (e.g., Temporal, BullMQ, or Step Functions) so long-running live LLM/KYC vendor calls survive worker restarts without blocking HTTP requests.
3. **Real Integrations:** Replace mock checks with licensed eKYC/OCR, biometric liveness, credit bureau, employer payroll, and sanctions screening vendors behind circuit breakers.
4. **Observability & Governance:** Emit OpenTelemetry traces, Prometheus metrics (latency, retry rate, fallback rate, override rate per agent), structured JSON logs, and prompt/model version pinning.
5. **Security & Compliance:** Add OIDC auth + RBAC, secrets manager (Vault/KMS), VPC egress controls, PII tokenization before LLM inference, and immutable SIEM export of `audit_logs`.
6. **Quality & Drift Monitoring:** Maintain a versioned golden evaluation dataset covering edge cases (PEP, transliteration, synthetic fraud) and gate every prompt/model update on regression benchmarks.

---

## 9. Progressive Autonomy Roadmap

Moving safely from human-led review to higher automation should happen in measured, reversible stages:

1. **Stage 0 — Shadow Mode:** Agents run silently alongside human analysts; compare recommendations against human outcomes to measure precision, recall, and false-approval rate.
2. **Stage 1 — Human-in-the-Loop (Current Default):** `HUMAN_APPROVAL_REQUIRED` — AI accelerates synthesis and evidence gathering; humans approve every final action.
3. **Stage 2 — Exception-Only for Narrow Low-Risk Cohorts (Implemented):** Enable `EXCEPTION_ONLY` only for low-value domestic retail segments with strict guardrails (unanimous `APPROVE`, risk `< 22`, confidence `>= 80%`, zero AML/PEP/conflict/fallback signals).
4. **Stage 3 — Calibrated Thresholds & Continuous Sampling:** Dynamically tune thresholds using historical override telemetry, randomly sample 5–10% of auto-approved cases for QA audit, and maintain instant kill-switch rollback to Stage 1 on drift or error-rate spikes.
5. **Stage 4 — Tiered Autonomous Handling:** Never auto-approve high-risk, PEP, sanctions, or cross-border cash-intensive cases; keep mandatory senior compliance sign-off (maker-checker) for regulatory-sensitive decisions permanently.
