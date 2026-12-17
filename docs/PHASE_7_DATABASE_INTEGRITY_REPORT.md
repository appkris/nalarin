# Phase 7.2 — Database Integrity Report

## 1. Session Submission Race Condition & Deadlock Prevention
- **Temuan Awal:** `submitCurriculumSessionMySql` di `backend/src/db/mysql-phase1-repository.ts` mengecek `submitted_at IS NOT NULL` tanpa `FOR UPDATE`, dan mengunci `user_skill_stats` sesuai urutan kemunculan kategori pada jawaban.
- **Root Cause:** Tidak adanya row-level lock saat pengecekan idempotency dan tidak terurutnya kunci baris lintas kategori.
- **File Diubah:** `backend/src/db/mysql-phase1-repository.ts`
- **Perubahan Implementasi:**
  - Menambahkan `FOR UPDATE` pada query pengecekan `curriculum_sessions` di awal transaksi.
  - Mengurutkan `categories.sort()` sebelum melakukan `SELECT ... FOR UPDATE` pada `user_skill_stats` untuk mencegah *lock-order inversion deadlock*.
- **Risiko Sebelum vs Sesudah:** HIGH (Double increment `answers_since_last_change` & potensi deadlock) -> Mitigated.

## 2. Migration Rollback Consistency
- **Temuan Awal:** `backend/migrations/002_phase2_learning_engine_down.sql` hanya menghapus tabel `learning_session_events` tanpa menghapus 5 kolom yang ditambahkan oleh `runMySqlPhase2MigrationUp`.
- **File Diubah:** `backend/migrations/002_phase2_learning_engine_down.sql`
- **Perubahan Implementasi:** Menambahkan `ALTER TABLE ... DROP COLUMN IF EXISTS` untuk `curriculum_sessions` (`status`, `config_version`, `updated_at`) dan `curriculum_answers` (`answer_id`, `question_version`).
- **Catatan:** Tidak ada migrasi yang dijalankan pada database aktif.
