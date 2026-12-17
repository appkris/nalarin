# Phase 7.3 — Android Sync Reliability Report

## 1. Outbox Payload & Per-Event Sync Handling
- **Temuan Awal:** `LearningEngineRepository.kt` menyimpan `payloadJson = "{}"` pada event `SESSION_SUBMITTED`, `ASSESSMENT_EVALUATED`, dan `REWARD_PENDING`, serta menandai seluruh event `SYNCED` tanpa memeriksa `SyncBatchResponse`.
- **File Diubah:** `android/app/src/main/java/com/appvkotest/data/LearningEngineRepository.kt`
- **Perubahan Implementasi:**
  - Mengisi `payloadJson` dengan JSON terstruktur (`sessionId`, `levelId`, `accuracyPct`, `expDelta`, `submittedAt`).
  - Memfilter `syncRes.data.results` agar hanya event dengan status `SYNCED` atau `DUPLICATE_IGNORED` yang ditandai `SYNCED` di SQLite.

## 2. Local Answer Conflict & Flow Safety
- **Temuan Awal:** `LearningLocalDatabase.kt` menggunakan `CONFLICT_IGNORE` pada `local_answers`, dan `LearningEngineRepository.kt` / `LearningEngineViewModel.kt` menggunakan `.first { ... }` yang berisiko `NoSuchElementException`.
- **File Diubah:** `LearningLocalDatabase.kt`, `LearningEngineRepository.kt`, `LearningEngineViewModel.kt`
- **Perubahan Implementasi:**
  - Mengubah `CONFLICT_IGNORE` menjadi `CONFLICT_REPLACE` pada `local_answers`.
  - Mengganti `.first { ... }` dengan `.firstOrNull { ... } ?: CurriculumCatalog.levels.first()`.

## 3. Logout Lifecycle
- **Temuan Awal:** `TokenStore.logout()` memanggil `runBlocking` pada caller thread.
- **File Diubah:** `android/app/src/main/java/com/appvkotest/data/TokenStore.kt`
- **Perubahan Implementasi:** Mengubah `logout()` menjadi `suspend fun` dengan `withContext(Dispatchers.IO)`.

## 4. Status Pengujian
- Sesuai aturan `AGENTS.md`, build dan unit test Android tidak dijalankan dari terminal dan akan diverifikasi di Android Studio pada tahap final validation.
