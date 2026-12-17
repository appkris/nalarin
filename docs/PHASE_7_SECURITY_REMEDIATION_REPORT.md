# Phase 7.1 — Security Remediation Report

## 1. Account Takeover Prevention (`POST /api/v1/auth/register`)
- **Temuan Awal:** `POST /api/v1/auth/register` menerima `existingUserId` dari `req.body` tanpa autentikasi, memungkinkan siapa saja menautkan email/password baru ke `userId` milik pengguna lain.
- **Root Cause:** Endpoint registrasi publik menggabungkan fungsi pembuatan akun baru dan *device-to-cloud linking*.
- **File Diubah:** `backend/src/index.ts`
- **Perubahan Implementasi:**
  - Menghapus `existingUserId` dari `POST /api/v1/auth/register`.
  - Menambahkan endpoint terautentikasi `POST /api/v1/account/link-device` dengan middleware `requireAuth` yang menggunakan `req.authUserId!` dari token perangkat yang sah.
- **Risiko Sebelum vs Sesudah:** CRITICAL (Account Takeover) -> Mitigated.
- **Kompatibilitas Phase 1–6:** Tetap kompatibel dengan skema hybrid account; klien lama yang memanggil `/auth/register` tetap dapat membuat akun cloud baru.

## 2. Admin Privilege Escalation & Fallback Key
- **Temuan Awal:** Endpoint admin CMS dan audit log membaca role dari header `X-Admin-Role` yang dikendalikan klien, dan `resolveAdminRole()` men-default ke `SUPER_ADMIN`. Selain itu, `requireAdmin` memiliki fallback `'dev-admin-key'` saat `NODE_ENV !== 'production'`.
- **Root Cause:** Otorisasi RBAC mempercayai header klien dan secret default.
- **File Diubah:** `backend/src/index.ts`, `backend/src/domain/phase6-admin-service.ts`
- **Perubahan Implementasi:**
  - Menghapus fallback `'dev-admin-key'` di `requireAdmin`; server fail-closed (`503 ADMIN_DISABLED`) jika `ADMIN_KEY` belum dikonfigurasi.
  - Menentukan `req.adminRole` di sisi server melalui `getServerAdminRole()` (`process.env.ADMIN_ROLE`, default *least privilege* `'ANALYST'`).
  - Mengubah default `resolveAdminRole()` menjadi `'ANALYST'`.
- **Risiko Sebelum vs Sesudah:** CRITICAL (Privilege Escalation) -> Mitigated.

## 3. Upload Validation (`POST /api/v1/projective/drawing`)
- **Temuan Awal:** Parameter `level` dari `req.body` langsung disisipkan ke nama file tanpa validasi integer atau pembatasan path.
- **File Diubah:** `backend/src/index.ts`
- **Perubahan Implementasi:** Validasi `level` sebagai integer `0..10`, sanitasi `authUserId`, verifikasi `path.resolve(filePath).startsWith(uploadsDir + path.sep)`, dan batas ukuran file 2MB.

## 4. Status Pengujian
- Sesuai aturan Phase 7, comprehensive test suite ditunda hingga tahap final validation.
