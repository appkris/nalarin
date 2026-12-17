# Preventive Fix Roadmap

Urutan perbaikan yang direkomendasikan sebelum memasuki tahap pengujian akhir (End-to-End & Android Studio Testing).

---

## Wave 1 — Security & Data Integrity Blockers (CRITICAL & HIGH)
*Harus diselesaikan sebelum pengujian eksternal/staging.*

1. **[AUD-001] Fix Account Takeover di `/api/v1/auth/register`**
   - File: `backend/src/index.ts`, `backend/src/domain/phase4-sync-service.ts`
   - Risiko: Rendah | Dependensi: Tidak ada.
2. **[AUD-002 & AUD-003] Fix Admin RBAC (`X-Admin-Role`) & Hapus Fallback `dev-admin-key`**
   - File: `backend/src/index.ts`, `backend/src/domain/phase6-admin-service.ts`
   - Risiko: Rendah | Dependensi: Tidak ada.
3. **[AUD-004 & AUD-005] Fix MySQL `FOR UPDATE` Idempotency & Urutan Lock Kategori**
   - File: `backend/src/db/mysql-phase1-repository.ts`
   - Risiko: Rendah | Dependensi: Tidak ada.
4. **[AUD-009] Validasi Integer `level` pada Upload Projective**
   - File: `backend/src/index.ts`
   - Risiko: Rendah | Dependensi: Tidak ada.

## Wave 2 — Android Sync, Crash Prevention & UI Flow (HIGH & MEDIUM)
*Harus diselesaikan sebelum pengujian aplikasi Android di Android Studio.*

5. **[AUD-006] Lengkapi Payload Outbox & Per-Event Status Handling di `syncOutboxBatch`**
   - File: `android/app/src/main/java/com/appvkotest/data/LearningEngineRepository.kt`
   - Risiko: Sedang | Dependensi: Kontrak `SyncBatchResponse` backend.
6. **[AUD-007] Sesuaikan `CONFLICT_REPLACE` / Update Semantics pada `local_answers`**
   - File: `android/app/src/main/java/com/appvkotest/data/local/LearningLocalDatabase.kt`
   - Risiko: Rendah.
7. **[AUD-008] Ganti `.first { ... }` dengan `.firstOrNull { ... }` + Fallback**
   - File: `LearningEngineRepository.kt`, `LearningEngineViewModel.kt`
   - Risiko: Rendah.
8. **[AUD-011 & AUD-013] Perbaiki `logout()` `runBlocking` & Timeout Callback di `TestPlayViewModel`**
   - File: `TokenStore.kt`, `TestPlayViewModel.kt`
   - Risiko: Rendah.

## Wave 3 — Engine Polish, Performance & Maintainability (MEDIUM & LOW)
*Dapat dikerjakan paralel atau setelah Wave 1–2.*

9. **[AUD-012] Deduplikasi Soal dalam Satu Sesi**
   - File: `backend/src/domain/cognitive-generator.ts`, `backend/src/domain/phase1-service.ts`
10. **[AUD-010 & AUD-015] Pagination Admin, Async `fs.promises`, & Sanitasi Error 500**
    - File: `backend/src/index.ts`, `backend/src/domain/phase6-admin-service.ts`
11. **[AUD-014 & AUD-016] Lengkapi `002_phase2_learning_engine_down.sql` & Batasi Query Histori**
    - File: `backend/migrations/002_phase2_learning_engine_down.sql`, `backend/src/db/mysql-phase1-repository.ts`
12. **[AUD-017] Modularisasi `backend/src/index.ts` menjadi Route Modules** (Opsional sebelum rilis).
