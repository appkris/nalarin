-- Migration 006 (DOWN) — Phase 6 Rollback
DROP TABLE IF EXISTS admin_audit_logs;
DROP TABLE IF EXISTS cms_questions;
DELETE FROM schema_migrations WHERE version = '006_phase6_admin_cms_rbac';
