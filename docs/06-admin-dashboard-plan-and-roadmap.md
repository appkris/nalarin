# Rencana Implementasi & Roadmap — Nalarin Admin Console (`appvkotest`)

Dokumen ini memetakan arsitektur menu, rencana implementasi bertahap (*chunked delivery*), serta roadmap pengembangan jangka pendek hingga jangka panjang untuk **Nalarin Admin Console** ([admin.html](file:///d:/PROJECT%20WEB/appvkotest/backend/public/admin.html)).

---

## 1. Arsitektur Menu Dashboard Admin

Untuk memenuhi standar operasional platform edukasi/latihan psikotes lintas jenjang (`SD`, `SMP`, `SMA`, `KULIAH`, `KERJA`) sekaligus menjaga kepatuhan privasi data anak (**UU PDP**), dashboard dibagi menjadi **3 grup navigasi dan 7 menu utama**:

| Grup | Menu | Fungsi Utama | Status |
| :--- | :--- | :--- | :---: |
| **Analitik & Utama** | **1. Ringkasan Eksekutif** | KPI utama (pengguna, tingkat penyelesaian onboarding, rata-rata skor, kelulusan, consent wali, total EXP), Matriks Kohort 5 Jenjang, Grafik Volume Sesi 7 Hari, Performa 4 Kategori, & Funnel Onboarding. | ✅ Live (v1.2) |
| **Analitik & Utama** | **2. Pengguna & Privasi (UU PDP)** | Direktori peserta dengan filter multi-dimensi (pencarian nama/UUID, jenjang, onboarding, status consent wali), *Slide-over Drawer* rincian progres level per peserta, Ekspor CSV, & **Hak Hapus Data Permanen** (akun + gambar). | ✅ Live (v1.2) |
| **Analitik & Utama** | **3. Sesi & Evaluasi Tes** | Log sesi latihan (`LEVEL`) dan tes penempatan (`PLACEMENT`), durasi pengerjaan, filter kelulusan, Ekspor CSV, & *Drawer Inspeksi Butir Soal* (jawaban peserta vs kunci, waktu respons per soal, pembahasan). | ✅ Live (v1.2) |
| **Konten & Kurikulum** | **4. Bank Soal & Generator** | Simulator & QA paket soal prosedural berdasarkan jenjang, kategori (`COGNITIVE`, `ACCURACY`, `SITUATIONAL`, `PROJECTIVE`), level (`0–10`), dan `seed` deterministik lengkap dengan kunci & pembahasan. | ✅ Live (v1.2) |
| **Konten & Kurikulum** | **5. Galeri Gambar Proyektif** | Galeri karya kanvas peserta dengan metadata ukuran/level, modal pratinjau ukuran penuh, catatan etika non-diagnostik, serta tombol moderasi/hapus file. | ✅ Live (v1.2) |
| **Konten & Kurikulum** | **6. Gamifikasi & Ledger EXP** | Audit distribusi sumber EXP (`exp_events`), parameter ekonomi EXP aktif (termasuk batas harian *anti-grinding*), Leaderboard 10 peserta tertinggi, & mutasi ledger terbaru. | ✅ Live (v1.2) |
| **Infrastruktur** | **7. Sistem & Konfigurasi** | Pemantauan kesehatan runtime Node.js (memori RSS, uptime), ukuran database SQLite WAL & folder penyimpanan gambar, jumlah baris tabel aktif, serta matriks kurikulum & tier per jenjang. | ✅ Live (v1.2) |

---

## 2. Alur Arsitektur Data Admin

```mermaid
flowchart LR
  AdminUI["Nalarin Console (admin.html)"] -->|"Header: X-Admin-Key"| AuthMW["requireAdmin (Timing-Safe)"]
  AuthMW --> Store["Admin Service (store.ts)"]
  AuthMW --> Gen["Question Generator (generator.ts)"]
  AuthMW --> FS["Uploads Storage (uploads/drawings)"]
  Store --> DB[("SQLite WAL / PostgreSQL")]
```

---

## 3. Rencana Implementasi Bertahap (Chunking Plan)

Sesuai pedoman kerja di [AGENTS.md](file:///d:/PROJECT%20WEB/appvkotest/AGENTS.md), pengembangan dibagi ke dalam **4 fase terukur** agar setiap rilis langsung siap produksi (*production-ready*):

### Fase 1 — Fondasi Console, Navigasi 7 Menu & Kepatuhan UU PDP *(Selesai / Baseline Saat Ini)*
* **Tujuan & DoD:** Mengganti tampilan tab sederhana menjadi aplikasi *admin console* penuh dengan sidebar responsif, dukungan tema terang/gelap, filter data, ekspor CSV, inspeksi sesi, preview generator soal, dan penghapusan data pengguna sesuai UU PDP.
* **Komponen Terdampak:**
  * Backend: [store.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/store.ts), [index.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/index.ts), [admin.test.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/tests/admin.test.ts)
  * Frontend Admin: [admin.html](file:///d:/PROJECT%20WEB/appvkotest/backend/public/admin.html)
  * Kontrak API: [05-api-contract.md](file:///d:/PROJECT%20WEB/appvkotest/docs/05-api-contract.md)

### Fase 2 — CMS Bank Soal Statis (CRUD) & Manajemen Aset Media
* **Tujuan & DoD:** Memungkinkan tim kurikulum menambah, mengedit, menonaktifkan (`is_active`), dan mengunggah ilustrasi soal (`SITUATIONAL`, `PROJECTIVE`, dan bank soal `COGNITIVE`) langsung dari menu **Bank Soal** tanpa mengubah kode TypeScript.
* **Chunk Pekerjaan:**
  1. **Chunk 2.1 (DB Schema):** Tabel `custom_questions` (`id`, `stage`, `category`, `level`, `type`, `prompt_text`, `image_url`, `options_json`, `correct_answer`, `explanation`, `is_active`, `updated_at`) dan penggabungan (*hybrid merge*) dengan generator prosedural di `generator.ts`.
  2. **Chunk 2.2 (API CRUD):** Endpoint `GET/POST/PATCH/DELETE /api/v1/admin/questions` dan `POST /api/v1/admin/assets` dengan validasi skema ketat.
  3. **Chunk 2.3 (UI Editor Soal):** Form editor soal di menu **Bank Soal & Generator** beserta *live preview* kartu soal bergaya Android/Web peserta dan fitur impor/ekspor soal massal (JSON/CSV).

### Fase 3 — RBAC (Multi-Admin Auth), Audit Log & Dynamic Gamification Tuning
* **Tujuan & DoD:** Mengganti *shared key* tunggal (`X-Admin-Key`) dengan akun staf berbasis peran (*Role-Based Access Control*) serta mencatat seluruh aksi sensitif admin.
* **Chunk Pekerjaan:**
  1. **Chunk 3.1 (Admin Auth & RBAC):** Tabel `admin_accounts` dengan 3 peran:
     * `SUPER_ADMIN` — akses penuh termasuk konfigurasi sistem & penghapusan data.
     * `CURRICULUM_EDITOR` — kelola bank soal, aset gambar soal, dan parameter level.
     * `SUPPORT_VIEWER` — akses baca analitik & bantu reset pemulihan akun tanpa akses hapus.
  2. **Chunk 3.2 (Immutable Audit Log):** Tabel `admin_audit_logs` yang merekam aktor, timestamp, IP, aksi (`DELETE_USER`, `UPDATE_QUESTION`, `DELETE_DRAWING`, `UPDATE_EXP_CONFIG`), dan target ID, ditampilkan di menu **Sistem & Konfigurasi**.
  3. **Chunk 3.3 (Dynamic Config):** Tabel `system_settings` agar admin dapat mengubah parameter `EXP_CONFIG` (misal bonus lulus atau batas harian latihan ulang) dan *feature flags* langsung dari UI.

### Fase 4 — Analitik Psikometrik Lanjutan, Penyimpanan Cloud & Retensi Otomatis
* **Tujuan & DoD:** Menyiapkan skala produksi penuh (PostgreSQL + S3 Object Storage) dan analitik kalibrasi tingkat kesulitan soal.
* **Chunk Pekerjaan:**
  1. **Chunk 4.1 (Item Difficulty Calibration):** Analitik tingkat kesalahan & persentil waktu jawab (`response_time_ms`) per level/template soal untuk mendeteksi soal yang terlalu sulit atau terlalu mudah pada jenjang tertentu.
  2. **Chunk 4.2 (Cloud Storage & Signed URL):** Migrasi penyimpanan `uploads/drawings/` ke S3-compatible storage privat dengan *short-lived signed URL*.
  3. **Chunk 4.3 (Automated Data Retention Worker):** Pekerjaan terjadwal (*cron*) untuk membersihkan token kedaluwarsa (`auth_tokens`), akun anonim terbengkalai (>180 hari tanpa onboarding), dan kebijakan retensi gambar anak sesuai UU PDP.

---

## 4. Roadmap Pengembangan (Timeline & Milestone)

| Kuartal / Tahap | Fokus Utama | Deliverable Kunci | Metrik Keberhasilan |
| :--- | :--- | :--- | :--- |
| **Milestone 1 (Saat Ini — v1.2)** | **Operational Console & UU PDP Baseline** | Redesign UI 7 menu, Cohort Matrix, Funnel Onboarding, Filter & Drawer Detail User/Sesi, Inspector Soal, Moderasi Gambar, Ekspor CSV, Hak Hapus Data. | 100% operasi harian & permintaan hapus data wali dapat dilakukan lewat UI tanpa akses terminal/SQL. |
| **Milestone 2 (Sprint Berikutnya — v1.3)** | **Curriculum CMS & Hybrid Question Bank** | Tabel `custom_questions`, CRUD soal & upload aset ilustrasi, impor CSV soal cerita/situasi, *toggle* aktif/nonaktif butir soal. | Tim materi dapat mempublikasikan soal baru ke aplikasi Android tanpa *redeploy* backend. |
| **Milestone 3 (Menengah — v1.4)** | **Security, RBAC & Governance** | Login akun admin individual (email + password hash + 2FA opsional), 3 role RBAC, tabel & layar *Audit Trail*, pengaturan parameter EXP dinamis. | 0 penggunaan *shared static key* oleh staf operasional; 100% aksi mutasi tercatat di audit log. |
| **Milestone 4 (Skala Produksi — v2.0)** | **Psychometric Insights & Cloud Scale** | Migrasi PostgreSQL, S3 privat untuk gambar proyektif, analitik kalibrasi kesulitan soal & deteksi anomali waktu jawab, retensi otomatis terjadwal. | Mendukung >50.000 peserta aktif dengan waktu muat dashboard <300ms (melalui tabel agregasi harian). |
