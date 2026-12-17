# PHASE 2 TEST BASELINE — Pre-Implementation Verification

**Tanggal Audit Baseline:** 12 Desember 2026  
**Tujuan:** Mencatat kondisi nyata automated tests (Backend & Android) sebelum memulai perubahan kode Phase 2.

---

## 1. Hasil Baseline Backend Tests (`backend/`)

Perintah eksekusi:
```bash
npm run build && npm test
```

* **Total Test Cases:** `48`
* **Lulus (`pass`):** `48`
* **Gagal (`fail`):** `0`
* **Durasi:** `17.43s`
* **Rincian Cakupan yang Diverifikasi:**
  1. **32 Regression Tests Awal:** Seluruh endpoint legacy (`/api/v1/auth/*`, `/profile/*`, `/progress`, `/tests/*`, `/history`, `/admin/*`), generator 220 kombinasi soal lama, batas usia & stage, keamanan token & kepemilikan sesi, recovery code, serta ledger `exp_events` lulus 100%.
  2. **12 Unit Tests Adaptive Engine Phase 1 (`phase1-adaptive-engine.test.ts`):** Seluruh boundary sampel minimum (`< 10`), promosi (`>= 90%`), bertahan (`70–89%`), remedial (`< 70%`), batas `D1` & `D4`, step maks 1, cooldown/hysteresis, filter jawaban `INVALID`/`SKIPPED`/`TIMEOUT`, custom config version, duplikasi evaluasi, dan isolasi kategori + eksklusi `PROJECTIVE` lulus 100%.
  3. **3 Integration Tests Progression & DDL (`phase1-progression-and-migration.test.ts`):** Struktur 5 Tier & 55 Level, 7 kategori kognitif × D1–D4, larangan lompat level, pemisahan Level vs Adaptive vs XP, idempotensi migrasi, dan Admin config lulus 100%.
  4. **1 Live MySQL/MariaDB Test (`phase1-mysql-live.test.ts`):** Migrasi `UP`, idempotent seeding, transaksi ACID InnoDB, deduplikasi retry `exp_events`, dan rollback `DOWN` terhadap binary `10.4.32-MariaDB` lulus 100%.

---

## 2. Kondisi Baseline Android Tests (`android/`)

* **Aturan Workspace (`AGENTS.md` §0):**
  > *"Android Build & Compile: Jangan menjalankan `gradlew` / Gradle build dari terminal. Fokus hanya pada penulisan kode, logika, pengembangan fitur, dan perbaikan. Kompilasi & build Android dilakukan oleh user di Android Studio."*
* **Inventaris Test Android yang Tersedia Saat Audit:**
  * `src/test/java/com/appvkotest/` (10 file JVM/Robolectric tests):
    * `Phase1AdaptiveAndProgressionTest.kt` (Phase 1 domain mirror: 5 Tier, 55 Level, Adaptive D1–D4, Sequential Progression, eksklusi `PROJECTIVE`).
    * `ApiContractDtoTest.kt`, `D3FlowAndScreenshotTest.kt`, `D4ProjectiveAndTtsTest.kt`, `IndonesianNumberWordsTest.kt`, `OnboardingJvmFlowTest.kt`, `OnboardingViewModelTest.kt`, `ScreenshotRoborazziTest.kt`, `StageTokensTest.kt`, `TestPlayViewModelTest.kt`.
  * `src/androidTest/java/com/appvkotest/` (2 file instrumented tests):
    * `KeystoreTokenStoreTest.kt`, `OnboardingUiTest.kt`.
* **Status:** Seluruh kode dan test Android Phase 1 lolos pemeriksaan tipe & referensi statis; eksekusi runner Gradle dilakukan melalui **Android Studio** sesuai aturan proyek.
