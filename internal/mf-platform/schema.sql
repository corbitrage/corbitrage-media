-- PROPOSED ONLY. Not applied to any database.
-- D1/SQLite-compatible foundation. Apply only after privacy and legal review.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS amc_master (
  amc_id TEXT PRIMARY KEY,
  amc_name TEXT NOT NULL,
  official_domain TEXT,
  status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (status IN ('unverified','active','inactive','under_review')),
  source_url TEXT,
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS scheme_master (
  scheme_id TEXT PRIMARY KEY,
  amc_id TEXT NOT NULL REFERENCES amc_master(amc_id),
  amfi_scheme_code TEXT,
  scheme_name TEXT NOT NULL,
  category TEXT,
  subcategory TEXT,
  inception_date TEXT,
  scheme_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (scheme_status IN ('unverified','active','closed','wound_up','under_review')),
  data_as_of TEXT,
  source_url TEXT,
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(amc_id, amfi_scheme_code)
);

CREATE TABLE IF NOT EXISTS scheme_plan_option (
  plan_option_id TEXT PRIMARY KEY,
  scheme_id TEXT NOT NULL REFERENCES scheme_master(scheme_id),
  plan_type TEXT NOT NULL CHECK (plan_type IN ('regular','direct','unknown')),
  option_type TEXT NOT NULL CHECK (option_type IN ('growth','idcw','unknown')),
  distribution_enabled INTEGER NOT NULL DEFAULT 0 CHECK (distribution_enabled IN (0,1)),
  empanelment_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (empanelment_status IN ('unverified','active','inactive','suspended','not_empanelled')),
  verified_at TEXT,
  source_url TEXT,
  UNIQUE(scheme_id, plan_type, option_type)
);

CREATE TABLE IF NOT EXISTS scheme_snapshot (
  snapshot_id TEXT PRIMARY KEY,
  scheme_id TEXT NOT NULL REFERENCES scheme_master(scheme_id),
  nav_value TEXT,
  nav_date TEXT,
  aum_value TEXT,
  aum_as_of TEXT,
  ter_value TEXT,
  ter_as_of TEXT,
  riskometer TEXT,
  riskometer_as_of TEXT,
  exit_load_text TEXT,
  source_name TEXT NOT NULL,
  source_url TEXT NOT NULL,
  retrieved_at TEXT NOT NULL,
  verified_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (verified_status IN ('pending','verified','rejected','stale')),
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS scheme_document (
  document_id TEXT PRIMARY KEY,
  scheme_id TEXT NOT NULL REFERENCES scheme_master(scheme_id),
  document_type TEXT NOT NULL CHECK (document_type IN ('sid','sai','kim','factsheet','portfolio','addendum','other')),
  document_title TEXT,
  document_url TEXT NOT NULL,
  published_at TEXT,
  retrieved_at TEXT NOT NULL,
  source_permission_status TEXT NOT NULL DEFAULT 'review_required'
    CHECK (source_permission_status IN ('review_required','permitted','restricted','rejected')),
  checksum TEXT,
  verified_status TEXT NOT NULL DEFAULT 'pending'
);

CREATE TABLE IF NOT EXISTS data_source_log (
  source_log_id TEXT PRIMARY KEY,
  source_name TEXT NOT NULL,
  source_url TEXT NOT NULL,
  data_type TEXT NOT NULL,
  retrieved_at TEXT NOT NULL,
  response_status INTEGER,
  checksum TEXT,
  permission_status TEXT NOT NULL DEFAULT 'review_required',
  validation_status TEXT NOT NULL DEFAULT 'pending',
  notes TEXT
);

CREATE TABLE IF NOT EXISTS amc_empanelment (
  empanelment_id TEXT PRIMARY KEY,
  amc_id TEXT NOT NULL REFERENCES amc_master(amc_id),
  status TEXT NOT NULL CHECK (status IN ('pending','active','suspended','terminated')),
  effective_from TEXT,
  effective_to TEXT,
  evidence_reference TEXT NOT NULL,
  verified_by TEXT,
  verified_at TEXT
);

CREATE TABLE IF NOT EXISTS reviewer_registry (
  reviewer_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0,1)),
  authorisation_reference TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Client tables are deliberately separated from the public catalogue.
-- Production deployment requires authenticated access, encryption, retention
-- policy, consent design and legal review before any personal data is stored.
CREATE TABLE IF NOT EXISTS investor_profile (
  investor_id TEXT PRIMARY KEY,
  profile_status TEXT NOT NULL DEFAULT 'draft'
    CHECK (profile_status IN ('draft','active','restricted','closed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS investor_consent (
  consent_id TEXT PRIMARY KEY,
  investor_id TEXT NOT NULL REFERENCES investor_profile(investor_id),
  purpose_code TEXT NOT NULL,
  notice_version TEXT NOT NULL,
  consent_status TEXT NOT NULL CHECK (consent_status IN ('granted','withdrawn','denied')),
  recorded_at TEXT NOT NULL,
  evidence_reference TEXT
);

CREATE TABLE IF NOT EXISTS risk_assessment (
  assessment_id TEXT PRIMARY KEY,
  investor_id TEXT NOT NULL REFERENCES investor_profile(investor_id),
  questionnaire_version TEXT NOT NULL,
  risk_tolerance TEXT,
  risk_capacity TEXT,
  investment_horizon TEXT,
  liquidity_needs TEXT,
  completed_at TEXT NOT NULL,
  expires_at TEXT,
  reviewer_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (reviewer_status IN ('pending','accepted','rejected','expired'))
);

CREATE TABLE IF NOT EXISTS screening_run (
  screening_run_id TEXT PRIMARY KEY,
  investor_id TEXT NOT NULL REFERENCES investor_profile(investor_id),
  assessment_id TEXT NOT NULL REFERENCES risk_assessment(assessment_id),
  engine_version TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  inputs_json TEXT NOT NULL,
  run_status TEXT NOT NULL CHECK (run_status IN ('completed','failed','needs_information')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS screening_candidate (
  candidate_id TEXT PRIMARY KEY,
  screening_run_id TEXT NOT NULL REFERENCES screening_run(screening_run_id),
  scheme_id TEXT NOT NULL REFERENCES scheme_master(scheme_id),
  plan_option_id TEXT REFERENCES scheme_plan_option(plan_option_id),
  eligibility_status TEXT NOT NULL CHECK (eligibility_status IN ('eligible_for_review','excluded','data_hold')),
  suitability_summary TEXT,
  evidence_json TEXT NOT NULL,
  exclusion_reason TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recommendation (
  recommendation_id TEXT PRIMARY KEY,
  investor_id TEXT NOT NULL REFERENCES investor_profile(investor_id),
  screening_run_id TEXT NOT NULL REFERENCES screening_run(screening_run_id),
  status TEXT NOT NULL DEFAULT 'pending_review'
    CHECK (status IN ('pending_review','approved','rejected','withdrawn','expired')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  expires_at TEXT
);

CREATE TABLE IF NOT EXISTS recommendation_approval (
  approval_id TEXT PRIMARY KEY,
  recommendation_id TEXT NOT NULL REFERENCES recommendation(recommendation_id),
  reviewer_id TEXT NOT NULL REFERENCES reviewer_registry(reviewer_id),
  decision TEXT NOT NULL CHECK (decision IN ('approved','rejected','more_information')),
  rationale TEXT NOT NULL,
  disclosure_version TEXT NOT NULL,
  decided_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS investor_acknowledgement (
  acknowledgement_id TEXT PRIMARY KEY,
  recommendation_id TEXT NOT NULL REFERENCES recommendation(recommendation_id),
  investor_id TEXT NOT NULL REFERENCES investor_profile(investor_id),
  disclosure_version TEXT NOT NULL,
  acknowledgement_status TEXT NOT NULL CHECK (acknowledgement_status IN ('accepted','declined')),
  recorded_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transaction_reference (
  transaction_reference_id TEXT PRIMARY KEY,
  recommendation_id TEXT REFERENCES recommendation(recommendation_id),
  external_partner TEXT NOT NULL,
  external_reference TEXT,
  transaction_status TEXT NOT NULL DEFAULT 'handoff_pending',
  arn TEXT,
  euin TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_event (
  event_id TEXT PRIMARY KEY,
  actor_type TEXT NOT NULL,
  actor_reference TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_reference TEXT NOT NULL,
  event_time TEXT NOT NULL,
  correlation_id TEXT,
  event_payload_redacted TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scheme_amc ON scheme_master(amc_id);
CREATE INDEX IF NOT EXISTS idx_scheme_category ON scheme_master(category, subcategory);
CREATE INDEX IF NOT EXISTS idx_snapshot_scheme_date ON scheme_snapshot(scheme_id, nav_date);
CREATE INDEX IF NOT EXISTS idx_screening_investor_time ON screening_run(investor_id, created_at);
CREATE INDEX IF NOT EXISTS idx_recommendation_status ON recommendation(status, created_at);
CREATE INDEX IF NOT EXISTS idx_approval_recommendation ON recommendation_approval(recommendation_id, decided_at);
