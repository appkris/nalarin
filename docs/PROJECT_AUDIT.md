# PROJECT AUDIT — AppVkoTest / Nalarin

**Tanggal Audit:** 11 Desember 2026  
**Acuan Baseline:** [PRD_Platform_Latihan_Kognitif_Android.md](file:///d:/PROJECT%20WEB/appvkotest/docs/PRD_Platform_Latihan_Kognitif_Android.md) (v1.0)  
**Status Kode:** Tidak ada kode produksi yang diubah selama tahap audit ini (*read-only audit*).

---

## 1. Gambaran Umum Repository

Repository `appvkotest` merupakan monorepo berisi aplikasi Android native (**Kotlin + Jetpack Compose**), backend REST API (**Node.js + TypeScript + Express + SQLite WAL**), web simulator + admin console statis (`backend/public/`), serta dokumentasi spesifikasi awal (`docs/01` s.d. `06`).

```text
appvkotest/
├── AGENTS.md                         # Aturan kerja project (Android build via Studio, Backend via npm test)
├── android/                          # Aplikasi Android Native (:app single-module)
│   ├── gradle/libs.versions.toml     # Version catalog dependency
│   └── app/src/
│       ├── main/java/com/appvkotest/ # Source code utama (data, domain, ui)
│       ├── test/                     # 9 file JVM/Robolectric/Roborazzi unit & screenshot tests
│       └── androidTest/              # 2 file instrumented tests (Keystore & Onboarding UI)
├── backend/                          # Backend API & Web Static Hosting
│   ├── src/                          # Express server, SQLite store, procedural generator, EXP engine
│   ├── src/tests/                    # 8 file integration & unit tests (32 test cases lulus)
│   ├── public/                       # index.html (web simulator), admin.html, dev.html
│   └── data/                         # File SQLite lokal (appvkotest.db)
└── docs/                             # Blueprint lama (01..06) + PRD baru
```

---

## 2. Audit Aplikasi Android (`android/`)

### 2.1 Build Configuration & Dependencies
Berdasarkan [libs.versions.toml](file:///d:/PROJECT%20WEB/appvkotest/android/gradle/libs.versions.toml) dan [app/build.gradle.kts](file:///d:/PROJECT%20WEB/appvkotest/android/app/build.gradle.kts):
* **Namespace / Application ID:** `com.appvkotest`
* **SDK & Bahasa:** `minSdk = 26`, `targetSdk = 35`, `compileSdk = 36`, Java/JVM Target `17`, **Kotlin `2.0.21`**, **AGP `8.7.2`**.
* **UI & Navigasi:** Jetpack Compose BOM `2024.10.01` (Material 3), `activity-compose 1.9.3`, `navigation-compose 2.8.4`, `core-splashscreen 1.0.1`, `lifecycle-viewmodel-compose 2.8.7`.
* **Jaringan & Serialisasi:** `retrofit 2.11.0`, `okhttp 4.12.0`, `kotlinx-serialization-json 1.7.3`.
* **Penyimpanan Lokal & Keamanan:**
  * `datastore-preferences 1.1.1` — dipakai di [ProfileCache.kt](file:///d:/PROJECT%20WEB/appvkotest/android/app/src/main/java/com/appvkotest/data/ProfileCache.kt) hanya untuk menyimpan JSON profil terakhir dan tahun dismiss banner Juli.
  * `tink-android 1.15.0` — dipakai di [TokenStore.kt](file:///d:/PROJECT%20WEB/appvkotest/android/app/src/main/java/com/appvkotest/data/TokenStore.kt) (`KeystoreTokenStore`) untuk mengenkripsi Bearer token menggunakan AES256-GCM yang di-back oleh Android Keystore.
* **Testing:** `junit 4.13.2`, `kotlinx-coroutines-test 1.9.0`, `okhttp-mockwebserver`, `robolectric 4.13`, `roborazzi 1.32.2` (visual regression), `espresso-core 3.6.1`, Compose UI Test JUnit4.
* **SDK Pihak Ketiga (Analytics/Ads/Social/AI):** **Tidak ada** (bersih dari SDK pelacak pihak ketiga — sangat selaras dengan aturan privasi PRD §0.1.7 & §16).
* **Dependency yang BELUM ADA dibanding rekomendasi PRD §9.1:**
  * ❌ **Room** (`androidx.room`) — belum terpasang sama sekali.
  * ❌ **WorkManager** (`androidx.work`) — belum terpasang.
  * ❌ **Hilt** (`dagger.hilt`) — belum terpasang (saat ini menggunakan manual dependency injection yang bersih di [MainActivity.kt](file:///d:/PROJECT%20WEB/appvkotest/android/app/src/main/java/com/appvkotest/MainActivity.kt)).

### 2.2 Arsitektur, Layering & State Management
* **Pattern:** MVVM sederhana dengan Unidirectional Data Flow (`StateFlow` + fungsi intent pada ViewModel).
* **Data Layer (`com.appvkotest.data`):**
  * **100% Online-First / Server-Driven:** `AppRepository` ([AppRepository.kt](file:///d:/PROJECT%20WEB/appvkotest/android/app/src/main/java/com/appvkotest/data/AppRepository.kt)) hanya diimplementasikan oleh `NetworkPsychotestRepository` yang langsung memanggil `PsychotestApi` (Retrofit).
  * Tidak ada penyimpanan soal offline, tidak ada penyimpanan attempt/jawaban lokal selama sesi berjalan, dan tidak ada `sync_outbox`.
* **Domain Layer (`com.appvkotest.domain`):**
  * Berisi helper murni tanpa ketergantungan Android UI: [CategoryCatalog.kt](file:///d:/PROJECT%20WEB/appvkotest/android/app/src/main/java/com/appvkotest/domain/CategoryCatalog.kt) (4 kategori: `COGNITIVE`, `ACCURACY`, `PROJECTIVE`, `SITUATIONAL`), [StageRules.kt](file:///d:/PROJECT%20WEB/appvkotest/android/app/src/main/java/com/appvkotest/domain/StageRules.kt), [StageCopy.kt](file:///d:/PROJECT%20WEB/appvkotest/android/app/src/main/java/com/appvkotest/domain/StageCopy.kt), dan [IndonesianNumberWords.kt](file:///d:/PROJECT%20WEB/appvkotest/android/app/src/main/java/com/appvkotest/domain/IndonesianNumberWords.kt).
  * Belum memiliki `repository interfaces` domain murni (interface `AppRepository` masih berada di paket `data` dan bergantung pada DTO jaringan), belum ada `usecase`, dan belum ada `AdaptiveEngine`.
* **Presentation / UI Layer (`com.appvkotest.ui`):**
  * **2 ViewModel utama:** [OnboardingViewModel.kt](file:///d:/PROJECT%20WEB/appvkotest/android/app/src/main/java/com/appvkotest/ui/OnboardingViewModel.kt) (mengelola autentikasi awal, profil, onboarding O1–O8, pindah tahap, serta state `AppRoute`) dan [TestPlayViewModel.kt](file:///d:/PROJECT%20WEB/appvkotest/android/app/src/main/java/com/appvkotest/ui/TestPlayViewModel.kt) (mengelola `progress`, sesi soal aktif, timer per soal, pengiriman jawaban, riwayat, dan review sesi).
  * **Navigasi:** `NavHost` di [MainActivity.kt](file:///d:/PROJECT%20WEB/appvkotest/android/app/src/main/java/com/appvkotest/MainActivity.kt) dikendalikan oleh perubahan enum `state.route` (`AppRoute`) dengan `popUpTo(graph.id) { inclusive = true }` dan manual `BackHandler`. Belum ada Bottom Navigation Bar 5 tab.
  * **Persistence saat Process Death:** Jawaban soal (`answers: List<SubmitAnswerDto>`) hanya disimpan di memori RAM di dalam `MutableStateFlow(TestPlayUiState())`. Jika aplikasi mengalami *process death* atau ditutup paksa di tengah pengerjaan soal, sesi dan jawaban langsung hilang.
  * **Design System & Aksesibilitas:**
    * [StageTokens.kt](file:///d:/PROJECT%20WEB/appvkotest/android/app/src/main/java/com/appvkotest/ui/theme/StageTokens.kt) **sudah menerapkan palet warna netral-modern yang seragam** (biru `#1E40AF` / `#60A5FA`, latar `#F8FAFC` / `#0B1120` untuk terang & gelap) tanpa tema kekanak-kanakan.
    * Sudah mendukung aksesibilitas dengan sangat baik: tinggi tombol minimum `56.dp`, `semantics`/`contentDescription`, `LiveRegionMode.Polite` untuk error, penghormatan `ANIMATOR_DURATION_SCALE == 0f` (reduced motion), *Mode Santai* (menyembunyikan tekanan timer), serta Text-to-Speech Bahasa Indonesia ([TtsHelper.kt](file:///d:/PROJECT%20WEB/appvkotest/android/app/src/main/java/com/appvkotest/ui/components/TtsHelper.kt)).
    * Pembuatan gambar soal di [QuestionCard.kt](file:///d:/PROJECT%20WEB/appvkotest/android/app/src/main/java/com/appvkotest/ui/components/QuestionCard.kt) masih mengunduh bitmap mentah via `java.net.URL(fullUrl).openStream()` tanpa disk cache.

---

## 3. Audit Backend & Web (`backend/`)

### 3.1 Stack & Infrastruktur Saat Ini
* **Runtime & Framework:** Node.js 22+ dengan TypeScript `5.7.2`, Express `4.21.2`, dan modul bawaan `node:sqlite` (`DatabaseSync` dengan `PRAGMA journal_mode = WAL`).
* **Deployment:** Terkonfigurasi di `.github/workflows/ci-deploy.yml` dan [backend/README.md](file:///d:/PROJECT%20WEB/appvkotest/backend/README.md) untuk CI/CD ke **Hostinger Node.js Web App**.
* *Catatan Kritis terhadap PRD §11.1:* PRD merekomendasikan *Laravel modular monolith + PostgreSQL*, sedangkan repository sudah memiliki backend **Node.js + TypeScript + SQLite** yang berjalan penuh dan diuji oleh 32 automated tests. (Dibahas lebih lanjut di Gap Analysis & ADR).

### 3.2 Modul & Fitur Backend yang Sudah Berjalan
1. **Autentikasi Sesi Anonim & Recovery ([store.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/store.ts)):**
   * `POST /api/v1/auth/session` membuat UUID user + 32-byte random opaque token yang disimpan sebagai **SHA-256 hash** (`auth_tokens`) dengan TTL 30 hari dan rate limit 30 req/menit/IP.
   * `POST /api/v1/auth/recovery-code` & `/recover` menghasilkan kode `NLR-XXXX-XXXX` dengan `crypto.randomInt`, disimpan sebagai **SHA-256 hash** (tidak pernah plaintext — sudah patuh PRD §3.3 & §12.2).
2. **Onboarding Berbasis Jenjang Sekolah (Legacy Spec `04`):**
   * Alur `AGE` → `CONSENT` (<19 tahun) → `STAGE` (`SD`/`SMP`/`SMA`/`KULIAH`/`KERJA`) → `GRADE` → `PROFILE` → `PLACEMENT` → `DONE`, ditambah fitur ganti tahap dengan cooldown 30 hari.
3. **Generator Soal Deterministik ([generator.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/generator.ts)):**
   * Menghasilkan soal berbasis `seed` PRNG Mulberry32 untuk 5 tahap × 4 kategori × 11 level (`0–10`) = **220 kombinasi**.
   * Kategori `COGNITIVE` sebenarnya sudah memiliki 7 varian sub-materi di dalam kodenya (deret angka, perbandingan/pecahan, silogisme/logika, pola simbol/matriks, aritmetika cerita, dll.) serta `explanation` otomatis.
   * Kategori `ACCURACY` menghasilkan soal ketelitian simbol/angka dan observasi gambar dengan `timeLimitSeconds`.
   * Kategori `SITUATIONAL` (skenario perilaku) dan `PROJECTIVE` (kanvas menggambar bebas).
   * **Kelemahan saat ini:** Soal direkonstruksi dari `seed` di memori saat submit; belum ada tabel bank soal terpisah di database (`questions`, `question_versions`) dengan atribut difficulty `D1–D4` dan workflow `draft/review/published/archived`.
4. **Penilaian Server-Side & Ledger Gamifikasi ([exp.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/exp.ts)):**
   * Klien tidak pernah menerima kunci jawaban saat sesi dimulai (`correctAnswer` di-strip).
   * Penilaian jawaban dilakukan 100% di server dalam satu transaksi SQLite (`BEGIN IMMEDIATE`), idempoten terhadap retry sesi yang sama.
   * EXP sudah menggunakan **immutable ledger** (`exp_events`) yang terpisah dari skor akurasi, dengan batas harian latihan ulang (`repeatDailyCap = 50`) agar tidak bisa di-*farm* (selaras dengan PRD §6.1 & ADR-008).
5. **Admin Console ([admin.html](file:///d:/PROJECT%20WEB/appvkotest/backend/public/admin.html)):**
   * Baru saja ditingkatkan menjadi console 7 menu (Overview, Pengguna & Hapus Data, Sesi & Review Soal, Inspector Generator Soal, Galeri Proyektif, Gamifikasi & Ledger EXP, Sistem), diamankan dengan `X-Admin-Key` (`crypto.timingSafeEqual`).

---

## 4. Klasifikasi Aset Kode (Pertahankan vs Ubah vs Pensiunkan)

### 4.1 Layak Dipertahankan (Keep & Reuse)
* **Android Security & Networking:** `KeystoreTokenStore` (Tink AES256-GCM), `NetworkClientFactory`, `safeApiCall` & `NetworkResult`, `VectorAvatar` (8 avatar geometris netral-modern), `TtsController`, serta fondasi warna netral di `StageTokens.kt`.
* **Android Test Infrastructure:** Setup Robolectric, Roborazzi screenshot test, MockWebServer DTO test, dan Coroutines test.
* **Backend Core Security & Gamification:** Hashing token & recovery code SHA-256, rate limiter, transaksi penilaian server-side, mesin `exp.ts` + tabel ledger `exp_events`, PRNG & algoritma pembuat soal di `generator.ts` (sebagai sumber seed konten awal), serta UI dasar Admin Console.

### 4.2 Perlu Dimodifikasi / Direfaktor (Refactor & Extend)
* **Onboarding Flow:** Dipangkas dari 8 layar berbasis usia/sekolah (`O1–O8`) menjadi onboarding universal singkat (Welcome + Nickname & Avatar + Info Privasi/Penyimpanan Lokal) sesuai PRD §2.1 & §3.2.
* **Model Progresi:** Dari `5 Stage Sekolah × 4 Kategori × Level 0..10` (terpisah per stage) menjadi **1 Jalur Universal 5 Tier (`Foundation`, `Exploration`, `Analytical`, `Strategic`, `Professional`) = 55 Level Berurutan + Rule-Based Adaptive Difficulty (`D1–D4`)** sesuai PRD §5.
* **Taksonomi Kategori:** Memecah dan memetakan kategori lama (`COGNITIVE`, `ACCURACY`, `SITUATIONAL`, `PROJECTIVE`) ke kategori kemampuan kognitif terukur PRD §4.2 (`Numerical`, `Logical`, `Verbal`, `Abstract`, `Spatial`, `Concentration`, `Problem Solving`).
* **Arsitektur Data Android:** Menambahkan **Room** sebagai *local source of truth*, menyimpan setiap jawaban langsung ke Room sebelum sesi selesai, serta menambahkan `sync_outbox` + **WorkManager** untuk sinkronisasi hybrid local-first.
* **Navigasi Utama Android:** Mengubah navigasi berbasis satu layar beranda menjadi struktur 5 menu utama (`Home`, `Practice`, `Challenge`, `Progress`, `Profile`) sesuai PRD §3.1.

### 4.3 Perlu Dipensiunkan Secara Bertahap (Deprecate)
* Pengumpulan `birthYear`, `grade` (kelas sekolah 1–12), banner naik kelas bulan Juli, fitur *Placement Test* awal, serta fitur *Pindah Jenjang Sekolah (Cooldown 30 hari)*.
* Kategori `PROJECTIVE` (menggambar bebas di kanvas) dari jalur kelulusan utama psikotes kognitif (dapat diarsipkan atau dipindah menjadi aktivitas ekspresi opsional non-skor jika tidak relevan dengan 7 kategori kognitif PRD §4.2).

---

## 5. Daftar Keputusan Teknis yang Membutuhkan Konfirmasi Pemilik Produk

Sebelum masuk ke penulisan kode (Fase 1), terdapat **3 keputusan kunci** yang teridentifikasi dari perbedaan antara repository eksisting dan teks PRD:

1. **Stack Backend (Node.js/TypeScript Eksisting vs Rewrite ke Laravel):**
   * *Temuan:* PRD §11.1 menulis rekomendasi *"Laravel modular monolith + PostgreSQL"*, namun PRD §0.1.2 & §23.E menetapkan aturan keras: *"Pertahankan implementasi yang masih sesuai. Jangan melakukan rewrite atau mengganti framework tanpa persetujuan."* Saat ini repository sudah memiliki backend **Node.js + TypeScript** yang matang (32 tes lulus) dan pipeline deploy Hostinger.
   * *Rekomendasi Arsitek:* **Pertahankan Node.js + TypeScript** (modularisasi arsitekturnya + dukungan migrasi ke PostgreSQL) agar tidak membuang waktu berminggu-minggu menulis ulang backend dari nol ke PHP/Laravel, **kecuali** tim Anda memang secara spesifik ingin pindah ke ekosistem Laravel/PHP.
2. **Nasib Fitur Kanvas Gambar Proyektif (`PROJECTIVE`):**
   * *Temuan:* Kode Android & Web saat ini memiliki komponen `ProjectiveCanvas` yang lengkap, tetapi PRD §4.2 berfokus pada 7 kategori latihan kognitif objektif dan melarang penilaian kepribadian/klinis (§1.4).
   * *Rekomendasi Arsitek:* Menonaktifkan `PROJECTIVE` dari syarat kelulusan 55 Level utama pada MVP baru agar fokus pada 7 kategori kognitif objektif yang memiliki jawaban benar & pembahasan jelas.
3. **Mekanisme Age Screening / Perlindungan Anak (PRD §2.1 & §16):**
   * *Temuan:* Walau input `birthYear` dihapus dari onboarding, PRD §16 mengingatkan bahwa *mixed audience* tetap wajib aman bagi anak (UU PDP, PP 17/2025, Google Play Families Policy).
   * *Rekomendasi Arsitek:* Terapkan *Child-Safe by Default* untuk semua pengguna (tanpa SDK iklan/tracker, tanpa chat/sosial publik, avatar vektor bawaan saja, nickname pseudonim, serta alur hapus data lokal & cloud yang mudah diakses).
