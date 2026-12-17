# Blueprint Arsitektur & Fondasi Kerja — Aplikasi Psikotes Anak SD

Dokumen ini menjadi acuan utama (*single source of truth*) untuk pengembangan **Backend API** dan **Aplikasi Android** latihan psikotes anak Sekolah Dasar (Level 0–10).

---

## 1. Tech Stack Final (Single Source of Truth)

* **Android App:** Kotlin + Jetpack Compose *(performa optimal untuk animasi ramah anak dan custom Canvas gambar proyektif)*.
* **Backend API:** Node.js + TypeScript (Express).
* **Database:** **SQLite** untuk prototipe lokal, dengan jalur migrasi ke **PostgreSQL** (menggunakan ORM seperti Prisma) untuk produksi.
* **Object Storage:** S3-compatible / Cloud Storage privat dengan *signed URL* (untuk aset soal & gambar proyektif anak).
* *Opsi Alternatif (jika nanti dibutuhkan):* Flutter / React Native (lintas platform), FastAPI / NestJS.

> [!IMPORTANT]
> **Disclaimer & Privasi Data Anak (UU PDP):** Aplikasi ini adalah **media latihan**, bukan asesmen psikologis resmi. Gambar proyektif tidak dinilai benar/salah secara otomatis. Data anak dikelola melalui akun orang tua/wali dengan persetujuan eksplisit serta kebijakan retensi & hapus data.

---

## 2. Kategori Tes & Mekanisme Level (0–10)

| Kode | Kategori Tes | Mekanisme Soal | Mode Interaksi Android |
| :--- | :--- | :--- | :--- |
| `COGNITIVE` | Kemampuan Kognitif & Logika | *Procedural Generator* + Bank Soal | Pilihan ganda bergambar / pola |
| `ACCURACY` | Ketelitian & Ketahanan Kerja | *Procedural Generator* (simbol/angka) | Pilihan cepat + *Timer* per level |
| `PROJECTIVE` | Kepribadian & Gambar Proyektif | Prompt instruksi menggambar | *Canvas* gambar sederhana (kuas, warna, hapus) |
| `SITUATIONAL` | Asesmen Situasi / Perilaku | Bank Soal skenario cerita bergambar | Pilihan respons sikap |

### Aturan Progresi Level (0 → 10)
* Setiap kategori memiliki **Level 0 (paling mudah)** hingga **Level 10 (paling sulit)**.
* Anak memulai setiap kategori dari **Level 0**.
* Jika menyelesaikan level dengan skor ≥ ambang batas (misal **70%** untuk tes objektif, atau **selesai** untuk tes proyektif/situasi), status level berikutnya (`level + 1`) otomatis terbuka.

---

## 3. Skema Database (PostgreSQL)

1. **`users`**
   * `id` (UUID, PK), `name`, `age`, `grade` (kelas 1–6 SD), `avatar_url`, `created_at`
2. **`user_progress`**
   * `id` (UUID, PK), `user_id` (FK), `category` (`COGNITIVE` | `ACCURACY` | `PROJECTIVE` | `SITUATIONAL`), `current_unlocked_level` (0–10), `highest_score`, `updated_at`
3. **`questions`** *(untuk Bank Soal & Situasi/Proyektif)*
   * `id` (UUID, PK), `category`, `level` (0–10), `type` (`MULTIPLE_CHOICE` | `DRAWING_PROMPT` | `SCENARIO`), `prompt_text`, `media_url`, `options_json`, `correct_answer`, `is_active`
4. **`test_sessions`**
   * `id` (UUID, PK), `user_id` (FK), `category`, `level` (0–10), `score`, `passed` (boolean), `duration_seconds`, `completed_at`
5. **`projective_drawings`**
   * `id` (UUID, PK), `session_id` (FK), `user_id` (FK), `prompt_id` (FK), `image_url`, `notes`, `created_at`

---

## 4. Kontrak REST API Utama

* `GET /api/v1/progress?userId=...`
  Mengambil status level (0–10) yang sudah terbuka di keempat kategori.
* `GET /api/v1/tests/packet?category=COGNITIVE&level=0`
  Mengambil **1 paket soal acak** untuk level tersebut (gabungan hasil *procedural generator* & bank soal) agar aplikasi Android bisa melakukan *cache* lokal selama sesi berlangsung.
* `POST /api/v1/tests/submit`
  Mengirim jawaban sesi tes, menghitung skor, menyimpan riwayat, dan mengembalikan status `passed: true/false` serta `unlockedLevel` terbaru.
* `POST /api/v1/tests/projective-drawing`
  Mengunggah hasil gambar dari *Canvas* Android (multipart/form-data atau base64) ke storage dan mencatatnya ke `projective_drawings`.

---

## 5. Prinsip UI/UX Ramah Anak SD

* **Visual-First & Touch-Friendly:** Tombol minimal `56dp`, warna cerah dengan kontras aman (WCAG AA), ikon/ilustrasi besar, teks singkat dan jelas.
* **Feedback Positif:** Animasi bintang/konfeti saat naik level; pesan penyemangat (*"Hebat! Ayo coba lagi!"*) jika belum lolos.
* **Sync & Cache:** Paket soal diunduh di awal level saat ada internet, sehingga saat anak mengerjakan (terutama tes ketelitian dengan *timer*) tidak terganggu oleh *loading* jaringan.
