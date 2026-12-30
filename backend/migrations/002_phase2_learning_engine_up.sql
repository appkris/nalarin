-- ============================================================================
-- Migration 002 (UP) — Phase 2 Core Cognitive Learning Engine
-- Menambahkan kolom lifecycle session, versi konfigurasi, answer_id, dan
-- question_version secara backward-compatible pada MySQL / MariaDB 10.4+.
-- ============================================================================

CREATE TABLE IF NOT EXISTS learning_session_events (
  event_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  session_id VARCHAR(64) NOT NULL,
  event_type VARCHAR(40) NOT NULL,
  payload_version VARCHAR(24) NOT NULL DEFAULT 'v1',
  payload_json LONGTEXT NOT NULL,
  processing_status VARCHAR(24) NOT NULL DEFAULT 'PROCESSED',
  created_at VARCHAR(40) NOT NULL,
  PRIMARY KEY (event_id),
  KEY idx_lse_user_session (user_id, session_id, created_at),
  CONSTRAINT fk_lse_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_lse_session FOREIGN KEY (session_id) REFERENCES curriculum_sessions (session_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
