-- ============================================================================
-- Migration 001 (DOWN / ROLLBACK) — Phase 1 Domain & Adaptive Tables Only
-- Aman terhadap data baseline: TIDAK menghapus tabel existing (`users`,
-- `auth_tokens`, `exp_events`, `test_sessions`, `session_answers`,
-- `user_level_progress`, `user_stage_state`, `stage_history`, maupun PROJECTIVE).
-- ============================================================================

DROP TABLE IF EXISTS curriculum_answers;
DROP TABLE IF EXISTS curriculum_sessions;
DROP TABLE IF EXISTS adaptive_evaluation_logs;
DROP TABLE IF EXISTS user_skill_stats;
DROP TABLE IF EXISTS level_completion_records;
DROP TABLE IF EXISTS user_main_progress;
DROP TABLE IF EXISTS adaptive_configurations;
DROP TABLE IF EXISTS levels;
DROP TABLE IF EXISTS tiers;
DROP TABLE IF EXISTS difficulty_levels;
DROP TABLE IF EXISTS cognitive_categories;

DELETE FROM schema_migrations WHERE version = '001_phase1_domain_and_adaptive';
