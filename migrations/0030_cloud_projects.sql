-- Cloud storage of shared projects (docs/Features/Collaboration-Protocol.md, Cloud storage).
-- One row per room whose project is kept in the cloud. The payer is the managing person
-- who switched it on (or took management over); the monthly charge goes to credit_ledger
-- with source 'cloud-storage' and source id '<room>:<YYYY-MM>', so a month is charged once.
CREATE TABLE IF NOT EXISTS cloud_projects (
  room_id TEXT PRIMARY KEY,
  payer_user_id TEXT NOT NULL REFERENCES users(id),
  -- 'edit': the edit in the cloud (stage 1); 'originals': with original media (stage 2); 'off'.
  tier TEXT NOT NULL,
  -- Highest measured size of the current UTC day, and of the day before it.
  measured_day TEXT,
  day_max_bytes INTEGER NOT NULL DEFAULT 0,
  previous_day_max_bytes INTEGER NOT NULL DEFAULT 0,
  -- Last month charged in advance (YYYY-MM).
  paid_through TEXT,
  -- When a charge first failed for lack of credits; null while paid.
  unpaid_since TEXT,
  -- The managing person the payer offered to hand the payment to; they accept after seeing the costs.
  offered_to_member TEXT,
  -- The operator was told that this room is due for deletion; nothing is deleted without it.
  operator_notified_at TEXT,
  enabled_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cloud_projects_payer ON cloud_projects(payer_user_id);
