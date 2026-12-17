# Rencana Implementasi Gamifikasi Profil & Peningkatan UI

Dokumen ini merinci rencana penambahan **Sistem Gamifikasi Profil (EXP, Level Profil, & Tier)** serta peningkatan visual agar lebih menarik bagi anak SD.

---

## 1. Mekanika Gamifikasi Profil

### A. Perolehan EXP & Anti-Farming
* **Jawaban Benar (Kognitif / Ketelitian):** `+10 EXP` per soal (hanya diberikan penuh pada *first clear* atau saat mencetak skor lebih tinggi; pengulangan level mendapat EXP minimal).
* **Bonus Lulus Level (Skor ≥ 70%):** `+25 EXP` + **Bintang 1–3** (`≥70%` = 1★, `≥85%` = 2★, `≥95%` = 3★).
* **Situasi & Gambar Proyektif:** EXP partisipasi (`+20 EXP` untuk situasi, `+30 EXP` untuk proyektif dengan syarat minimal goresan/waktu, tanpa menilai isi gambar).

### B. Level Profil & Kurva EXP Progresif
* Kurva progresif: `expNeeded(level) = 100 + 20 * level` agar progres terasa menantang di level tinggi.
* `profileLevel` dan `tier` **dihitung langsung** dari total EXP di ledger `exp_events` (tidak disimpan ganda agar selalu sinkron).

### C. Sistem Tier (Ramah Anak SD)
| Level Profil | Nama Tier | Ikon |
| :--- | :--- | :--- |
| `Lv 1–3` | **Pemula Ceria** | 🌱 |
| `Lv 4–6` | **Penjelajah Cerdas** | 🧭 |
| `Lv 7–9` | **Juara Logika** | 🏆 |
| `Lv 10+` | **Bintang Jenius** | ⭐ |

---

## 2. Perubahan Backend & Database (SQLite)

1. **Tabel Baru `exp_events` (Ledger) & `user_level_progress`:**
   * `exp_events (id, user_id, source, amount, session_id, created_at)`
   * `user_level_progress (user_id, category, level, best_score, stars, attempts)`
2. **Update `GET /api/v1/progress`:**
   * Mengembalikan `levels` (0–10 per kategori) sekaligus objek `profile` (`totalExp`, `profileLevel`, `tier`, `nextLevelExp`).
3. **Update `POST /api/v1/tests/submit` (dengan `idempotencyKey`):**
   * Menghitung `gainedExp` & `stars` dalam satu transaksi, lalu mengembalikan `gainedExp`, `stars`, `profileLevel`, `tier`, `leveledUpProfile`, `tierChanged`, dan `previousTier`.

---

## 3. Peningkatan Desain UI/UX (Web Simulator & Android)

1. **Profile Header Card (Beranda):**
   * Kartu gradien ceria di bagian atas beranda yang menampilkan Avatar, Nama, Badge Tier (`🌱 Pemula Ceria`), Level Profil, dan **EXP Progress Bar**.
2. **Kartu Kategori Lebih Hidup:**
   * Warna aksen berbeda untuk tiap kategori tes, sudut membulat (`20px`/`20dp`), bayangan lembut, dan tombol responsif.
3. **Layar Hasil:**
   * Menampilkan perolehan `+EXP` secara visual dan notifikasi khusus jika anak berhasil naik **Level Profil** atau **Tier**.
