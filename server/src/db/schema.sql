-- =============================================================================
-- Relational Schema: Multi-Agent Onboarding Case Reviewer
-- Engine: SQLite (100% ANSI-friendly DDL, easily portable to PostgreSQL)
-- =============================================================================

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS onboarding_cases (
  id TEXT PRIMARY KEY,
  case_reference TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('SEED', 'MANUAL_FORM', 'JSON_UPLOAD')),
  status TEXT NOT NULL CHECK (
    status IN (
      'NEW',
      'IN_REVIEW',
      'AWAITING_HUMAN_APPROVAL',
      'APPROVED',
      'REJECTED',
      'MANUAL_REVIEW_REQUIRED',
      'AUTO_APPROVED'
    )
  ),
  is_synthetic_data INTEGER NOT NULL DEFAULT 1 CHECK (is_synthetic_data = 1),
  customer_profile_json TEXT NOT NULL,
  identity_details_json TEXT NOT NULL,
  address_details_json TEXT NOT NULL,
  employment_financial_json TEXT NOT NULL,
  supporting_documents_json TEXT NOT NULL,
  basic_risk_indicators_json TEXT NOT NULL,
  latest_recommendation TEXT CHECK (
    latest_recommendation IS NULL OR latest_recommendation IN ('APPROVE', 'REJECT', 'REFER_MANUAL_REVIEW')
  ),
  latest_risk_level TEXT CHECK (
    latest_risk_level IS NULL OR latest_risk_level IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')
  ),
  latest_review_id TEXT,
  autonomy_mode_used TEXT CHECK (
    autonomy_mode_used IS NULL OR autonomy_mode_used IN ('HUMAN_APPROVAL_REQUIRED', 'EXCEPTION_ONLY')
  ),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cases_status ON onboarding_cases(status);
CREATE INDEX IF NOT EXISTS idx_cases_updated_at ON onboarding_cases(updated_at DESC);

CREATE TABLE IF NOT EXISTS review_runs (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  autonomy_mode TEXT NOT NULL CHECK (autonomy_mode IN ('HUMAN_APPROVAL_REQUIRED', 'EXCEPTION_ONLY')),
  provider_mode_used TEXT NOT NULL CHECK (provider_mode_used IN ('mock', 'openai', 'gemini')),
  final_recommendation TEXT NOT NULL CHECK (
    final_recommendation IN ('APPROVE', 'REJECT', 'REFER_MANUAL_REVIEW')
  ),
  overall_risk_score REAL NOT NULL,
  overall_risk_level TEXT NOT NULL CHECK (overall_risk_level IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  confidence REAL NOT NULL,
  has_agent_failures INTEGER NOT NULL DEFAULT 0,
  has_conflicts INTEGER NOT NULL DEFAULT 0,
  exception_triggered INTEGER NOT NULL DEFAULT 0,
  exception_reasons_json TEXT NOT NULL,
  requires_human_approval INTEGER NOT NULL DEFAULT 1,
  auto_executed INTEGER NOT NULL DEFAULT 0,
  resulting_case_status TEXT NOT NULL,
  explanation TEXT NOT NULL,
  termination_reason TEXT NOT NULL,
  total_duration_ms INTEGER NOT NULL,
  started_at TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  FOREIGN KEY (case_id) REFERENCES onboarding_cases(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_reviews_case_id ON review_runs(case_id, completed_at DESC);

CREATE TABLE IF NOT EXISTS agent_executions (
  id TEXT PRIMARY KEY,
  review_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  agent_name TEXT NOT NULL CHECK (
    agent_name IN ('IdentityVerificationAgent', 'EmploymentFinancialAgent', 'RiskComplianceAgent')
  ),
  agent_version TEXT NOT NULL,
  goal TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('COMPLETED', 'DEGRADED_FALLBACK', 'FAILED')),
  recommendation TEXT NOT NULL CHECK (
    recommendation IN ('APPROVE', 'REJECT', 'REFER_MANUAL_REVIEW')
  ),
  risk_score REAL NOT NULL,
  confidence REAL NOT NULL,
  attempts INTEGER NOT NULL,
  retried INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL,
  provider_mode TEXT NOT NULL CHECK (provider_mode IN ('mock', 'openai', 'gemini')),
  fallback_used INTEGER NOT NULL DEFAULT 0,
  fallback_reason TEXT,
  input_payload_json TEXT NOT NULL,
  output_payload_json TEXT NOT NULL,
  started_at TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  FOREIGN KEY (review_id) REFERENCES review_runs(id) ON DELETE CASCADE,
  FOREIGN KEY (case_id) REFERENCES onboarding_cases(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_agent_exec_review ON agent_executions(review_id);

CREATE TABLE IF NOT EXISTS execution_traces (
  id TEXT PRIMARY KEY,
  review_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  sequence_no INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  agent_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('INFO', 'SUCCESS', 'WARNING', 'ERROR')),
  attempt INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  message TEXT NOT NULL,
  input_snapshot_json TEXT,
  output_snapshot_json TEXT,
  error_message TEXT,
  timestamp TEXT NOT NULL,
  FOREIGN KEY (review_id) REFERENCES review_runs(id) ON DELETE CASCADE,
  FOREIGN KEY (case_id) REFERENCES onboarding_cases(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_traces_review_seq ON execution_traces(review_id, sequence_no ASC);

CREATE TABLE IF NOT EXISTS execution_actions (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  review_id TEXT NOT NULL,
  action_type TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('SYSTEM_DETERMINISTIC', 'HUMAN_REVIEWER')),
  actor_id TEXT NOT NULL,
  previous_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  rationale TEXT NOT NULL,
  metadata_json TEXT NOT NULL,
  executed_at TEXT NOT NULL,
  FOREIGN KEY (case_id) REFERENCES onboarding_cases(id) ON DELETE CASCADE,
  FOREIGN KEY (review_id) REFERENCES review_runs(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_actions_case ON execution_actions(case_id, executed_at DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  case_id TEXT,
  review_id TEXT,
  event_type TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('USER', 'SYSTEM', 'AGENT', 'ORCHESTRATOR', 'EXECUTOR')),
  actor_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  details_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (case_id) REFERENCES onboarding_cases(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_case ON audit_logs(case_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
