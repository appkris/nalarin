-- ============================================================================
-- Migration 002 (DOWN / ROLLBACK) — Phase 2 Core Cognitive Learning Engine
-- ============================================================================

DROP TABLE IF EXISTS learning_session_events;
ALTER TABLE curriculum_sessions
  DROP COLUMN IF EXISTS status,
  DROP COLUMN IF EXISTS config_version,
  DROP COLUMN IF EXISTS updated_at;
ALTER TABLE curriculum_answers
  DROP COLUMN IF EXISTS answer_id,
  DROP COLUMN IF EXISTS question_version;
DELETE FROM schema_migrations WHERE version = '002_phase2_learning_engine';
