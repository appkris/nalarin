# Phase 7 Changelog

## Backend
- `backend/src/index.ts`:
  - Hapus `existingUserId` dari `POST /api/v1/auth/register` dan tambahkan `POST /api/v1/account/link-device` (`requireAuth`).
  - Hapus fallback `'dev-admin-key'` pada `requireAdmin` dan tentukan `adminRole` di sisi server (`getServerAdminRole()`).
  - Validasi integer `level` (`0..10`), sanitasi `authUserId`, path traversal check, dan batas ukuran 2MB pada `POST /api/v1/projective/drawing`.
- `backend/src/domain/phase6-admin-service.ts`:
  - Ubah default `resolveAdminRole()` menjadi `'ANALYST'` (least privilege).
- `backend/src/db/mysql-phase1-repository.ts`:
  - Tambahkan `FOR UPDATE` pada idempotency check `curriculum_sessions`.
  - Urutkan `categories.sort()` sebelum `SELECT ... FOR UPDATE` pada `user_skill_stats`.
- `backend/migrations/002_phase2_learning_engine_down.sql`:
  - Tambahkan `DROP COLUMN IF EXISTS` untuk 5 kolom Phase 2.

## Android
- `android/app/src/main/java/com/appvkotest/data/LearningEngineRepository.kt`:
  - Isi `payloadJson` outbox event dan cek `SyncBatchResponse` per `eventId`.
  - Ganti `.first { ... }` dengan `.firstOrNull { ... }` + fallback.
- `android/app/src/main/java/com/appvkotest/data/local/LearningLocalDatabase.kt`:
  - Ubah `CONFLICT_IGNORE` menjadi `CONFLICT_REPLACE` pada `local_answers`.
- `android/app/src/main/java/com/appvkotest/ui/LearningEngineViewModel.kt`:
  - Ganti `.first { ... }` dengan `.firstOrNull { ... }` + fallback.
- `android/app/src/main/java/com/appvkotest/data/TokenStore.kt`:
  - Ubah `logout()` menjadi `suspend fun` dengan `withContext(Dispatchers.IO)`.
