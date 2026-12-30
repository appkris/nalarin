-- ============================================================================
-- Migration 001 (UP) — Baseline + Phase 1 Cognitive Domain, 5 Tiers / 55 Levels & Adaptive Engine
-- Target DB: MySQL 5.7+ / MySQL 8.0+ / MariaDB 10.4+ (InnoDB, utf8mb4)
-- Idempotent & Backward-Compatible: menggunakan CREATE TABLE IF NOT EXISTS,
-- tidak menghapus tabel atau kolom existing (termasuk PROJECTIVE dan exp_events).
-- ============================================================================

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(64) NOT NULL,
  description VARCHAR(255) NOT NULL,
  applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- A. Baseline Existing Tables (Preserved for 100% Compatibility)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) NOT NULL,
  name VARCHAR(100) NULL,
  avatar_id VARCHAR(64) NULL,
  birth_year INT NULL,
  stage VARCHAR(16) NULL DEFAULT 'SD',
  grade INT NULL,
  stage_changed_at VARCHAR(40) NULL,
  onboarding_step VARCHAR(32) NOT NULL DEFAULT 'AGE',
  onboarding_completed_at VARCHAR(40) NULL,
  consent_status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
  consent_method VARCHAR(32) NULL,
  recovery_code_hash VARCHAR(128) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_users_stage (stage),
  KEY idx_users_recovery (recovery_code_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS auth_tokens (
  token_hash VARCHAR(128) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at VARCHAR(40) NOT NULL,
  PRIMARY KEY (token_hash),
  KEY idx_auth_tokens_user (user_id),
  CONSTRAINT fk_auth_tokens_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Existing EXP Ledger (Preserved immutable structure & idempotency UNIQUE(session_id, source))
CREATE TABLE IF NOT EXISTS exp_events (
  id BIGINT NOT NULL AUTO_INCREMENT,
  user_id VARCHAR(64) NOT NULL,
  source VARCHAR(32) NOT NULL,
  amount INT NOT NULL,
  session_id VARCHAR(64) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_exp_session_source (session_id, source),
  KEY idx_exp_events_user (user_id, created_at),
  CONSTRAINT fk_exp_events_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Existing Legacy Stage Progress & Sessions (Preserved including PROJECTIVE data)
CREATE TABLE IF NOT EXISTS user_stage_state (
  user_id VARCHAR(64) NOT NULL,
  stage VARCHAR(16) NOT NULL,
  start_level INT NOT NULL DEFAULT 0,
  placement_score INT NULL,
  grade_at_entry INT NULL,
  entered_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, stage),
  CONSTRAINT fk_user_stage_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS stage_history (
  id BIGINT NOT NULL AUTO_INCREMENT,
  user_id VARCHAR(64) NOT NULL,
  from_stage VARCHAR(16) NULL,
  to_stage VARCHAR(16) NOT NULL,
  changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_stage_history_user (user_id),
  CONSTRAINT fk_stage_history_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_level_progress (
  user_id VARCHAR(64) NOT NULL,
  stage VARCHAR(16) NOT NULL DEFAULT 'SD',
  category VARCHAR(32) NOT NULL,
  level INT NOT NULL,
  best_score DOUBLE NOT NULL DEFAULT 0,
  stars INT NOT NULL DEFAULT 0,
  passed TINYINT(1) NOT NULL DEFAULT 0,
  attempts INT NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, stage, category, level),
  CONSTRAINT fk_ulp_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS test_sessions (
  session_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  stage VARCHAR(16) NOT NULL DEFAULT 'SD',
  purpose VARCHAR(24) NOT NULL DEFAULT 'LEVEL',
  category VARCHAR(32) NOT NULL,
  level INT NOT NULL,
  question_count INT NOT NULL,
  seed VARCHAR(128) NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  submitted_at VARCHAR(40) NULL,
  result_json LONGTEXT NULL,
  PRIMARY KEY (session_id),
  KEY idx_test_sessions_user (user_id, submitted_at),
  CONSTRAINT fk_test_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS session_answers (
  id BIGINT NOT NULL AUTO_INCREMENT,
  session_id VARCHAR(64) NOT NULL,
  question_id VARCHAR(96) NOT NULL,
  prompt_text TEXT NOT NULL,
  user_answer TEXT NOT NULL,
  correct_answer TEXT NULL,
  is_correct TINYINT(1) NOT NULL,
  response_time_ms INT NULL,
  explanation TEXT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_session_question (session_id, question_id),
  CONSTRAINT fk_session_answers_session FOREIGN KEY (session_id) REFERENCES test_sessions (session_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- B. Phase 1 New Domain Tables (5 Tiers, 55 Levels, 7 Categories & Adaptive D1-D4)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS cognitive_categories (
  code VARCHAR(32) NOT NULL,
  name VARCHAR(100) NOT NULL,
  description VARCHAR(255) NOT NULL,
  is_main_path TINYINT(1) NOT NULL DEFAULT 1,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  display_order INT NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (code),
  KEY idx_cog_cat_main (is_main_path, is_active, display_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS difficulty_levels (
  code VARCHAR(8) NOT NULL,
  rank_order INT NOT NULL,
  label VARCHAR(32) NOT NULL,
  description VARCHAR(255) NOT NULL,
  PRIMARY KEY (code),
  UNIQUE KEY uq_difficulty_rank (rank_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tiers (
  tier_id INT NOT NULL,
  code VARCHAR(32) NOT NULL,
  name VARCHAR(64) NOT NULL,
  start_level INT NOT NULL,
  end_level INT NOT NULL,
  default_difficulty VARCHAR(8) NOT NULL,
  description VARCHAR(255) NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tier_id),
  UNIQUE KEY uq_tiers_code (code),
  CONSTRAINT fk_tiers_difficulty FOREIGN KEY (default_difficulty) REFERENCES difficulty_levels (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS levels (
  level_id INT NOT NULL,
  tier_id INT NOT NULL,
  title VARCHAR(128) NOT NULL,
  question_count INT NOT NULL,
  category_weights_json TEXT NOT NULL,
  min_pass_accuracy_pct INT NOT NULL DEFAULT 70,
  min_valid_answers INT NOT NULL DEFAULT 8,
  min_difficulty VARCHAR(8) NOT NULL DEFAULT 'D1',
  max_difficulty VARCHAR(8) NOT NULL DEFAULT 'D4',
  is_boss_level TINYINT(1) NOT NULL DEFAULT 0,
  time_limit_seconds INT NULL,
  config_version VARCHAR(32) NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (level_id),
  KEY idx_levels_tier (tier_id),
  CONSTRAINT fk_levels_tier FOREIGN KEY (tier_id) REFERENCES tiers (tier_id),
  CONSTRAINT fk_levels_min_diff FOREIGN KEY (min_difficulty) REFERENCES difficulty_levels (code),
  CONSTRAINT fk_levels_max_diff FOREIGN KEY (max_difficulty) REFERENCES difficulty_levels (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS adaptive_configurations (
  config_version VARCHAR(32) NOT NULL,
  min_valid_answers INT NOT NULL DEFAULT 10,
  window_size INT NOT NULL DEFAULT 10,
  promote_threshold_pct DOUBLE NOT NULL DEFAULT 90,
  remedial_threshold_pct DOUBLE NOT NULL DEFAULT 70,
  max_step_per_eval INT NOT NULL DEFAULT 1,
  cooldown_answers INT NOT NULL DEFAULT 5,
  enable_remedial TINYINT(1) NOT NULL DEFAULT 1,
  is_active TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (config_version),
  KEY idx_adaptive_cfg_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_main_progress (
  user_id VARCHAR(64) NOT NULL,
  current_level INT NOT NULL DEFAULT 1,
  highest_unlocked_level INT NOT NULL DEFAULT 1,
  current_tier_id INT NOT NULL DEFAULT 1,
  completed_levels_count INT NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  KEY idx_ump_tier_level (current_tier_id, highest_unlocked_level),
  CONSTRAINT fk_ump_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_ump_level FOREIGN KEY (highest_unlocked_level) REFERENCES levels (level_id),
  CONSTRAINT fk_ump_tier FOREIGN KEY (current_tier_id) REFERENCES tiers (tier_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS level_completion_records (
  id BIGINT NOT NULL AUTO_INCREMENT,
  user_id VARCHAR(64) NOT NULL,
  level_id INT NOT NULL,
  tier_id INT NOT NULL,
  session_id VARCHAR(64) NOT NULL,
  valid_answers INT NOT NULL,
  correct_answers INT NOT NULL,
  accuracy_pct DOUBLE NOT NULL,
  passed TINYINT(1) NOT NULL,
  stars INT NOT NULL DEFAULT 0,
  config_version VARCHAR(32) NOT NULL,
  completed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_lcr_session (session_id),
  KEY idx_lcr_user_level (user_id, level_id, passed),
  CONSTRAINT fk_lcr_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_lcr_level FOREIGN KEY (level_id) REFERENCES levels (level_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_skill_stats (
  user_id VARCHAR(64) NOT NULL,
  category VARCHAR(32) NOT NULL,
  current_difficulty VARCHAR(8) NOT NULL DEFAULT 'D1',
  total_valid_answers INT NOT NULL DEFAULT 0,
  total_correct_answers INT NOT NULL DEFAULT 0,
  answers_since_last_change INT NOT NULL DEFAULT 0,
  last_evaluated_sample_count INT NULL,
  last_evaluated_at VARCHAR(40) NULL,
  last_config_version VARCHAR(32) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, category),
  KEY idx_uss_category_diff (category, current_difficulty),
  CONSTRAINT fk_uss_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_uss_category FOREIGN KEY (category) REFERENCES cognitive_categories (code),
  CONSTRAINT fk_uss_diff FOREIGN KEY (current_difficulty) REFERENCES difficulty_levels (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS adaptive_evaluation_logs (
  id BIGINT NOT NULL AUTO_INCREMENT,
  user_id VARCHAR(64) NOT NULL,
  level_id INT NULL,
  session_id VARCHAR(64) NULL,
  category VARCHAR(32) NOT NULL,
  previous_difficulty VARCHAR(8) NOT NULL,
  new_difficulty VARCHAR(8) NOT NULL,
  total_valid_answers INT NOT NULL,
  correct_answers INT NOT NULL,
  accuracy_pct DOUBLE NOT NULL,
  config_version VARCHAR(32) NOT NULL,
  decision_code VARCHAR(40) NOT NULL,
  remedial_recommended TINYINT(1) NOT NULL DEFAULT 0,
  reason VARCHAR(255) NOT NULL,
  evaluated_at VARCHAR(40) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ael_session_cat (session_id, category),
  KEY idx_ael_user_cat (user_id, category, evaluated_at),
  CONSTRAINT fk_ael_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_ael_category FOREIGN KEY (category) REFERENCES cognitive_categories (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS curriculum_sessions (
  session_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  mode VARCHAR(24) NOT NULL DEFAULT 'MAIN_LEVEL',
  level_id INT NULL,
  practice_category VARCHAR(32) NULL,
  seed VARCHAR(128) NOT NULL,
  difficulty_snapshot_json TEXT NOT NULL,
  level_config_snapshot_json TEXT NULL,
  question_count INT NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  submitted_at VARCHAR(40) NULL,
  result_json LONGTEXT NULL,
  PRIMARY KEY (session_id),
  KEY idx_cur_sessions_user (user_id, submitted_at),
  CONSTRAINT fk_cur_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS curriculum_answers (
  id BIGINT NOT NULL AUTO_INCREMENT,
  session_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  question_id VARCHAR(96) NOT NULL,
  category VARCHAR(32) NOT NULL,
  difficulty VARCHAR(8) NOT NULL,
  prompt_text TEXT NOT NULL,
  user_answer VARCHAR(255) NOT NULL,
  correct_answer VARCHAR(255) NOT NULL,
  validity VARCHAR(16) NOT NULL DEFAULT 'VALID',
  is_correct TINYINT(1) NOT NULL DEFAULT 0,
  response_time_ms INT NULL,
  explanation TEXT NULL,
  answered_at VARCHAR(40) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_cur_ans_session_q (session_id, question_id),
  KEY idx_cur_ans_user_cat_valid (user_id, category, validity, id),
  CONSTRAINT fk_cur_ans_session FOREIGN KEY (session_id) REFERENCES curriculum_sessions (session_id) ON DELETE CASCADE,
  CONSTRAINT fk_cur_ans_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
