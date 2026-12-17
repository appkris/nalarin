# IMPLEMENTATION GAP ANALYSIS — AppVkoTest vs PRD v1.0

**Tanggal Analisis:** 11 Desember 2026  
**Sumber Pembanding:** Implementasi aktual (`android/` & `backend/`) vs [PRD_Platform_Latihan_Kognitif_Android.md](file:///d:/PROJECT%20WEB/appvkotest/docs/PRD_Platform_Latihan_Kognitif_Android.md)

---

## 1. Matriks Ringkasan Kesenjangan (Executive Gap Matrix)

| Area PRD | Kondisi Aktual Repository | Target PRD v1.0 | Tingkat Gap | Prioritas |
| :--- | :--- | :--- | :---: | :---: |
| **Onboarding & Audiens (§2, §3.2)** | 8 langkah (`O1–O8`): tanya `birthYear`, Parental Gate, pilih `SD/SMP/SMA/KULIAH/KERJA`, pilih Kelas, & Placement Test. | Tanpa tanya jenjang sekolah/usia/placement wajib; cukup Welcome → Avatar & Nickname → Info Privasi Lokal → Mulai Tier 1 Level 1. | **Tinggi** | **P0 (MVP)** |
| **Struktur Progresi (§5.1–§5.2)** | 5 Stage Sekolah terpisah × 4 Kategori × Level `0–10` (bisa lompat/ganti stage dengan cooldown 30 hari). | **Universal Sequential Path**: 5 Tier (`Foundation` s.d. `Professional`), target **55 Level berurutan** (`1–55`), tanpa auto-skip tier. | **Tinggi** | **P0 (MVP)** |
| **Adaptive Difficulty Engine (§5.3–§5.8)** | Belum ada. Kesulitan soal dikunci statis berdasarkan `(stage, level)` tanpa menyesuaikan akurasi pengguna. | **Rule-based Adaptive Engine** (`D1–D4`) per kategori dengan `min_sample` (10), threshold (`<70%` / `>=90%`), hysteresis/cooldown, & `algorithm_version`. | **Tinggi** | **P0 (MVP)** |
| **Local-First & Offline Persistence (§10)** | **100% Online-only**. Belum ada Room. Jawaban sesi disimpan di RAM ViewModel (hilang jika *process death* / offline). | **Room sebagai Local Source of Truth** (`local_profiles`, `local_attempts`, `local_answers`, `content_cache`, `sync_outbox`) + **WorkManager** sync. | **Kritis** | **P0 (MVP)** |
| **Model Akun Hybrid (§3.3, §4.1)** | Langsung membuat sesi anonim di server (`POST /auth/session`) saat buka aplikasi; gagal dipakai jika server mati. | **Hybrid**: Buat profil lokal UUID dulu (bisa langsung latihan offline), lalu opsi *Cloud Account Register/Login & Device Linking* + Recovery Code. | **Tinggi** | **P0 (MVP)** |
| **Kategori Latihan & Bank Soal (§4.2)** | 4 kategori (`COGNITIVE`, `ACCURACY`, `PROJECTIVE`, `SITUATIONAL`), soal dibuat *on-the-fly* di `generator.ts` tanpa versioning di DB. | 7 kategori kognitif (`Numerical`, `Logical`, `Verbal`, `Abstract`, `Spatial`, `Concentration`, `Problem Solving`), tabel `questions` + `difficulty D1–D4` + `content_version` + workflow `draft/published`. | **Tinggi** | **P0 (MVP)** |
| **Attempt Lifecycle (§4.3)** | Hanya kirim batch jawaban di akhir sesi (`POST /tests/submit`); tidak membedakan `skipped` vs `wrong` secara terstruktur di DB lokal. | Lifecycle lengkap (`in_progress`, `completed`, `abandoned`, `expired`), simpan tiap jawaban seketika ke Room, bedakan `wrong`, `skipped`, `timeout`, `unsent`. | **Tinggi** | **P0 (MVP)** |
| **Navigasi Utama Android (§3.1)** | Single-stack `AppRoute` (Beranda, LevelMap, Soal, Hasil, Riwayat, Pengaturan) tanpa Bottom Navigation. | 5 menu utama: **Home** (Mastery Map & Continue), **Practice** (per kategori), **Challenge** (Boss Exam), **Progress** (analitik), **Profile** (akun/sync/privasi). | **Sedang** | **P1 (MVP)** |
| **Gamifikasi & Boss Exam (§6)** | Ledger `exp_events`, Stars `1–3` (70/85/95%), dan Daily Streak sudah berjalan di server. Belum ada *Achievement* & *Boss Exam*. | Pertahankan XP Ledger, Stars, & Streak (sinkronkan zona waktu & local-first); tambahkan **Boss Exam** di akhir tiap Tier & **Achievements** dasar. | **Sedang** | **P1 (MVP)** |
| **Backend Stack (§11, §12)** | **Node.js + TypeScript + Express + SQLite WAL** (32 tes lulus, CI/CD aktif). | PRD merekomendasikan *Laravel + PostgreSQL*, namun melarang rewrite tanpa alasan/persetujuan (§0.1.2, §23.E). Skema tabel belum mencakup versioning soal & sync outbox. | **Keputusan Arsitektur** | **P0 (ADR)** |
| **Admin Dashboard (§14)** | Sudah memiliki console 7 menu (`admin.html`), preview generator, detail/hapus user, review sesi, ledger EXP, namun pakai `X-Admin-Key` tunggal & belum bisa CRUD soal/tier/adaptive config. | 9 modul termasuk CRUD Question Bank (`draft/review/published` + versioning), Tier & Level config, Adaptive Engine config ber-versi, RBAC (3 role), & Audit Log. | **Sedang** | **P1/P2** |
| **Privasi, Keamanan & Klaim (§1.4, §16)** | Token dienkripsi Tink Keystore, recovery code SHA-256, tanpa SDK pihak ketiga, sudah ada disclaimer non-diagnostik & hapus user via admin. Belum ada tombol pengajuan hapus akun langsung dari dalam aplikasi Android. | Hapus input `birthYear` & `grade`; tambahkan tombol *Account/Data Deletion* di dalam aplikasi Android & web + tabel `deletion_requests` + child-safety review. | **Rendah–Sedang** | **P0 (Release)** |

---

## 2. Analisis Detail per Domain

### 2.1 Domain Onboarding, Profil & Privasi
* **Kondisi Saat Ini:**
  * Layar `O2` meminta `birthYear`, `O3` memaksa *Parental Gate* (tahan 3 detik + ketik angka), `O4` meminta jenjang sekolah (`SD`..`KERJA`), `O5` meminta kelas (`1..12`), dan `O7` menawarkan *Placement Test*.
  * Jika offline saat pertama kali membuka aplikasi, pengguna tertahan di layar awal dengan pesan `"Gagal terhubung ke server."` karena `OnboardingViewModel.boot()` wajib memanggil `POST /api/v1/auth/session`.
* **Gap terhadap PRD:**
  1. PRD §2.1 secara eksplisit menyatakan: *"Tidak ada pertanyaan jenjang pendidikan atau placement test wajib pada onboarding awal."*
  2. PRD §3.3 & §4.1 mewajibkan pembuatan `local_profile_id` (UUID) secara instan di perangkat sehingga pengguna bisa langsung mulai berlatih di **Tier 1, Level 1** meskipun sedang dalam mode pesawat (*airplane mode*).
  3. Pengumpulan `birth_year` dan `grade` melanggar prinsip minimisasi data PRD §16.1 karena tidak lagi diperlukan oleh bisnis maupun mesin adaptif.
  4. Belum ada alur *In-App Data/Account Deletion* mandiri oleh pengguna di layar `Profile` Android (`POST /api/v1/account/deletion-request` + hapus database lokal Room).

### 2.2 Domain Taksonomi Konten & Bank Soal
* **Kondisi Saat Ini:**
  * Hanya ada 4 kode kategori: `COGNITIVE`, `ACCURACY`, `SITUATIONAL`, `PROJECTIVE`.
  * Di dalam `backend/src/generator.ts`, fungsi `generateCognitiveQuestion` sebenarnya sudah membangkitkan soal deret angka, aritmetika cerita, perbandingan pecahan, silogisme logis, analogi verbal sederhana, dan pola matriks simbol—tetapi semuanya digabung ke dalam satu ember `COGNITIVE`.
  * Soal tidak disimpan sebagai baris di database dengan UUID tetap dan `content_version`, melainkan dibangkitkan ulang dari `seed` sesi.
* **Gap terhadap PRD:**
  1. Perlu pemetaan & pemisahan menjadi **7 kategori standar PRD §4.2**:
     * `NUMERICAL` (*Numerical Reasoning* — deret angka, aritmetika, perbandingan; *dapat di-seed dari generator COGNITIVE varian numerik*).
     * `LOGICAL` (*Logical Reasoning* — silogisme, deduksi; *dapat di-seed dari generator COGNITIVE varian silogisme*).
     * `VERBAL` (*Verbal Reasoning* — sinonim, antonim, analogi, pemahaman; *perlu ekspansi bank soal*).
     * `ABSTRACT` (*Abstract Reasoning* — pola gambar/simbol, matriks, klasifikasi; *perlu ekspansi*).
     * `SPATIAL` (*Spatial Reasoning* — rotasi objek, orientasi, visualisasi; *kategori baru*).
     * `CONCENTRATION` (*Concentration* — pencarian simbol, ketelitian; *migrasi langsung dari `ACCURACY`*).
     * `PROBLEM_SOLVING` (*Problem Solving* — analisis informasi & skenario pemecahan masalah; *migrasi/adaptasi objektif dari cerita analitis & `SITUATIONAL`*).
  2. Setiap soal harus memiliki entitas persisten dengan atribut `difficulty` (`D1` Basic, `D2` Easy-Intermediate, `D3` Intermediate, `D4` Advanced), `estimated_time_seconds`, `content_version`, dan `status` (`draft`, `review`, `published`, `archived`).
  3. Aplikasi Android membutuhkan paket soal awal (*bundled/cached seed content* di Room `content_cache`) agar pengguna baru dapat langsung berlatih offline sejak detik pertama instalasi.

### 2.3 Domain Progresi Tier/Level & Adaptive Engine
* **Kondisi Saat Ini:**
  * Level bernomor `0..10` per kategori di masing-masing stage sekolah.
  * Setiap sesi latihan di Android saat ini di-hardcode hanya meminta `count = 3` soal (`TestPlayViewModel.kt:85`), dan syarat lulus `70%` di-hardcode di `exp.ts`.
* **Gap terhadap PRD:**
  1. **Jalur 5 Tier (55 Level Global):**
     * Tier 1 `Foundation` (Lv 1–10)
     * Tier 2 `Exploration` (Lv 11–20)
     * Tier 3 `Analytical` (Lv 21–30)
     * Tier 4 `Strategic` (Lv 31–42)
     * Tier 5 `Professional` (Lv 43–55)
     *(Catatan PRD §20: Untuk MVP, tidak wajib langsung mengisi penuh 55 level sekaligus; buat struktur konfigurasi ber-versi untuk 5 Tier dan isi pilot konten berkualitas yang mencakup seluruh kategori, difficulty D1–D4, dan minimal Boss Exam di akhir Tier pilot).*
  2. **Konfigurasi Level Terstruktur:** Jumlah soal wajib (misal 10 soal di level awal, bukan 3 soal hardcoded), kategori yang diuji, batas `min_difficulty`..`max_difficulty`, `min_accuracy`, indikator `is_boss_exam`, dan aturan timer harus berasal dari konfigurasi level ber-versi (`levels` table/config), bukan hardcoded di UI/ViewModel.
  3. **Rule-Based Adaptive Engine:** Belum ada modul domain yang menghitung akurasi pada *sliding window* jawaban valid per kategori (`MIN_SAMPLE = 10`), menaikkan/menurunkan difficulty maksimal 1 step (`D1 ↔ D2 ↔ D3 ↔ D4`), menerapkan *cooldown/hysteresis*, serta mencatat `algorithm_version`.

### 2.4 Domain Arsitektur Android, Room & Hybrid Sync
* **Kondisi Saat Ini:**
  * `MainActivity` langsung menginstansiasi `NetworkPsychotestRepository`.
  * Selama mengerjakan soal di `QuestionScreen`, jawaban ditampung di `TestPlayUiState.answers`. Terdapat dialog peringatan *"Progres jawaban pada sesi ini belum tersimpan dan akan hilang jika kamu keluar."* — yang secara langsung bertentangan dengan NFR PRD §4.3 & §17.
* **Gap terhadap PRD:**
  1. **Room Database Wajib Ditambahkan:** Minimal mencakup tabel `local_profiles`, `local_progress`, `local_attempts`, `local_answers`, `local_skill_stats`, `sync_outbox`, `content_cache`, dan `schema_metadata`.
  2. **Immediate Answer Persistence & Process Death Recovery:** Setiap kali pengguna memilih jawaban (atau melewati/timeout), `AttemptRepository` harus menulis baris ke `local_answers` dan memperbarui `local_attempts` di Room dalam satu transaksi. Saat aplikasi dibuka kembali setelah *process death*, aplikasi mendeteksi attempt berstatus `in_progress` dan menawarkan *Resume Session*.
  3. **Outbox & WorkManager Sync:** Ketika pengguna memilih menghubungkan akun cloud (*Account Linking*), perubahan di `sync_outbox` dikirim oleh `WorkManager` ke endpoint `/api/v1/sync` menggunakan `event_id` UUID (idempotent), dengan resolusi konflik spesifik tipe data (attempt = immutable append, XP = server ledger, progress = derived dari attempt valid).
  4. **Clean Layering:** Memindahkan kontrak repository ke `domain/repository/` dengan model domain murni (bukan DTO Retrofit), menambahkan `domain/adaptive/AdaptiveDifficultyEngine.kt` dan `domain/usecase/` yang diuji penuh dengan JUnit murni.

### 2.5 Domain Backend & Admin Dashboard
* **Kondisi Saat Ini:**
  * Backend memakai Express + `node:sqlite` dalam 5 file utama (`index.ts`, `store.ts`, `generator.ts`, `exp.ts`, `stage-config.ts`).
  * Auth hanya berupa *anonymous session token* + *recovery code*; belum ada registrasi/login akun cloud (`POST /auth/register`, `POST /auth/login`, `POST /account/link-device`).
  * Admin dashboard menggunakan satu `ADMIN_KEY` statis di header `X-Admin-Key`, belum memiliki akun admin ber-role (`Super Admin`, `Content Manager`, `Analyst`) dan belum memiliki tabel `audit_logs`.
* **Gap terhadap PRD:**
  1. **Keputusan Framework Backend:** Perlu menetapkan ADR apakah memodularisasi backend **Node.js/TypeScript** yang sudah ada + menambahkan dukungan PostgreSQL (opsi berisiko rendah & hemat waktu 3–4 minggu), atau membangun ulang dari nol dengan **Laravel + PostgreSQL** sesuai teks PRD §11.1.
  2. **Endpoint Cloud Sync & Versioning:** Belum tersedia `GET /tiers`, `GET /levels`, `GET /content/manifest`, `POST /auth/register`, `POST /auth/login`, `POST /account/link-device`, `POST /sync`, dan `POST /account/deletion-request`.
  3. **Admin CMS & Governance:** Perlu tabel `questions` + `question_versions` agar soal dapat dibuat/diedit/dipublish dari Admin Dashboard tanpa *redeploy*, konfigurasi parameter Adaptive Engine ber-versi, RBAC 3 role, dan `audit_logs`.

---

## 3. Peta Risiko Teknis & Regulasi

1. **Risiko Kehilangan Data Pengguna Lama saat Transisi Skema:**
   * *Mitigasi:* Jangan menghapus tabel lama secara destruktif sebelum migrasi. Buat skrip migrasi terversi yang memetakan profil lama ke `user_profiles` baru (mengabaikan `birth_year`/`grade`) dan mempertahankan total ledger `exp_events`.
2. **Risiko Kecurangan (*Client Spoofing*) pada Mode Hybrid Local-First:**
   * *Mitigasi:* Sesuai PRD §0.1.9 & §11.3, meskipun Android dapat menilai sesi lokal secara offline menggunakan cache konten agar UX instan, saat sinkronisasi ke cloud (`POST /sync`), server **tidak menerima mentah-mentah angka `gainedExp` atau `unlockedLevel` dari client**—server memvalidasi payload `user_answers` terhadap `question_version` terkait sebelum mencatat `reward_ledger` dan memperbarui progres cloud.
3. **Risiko Kepatuhan Perlindungan Anak (UU PDP & Google Play Families Policy):**
   * *Mitigasi:* Menghapus input usia **tidak** membebaskan aplikasi dari aturan perlindungan anak karena target audiens adalah *mixed audience*. Oleh karena itu: (a) pertahankan zero third-party ad/tracking SDK, (b) larang input teks bebas publik/chat, (c) batasi avatar pada ilustrasi vektor bawaan, (d) sediakan fitur hapus data lokal & pengajuan hapus akun cloud langsung di menu `Profile` serta halaman web.
