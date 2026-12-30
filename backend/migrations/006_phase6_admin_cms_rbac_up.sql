-- Migration 006 (UP) — Phase 6 Admin CMS, Question Versioning & Audit Logs
CREATE TABLE IF NOT EXISTS cms_questions (
  question_id VARCHAR(64) NOT NULL,
  category VARCHAR(32) NOT NULL,
  difficulty VARCHAR(8) NOT NULL,
  prompt_text TEXT NOT NULL,
  options_json TEXT NOT NULL,
  correct_answer VARCHAR(255) NOT NULL,
  explanation TEXT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'draft',
  content_version INT NOT NULL DEFAULT 1,
  created_by VARCHAR(64) NOT NULL DEFAULT 'SUPER_ADMIN',
  updated_at VARCHAR(40) NOT NULL,
  PRIMARY KEY (question_id),
  KEY idx_cms_q_cat_diff_status (category, difficulty, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id BIGINT NOT NULL AUTO_INCREMENT,
  actor_role VARCHAR(32) NOT NULL,
  actor_id VARCHAR(64) NOT NULL,
  action VARCHAR(64) NOT NULL,
  target_type VARCHAR(32) NOT NULL,
  target_id VARCHAR(64) NOT NULL,
  details_json TEXT NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_audit_action_time (action, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO schema_migrations (version, description)
VALUES ('006_phase6_admin_cms_rbac', 'Phase 6: CMS Question Bank, Versioning, RBAC & Admin Audit Logs')
ON DUPLICATE KEY UPDATE description = VALUES(description);
