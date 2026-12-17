# PHASE 7 — FINAL QA & RELEASE READINESS CHECKLIST

**Tanggal:** 13 Desember 2026  
**Status Proyek:** **Siap Testing Menyeluruh (Backend 57/57 Pass; Android Siap Build & Test di Android Studio)**

---

## 1. Panduan Testing Backend & Admin Console
1. Masuk ke folder `backend/` dan jalankan test suite:
   ```bash
   npm run build
   npm test
   ```
   **Target:** `57 pass, 0 fail` (mencakup Phase 1–6, Live MySQL/MariaDB Migration `001` & `002`, Hybrid Sync, Achievements, & Admin CMS RBAC).
2. Jalankan server lokal:
   ```bash
   npm run dev
   ```
3. Buka Admin Console di browser: `http://localhost:3000/admin.html` (kunci lokal default: `dev-admin-key`).

---

## 2. Panduan Testing Android di Android Studio
1. Buka folder `android/` di **Android Studio** dan lakukan **Gradle Sync**.
2. Jalankan seluruh Unit & Robolectric Tests:
   * `Phase1AdaptiveAndProgressionTest` (5 Tier, 55 Level, Adaptive D1–D4, Sequential Progression)
   * `Phase2LearningEngineTest` (SQLite ACID, Resume Session, Offline Mode, Outbox, AssessmentCalculator)
   * `Phase3PersonalizationTest` (Analytics Dashboard, Learning History, Remedial Flow)
   * Seluruh test existing (`ApiContractDtoTest`, `OnboardingViewModelTest`, `TestPlayViewModelTest`, `StageTokensTest`).
3. Jalankan aplikasi di Emulator/Device (`BuildConfig.BASE_URL` debug mengarah ke `http://10.0.2.2:3000/`).

---

## 3. Checklist Kepatuhan & Rilis (UU PDP & Google Play)
* [x] **Minimisasi Data:** Tidak ada SDK iklan atau tracker pihak ketiga di `android/app/build.gradle.kts`.
* [x] **Keamanan Token & Sandi:** Token Android dienkripsi Tink AES256-GCM (`KeystoreTokenStore`); password cloud di-hash `scryptSync` + salt; recovery code di-hash SHA-256.
* [x] **Hak Hapus Akun:** Tersedia via `POST /api/v1/account/deletion-request` dan Admin Console (`DELETE /api/v1/admin/users/:userId`).
* [x] **Non-Diagnostik:** Tidak ada klaim IQ atau diagnosis psikologis pada UI maupun API.
* [ ] **Pra-Rilis Produksi:** Siapkan halaman web *Privacy Policy* publik, isi deklarasi *Data Safety* & *Target Audience* di Google Play Console, serta set `ADMIN_KEY` & `NODE_ENV=production` di server hosting.
