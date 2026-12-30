-- Migration 004 (DOWN) — Phase 4 Rollback
DROP TABLE IF EXISTS deletion_requests;
DROP TABLE IF EXISTS sync_events;
DROP TABLE IF EXISTS cloud_accounts;
DELETE FROM schema_migrations WHERE version = '004_phase4_hybrid_sync';
