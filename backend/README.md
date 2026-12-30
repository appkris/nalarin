# Nalarin Backend

Backend REST API untuk aplikasi **Nalarin** (latihan kognitif, ketelitian, gambar proyektif, dan situasional adaptif untuk jenjang SD hingga Kuliah & Kerja).

## Fitur Utama
- **Autentikasi & Profil**: Sesi token 32-byte (hash SHA-256), onboarding bertahap, saran jenjang otomatis, dan jeda ganti tahap 30 hari.
- **Generator Soal Deterministik**: 5 jenjang (`SD`, `SMP`, `SMA`, `KULIAH`, `KERJA`) × 4 kategori (`COGNITIVE`, `ACCURACY`, `PROJECTIVE`, `SITUATIONAL`) × 11 level (`0`–`10`), lengkap dengan pembahasan (`explanation`).
- **Gamification & Analitik**: Sistem EXP progresif, bintang (1–3), tier, *Daily Streak*, riwayat sesi, waktu jawab (`responseTimeMs`), dan *Review Mode*.
- **Penyimpanan Lokal Ringan**: Menggunakan `node:sqlite` (Node.js 22+) dengan mode WAL tanpa ketergantungan database eksternal.

## Persyaratan
- **Node.js 22.x atau lebih baru** (untuk modul built-in `node:sqlite`).

## Menjalankan Secara Lokal
```bash
npm install
npm run build
npm start
```
Server berjalan di `http://localhost:3000` (cek `GET /health`).
Untuk menguji soal di browser saat development (ketika `NODE_ENV !== 'production'`), buka:
- `http://localhost:3000/dev.html` (Dev Question Inspector)

## Menjalankan Test
```bash
npm run build
npm test
```
Test suite saat ini mencakup **48 automated tests** (32 baseline regression tests + 12 Adaptive Engine unit tests + Progression, Admin Config, dan Live MySQL/MariaDB Migration & Rollback tests).

## Migrasi Database MySQL (ADR-004 Phase 1)
Pastikan variabel environment `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, dan `MYSQL_DATABASE` telah diisi pada `.env` (kompatibel dengan MySQL 5.7+ / 8.0+ dan MariaDB 10.4+), lalu jalankan:
```bash
# Menjalankan migrasi UP + idempotent seeding (5 Tier, 55 Level, 7 Kategori, D1-D4)
npm run migrate:mysql

# Rollback aman hanya tabel-tabel baru Phase 1 (tanpa menghapus users / exp_events existing)
npm run migrate:mysql:rollback
```

## Konfigurasi Environment
Salin `.env.example` menjadi `.env` (jangan commit `.env` ke GitHub):
- `PORT` — Port HTTP server (default: `3000`).
- `CORS_ORIGIN` — Daftar domain yang diizinkan (pisahkan koma, kosongkan untuk mengizinkan semua).
- `DB_PATH` — Lokasi file SQLite (default: `./data/appvkotest.db`).
- `NODE_ENV` — Set `production` di server hosting agar endpoint `/api/dev/preview` otomatis nonaktif.

---

## Panduan Deploy & CI/CD ke Hostinger (Tanpa SSH)

Pipeline sudah disiapkan di `.github/workflows/ci-deploy.yml` untuk berjalan otomatis setiap kali ada `push` ke branch `main`.

### Opsi A (Direkomendasikan): Hostinger Node.js Web App + Git + Webhook
1. Buka **Hostinger hPanel** → menu **Websites** → pilih domain → **Node.js** (atau **Git**).
2. Hubungkan repository GitHub `https://github.com/appkris/nalarin.git` pada branch `main`.
3. Atur konfigurasi aplikasi Node.js di hPanel:
   - **Node.js Version**: `22.x` (atau terbaru yang tersedia).
   - **Build Command**: `npm ci && npm run build`
   - **Start Command**: `npm start`
   - **Environment Variables**:
     - `NODE_ENV=production`
     - `PORT` (sesuai port yang ditetapkan Hostinger)
4. Salin **Auto-Deployment Webhook URL** dari menu Git di hPanel Hostinger.
5. Di GitHub repository (`Settings → Secrets and variables → Actions`), tambahkan secret:
   - `HOSTINGER_WEBHOOK_URL` = URL webhook dari Hostinger.
6. Setiap kali Anda push ke `main`, GitHub Actions akan otomatis menjalankan `build` + `test` (29 test), lalu memicu Hostinger untuk menarik kode terbaru dan me-restart aplikasi tanpa perlu SSH.

### Opsi B: Deploy via FTPS (Jika Menggunakan Hosting Tanpa Integrasi Git)
1. Di GitHub Secrets, tambahkan `FTP_SERVER`, `FTP_USERNAME`, `FTP_PASSWORD`, dan `FTP_SERVER_DIR` (misal `/public_html/api/`).
2. Aktifkan langkah deploy FTP pada `.github/workflows/ci-deploy.yml` (sudah tersedia template siap pakai).
