-- ============================================================================
-- Migration 004 (UP) — Phase 4 Hybrid Cloud Sync, Account Linking & Deletion
-- ============================================================================

CREATE TABLE IF NOT EXISTS cloud_accounts (
  account_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  email VARCHAR(190) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  PRIMARY KEY (account_id),
  UNIQUE KEY uq_cloud_email (email),
  KEY idx_cloud_user (user_id),
  CONSTRAINT fk_cloud_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sync_events (
  event_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  event_type VARCHAR(40) NOT NULL,
  aggregate_id VARCHAR(64) NOT NULL,
  payload_version VARCHAR(24) NOT NULL DEFAULT 'v1',
  payload_json LONGTEXT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'PROCESSED',
  processed_at VARCHAR(40) NOT NULL,
  PRIMARY KEY (event_id),
  KEY idx_sync_user_agg (user_id, aggregate_id),
  CONSTRAINT fk_sync_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS deletion_requests (
  request_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'COMPLETED',
  requested_at VARCHAR(40) NOT NULL,
  completed_at VARCHAR(40) NULL,
  PRIMARY KEY (request_id),
  KEY idx_del_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO schema_migrations (version, description)
VALUES ('004_phase4_hybrid_sync', 'Phase 4: Cloud Accounts, Idempotent Sync Events & Deletion Requests')
ON DUPLICATE KEY UPDATE description = VALUES(description);
