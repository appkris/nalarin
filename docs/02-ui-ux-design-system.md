# Sistem Desain UI/UX Ramah Anak SD — AppVkoTest

## 1. Prinsip Desain Utama
* **Cognitive Load Rendah:** Maksimal 1 soal per layar dengan ilustrasi/simbol besar dan teks singkat.
* **Touch-Friendly (WCAG & Anak):** Semua tombol pilihan dan kontrol minimal `56dp` tinggi dengan jarak antar tombol minimal `12dp` agar mudah disentuh jari anak.
* **Kontras Aman (WCAG AA):** Teks gelap (`#1E293B`) di atas latar belakang terang (`#F8FAFC` / `#FFFFFF`).
* **Feedback Positif:** Tidak ada pesan "Salah/Gagal" yang keras; gunakan warna hangat dan pesan penyemangat.

---

## 2. Design Tokens (Warna & Tipografi)

| Token | Hex | Penggunaan |
| :--- | :--- | :--- |
| `PrimaryBlue` | `#2563EB` | Tombol utama (teks putih, rasio ~5.2:1 WCAG AA), progres bar |
| `SunnyYellow` | `#FBBF24` | Bintang pencapaian, ikon level aktif (gunakan teks gelap `#1E293B`) |
| `MintGreen` | `#10B981` | Status lulus / naik level (gunakan teks gelap `#1E293B`) |
| `SoftCoral` | `#FB7185` | Timer hampir habis + ikon jam (gunakan teks gelap `#1E293B`) |
| `SurfaceBg` | `#F8FAFC` | Latar belakang utama layar |
| `CardBg` | `#FFFFFF` | Kartu soal & pilihan jawaban |
| `TextPrimary` | `#1E293B` | Teks soal & judul |
| `TextMuted` | `#64748B` | Teks petunjuk & label level |

* **Tipografi:** Sans-serif bulat yang mudah dibaca anak (misal `Nunito` atau `Fredoka` / `Roboto Rounded`), ukuran soal minimal `20sp`, pilihan jawaban `18sp`.

---

## 3. Alur 5 Layar Utama
1. **Beranda (Pilih Kategori):** 4 kartu besar bergambar (*Kognitif*, *Ketelitian*, *Gambar Proyektif*, *Situasi*).
2. **Peta Level (0–10):** Jalur visual berisi node Level `0` sampai `10` (terbuka = biru/kuning, terkunci = abu-abu dengan ikon gembok).
3. **Layar Soal:**
   * *Kognitif / Situasi:* Kartu soal + 4 tombol pilihan besar.
   * *Ketelitian:* Kartu simbol + *countdown timer* visual di bagian atas.
   * *Gambar Proyektif:* *Canvas* menggambar + palet 6 warna dasar + tombol Hapus/Ulangi/Selesai.
4. **Layar Hasil & Naik Level:** Animasi bintang (1–3 bintang), skor, perolehan `+EXP`, dan tombol besar *"Lanjut Level Berikutnya"* atau *"Coba Lagi"*.
5. **Layar Profil & Pencapaian:** Menampilkan Avatar, Nama, Badge Tier, Level Profil, EXP Progress Bar, serta *Parental Gate* untuk pengaturan/istirahat.

> [!TIP]
> **Aksesibilitas Anak SD:** Sediakan tombol **Audio/TTS Bahasa Indonesia** (untuk siswa kelas 1 yang belum lancar membaca) serta **Mode Santai** (timer opsional).
