# Product Requirement Document (PRD)

## Platform Latihan Kognitif dan Persiapan Psikotes Android

**Status:** Draft baseline untuk implementasi\
**Versi dokumen:** 1.0\
**Tanggal:** 11 Desember 2026\
**Target platform:** Android-first\
**Target audiens:** Mixed audience (anak sekolah, remaja, mahasiswa, dan
pekerja)\
**Model akun:** Hybrid (local-first dengan opsi cloud account dan
sinkronisasi)\
**Model progresi:** Adaptive progression pada jalur Tier/Level
berurutan\
**Nama produk:** Working title --- belum ditetapkan

------------------------------------------------------------------------

# 0. Instruksi untuk Coding Agent

Dokumen ini adalah sumber acuan produk dan teknis untuk implementasi.
Jangan langsung melakukan rewrite atau mengubah seluruh project sebelum
melakukan audit terhadap repository yang tersedia.

## 0.1 Aturan kerja

1.  Audit struktur project, teknologi, dependency, arsitektur, database,
    navigation, dan fitur yang sudah ada.
2.  Pertahankan implementasi yang masih sesuai. Jangan melakukan rewrite
    hanya demi menyesuaikan preferensi arsitektur.
3.  Identifikasi perbedaan antara kondisi project aktual dan rancangan
    dokumen ini.
4.  Buat rencana migrasi bertahap sebelum mengubah schema atau alur
    data.
5.  Implementasikan per fase dalam perubahan kecil yang dapat diuji.
6.  Jangan menghapus data lokal atau melakukan destructive migration
    tanpa strategi backup/migrasi dan persetujuan eksplisit.
7.  Jangan menambahkan SDK analytics, advertising, crash reporting,
    social, atau AI pihak ketiga tanpa evaluasi privasi, target audiens,
    dan persetujuan pemilik produk.
8.  Jangan mengklaim aplikasi mengukur IQ, mendiagnosis kondisi
    psikologis, atau menentukan kelayakan kerja.
9.  Jangan mempercayai skor, XP, waktu, atau status progres yang dikirim
    client sebagai sumber kebenaran untuk kompetisi/cloud.
10. Setiap fitur harus memiliki unit test atau integration test yang
    sesuai.

## 0.2 Deliverables agent

Pada tahap audit, hasilkan: - `PROJECT_AUDIT.md` -
`IMPLEMENTATION_GAP_ANALYSIS.md` - `PROPOSED_MIGRATION_PLAN.md`

Pada tahap implementasi, perbarui: - Dokumentasi arsitektur dan
keputusan teknis (ADR). - Database schema/migrations. - API
contract/OpenAPI jika backend tersedia. - Test suite. - README setup dan
cara menjalankan project.

## 0.3 Prioritas keputusan

Jika terdapat konflik: 1. Keselamatan pengguna, privasi, keamanan, dan
kepatuhan hukum. 2. Data integrity dan konsistensi progres. 3. Perilaku
produk yang didefinisikan PRD. 4. Arsitektur yang mudah dirawat. 5.
Preferensi implementasi atau optimasi tambahan.

------------------------------------------------------------------------

# 1. Ringkasan Produk

## 1.1 Product vision

Membangun platform latihan kognitif dan persiapan psikotes yang mudah
diakses, menarik, bertahap, dan dapat digunakan oleh berbagai kelompok
usia. Pengguna berlatih melalui soal interaktif, menerima pembahasan,
dan melihat perkembangan performa latihan pada beberapa kategori
kemampuan.

Aplikasi menggabungkan: - Latihan kognitif. - Bank soal psikotes
dasar. - Gamifikasi. - Adaptive difficulty. - Statistik performa
latihan. - Penyimpanan local-first. - Sinkronisasi cloud opsional.

## 1.2 Positioning

**Aplikasi latihan kognitif dan persiapan psikotes**, bukan alat
diagnosis atau asesmen psikologi klinis.

Deskripsi produk: \> Aplikasi Android untuk melatih penalaran numerik,
verbal, logika, visual-spasial, konsentrasi, dan pemecahan masalah
melalui latihan interaktif dengan tingkat kesulitan yang menyesuaikan
performa pengguna.

## 1.3 Tujuan produk

  -----------------------------------------------------------------------
  Tujuan                              Indikator
  ----------------------------------- -----------------------------------
  Engagement                          Pengguna kembali berlatih secara
                                      sukarela

  Learning practice                   Performa latihan dapat dipantau
                                      dari waktu ke waktu

  Progression                         Pengguna memiliki jalur
                                      perkembangan Tier dan Level

  Accessibility                       Pengalaman dapat digunakan berbagai
                                      kelompok usia

  Reliability                         Attempt dan progres tidak hilang
                                      ketika aplikasi tertutup

  Portability                         Pengguna dapat menghubungkan akun
                                      dan menyinkronkan progres

  Content quality                     Soal memiliki kategori, tingkat
                                      kesulitan, jawaban, dan pembahasan
  -----------------------------------------------------------------------

## 1.4 Non-goals

Versi awal tidak boleh: - Mengklaim menghasilkan skor IQ yang valid. -
Memberikan diagnosis psikologis. - Menilai kepribadian atau kondisi
klinis. - Menentukan kelayakan seseorang diterima bekerja. -
Menggantikan asesmen oleh psikolog. - Mengklaim hasil game sebagai
pengukuran psikometri tervalidasi. - Menyediakan komunikasi bebas
antarpengguna. - Mengumpulkan data pribadi yang tidak dibutuhkan.

------------------------------------------------------------------------

# 2. Target Pengguna dan Prinsip Produk

## 2.1 Target audiens

Produk memiliki mixed audience: - Anak sekolah. - Remaja. - Mahasiswa. -
Pekerja/pencari kerja.

Tidak ada pertanyaan jenjang pendidikan atau placement test wajib pada
onboarding awal. Semua pengguna memulai dari jalur awal, tetapi
kesulitan soal dapat menyesuaikan performa.

**Penting:** tidak mengumpulkan tanggal lahir bukan berarti aplikasi
otomatis bebas dari kewajiban perlindungan anak. Target audiens,
pemrosesan data, SDK, konten, dan mekanisme persetujuan harus ditinjau
sebelum publikasi.

## 2.2 Prinsip desain

1.  Universal progression: semua pengguna memiliki jalur awal yang sama.
2.  Adaptive difficulty: variasi kesulitan menyesuaikan performa.
3.  Skill-based insight: kategori kemampuan dilaporkan terpisah.
4.  Non-patronizing UI: visual modern dan netral, bukan kekanak-kanakan.
5.  Privacy by design: minimisasi data dan default privasi yang ketat.
6.  Local-first: latihan inti tetap berjalan offline.
7.  Explainable adaptation: alasan perubahan kesulitan dapat dijelaskan.
8.  No false psychometric claims: hasil disebut skor/performa latihan.

## 2.3 Prinsip pengalaman lintas usia

-   Gunakan bahasa sederhana dan tidak merendahkan.
-   Gunakan visual netral-modern.
-   Hindari label jenjang sekolah pada navigasi utama.
-   Jangan menyebut Tier sebagai ukuran kecerdasan atau nilai seseorang.
-   Sediakan pengaturan ukuran teks, kontras, dan aksesibilitas.
-   Hindari elemen sosial terbuka pada versi awal.

------------------------------------------------------------------------

# 3. Struktur Produk dan Navigasi

## 3.1 Navigasi utama

Rekomendasi lima menu: 1. **Home** --- lanjutkan latihan dan peta
progres. 2. **Practice** --- latihan berdasarkan kategori. 3.
**Challenge** --- boss exam dan tantangan terjadwal. 4. **Progress** ---
statistik, hasil, dan riwayat. 5. **Profile** --- profil, akun,
sinkronisasi, privasi, pengaturan.

Jangan membuat Home terlalu padat. Prioritaskan: - Continue Learning. -
Level aktif. - Ringkasan progres. - Rekomendasi latihan berikutnya.

## 3.2 User journey utama

1.  Splash screen.
2.  Welcome/onboarding.
3.  Pilih avatar dan nickname (atau lanjut sebagai profil lokal).
4.  Informasi singkat tentang privasi dan penyimpanan lokal.
5.  Home/Mastery Map.
6.  Mulai level atau latihan kategori.
7.  Mengerjakan soal.
8.  Hasil dan pembahasan.
9.  Attempt dan progres disimpan ke Room.
10. Sync worker mengirim data ketika akun cloud terhubung dan jaringan
    tersedia.

## 3.3 Account journey

### Local mode

-   Aplikasi membuat `local_profile_id` UUID.
-   Profil dan progres disimpan di Room.
-   Pengguna dapat bermain offline.
-   Aplikasi menjelaskan bahwa progres hanya tersimpan pada perangkat
    sampai cloud linking dilakukan.
-   Sediakan export/backup lokal jika layak dan aman.

### Cloud mode

-   Pengguna membuat atau masuk ke akun cloud.
-   Proses linking harus memverifikasi kepemilikan akun cloud.
-   Local profile dihubungkan dengan cloud user.
-   Sync dilakukan secara idempotent.
-   Konflik data ditangani berdasarkan jenis data, bukan sekadar
    timestamp.

### Account recovery

-   Recovery code/token harus memiliki entropy kriptografis yang
    memadai.
-   Jangan menyimpan recovery secret dalam plaintext.
-   Tampilkan secret hanya saat pembuatan dan minta pengguna
    menyimpannya dengan aman.
-   Sediakan mekanisme revoke/rotate.
-   Jangan menjadikan nickname sebagai bukti kepemilikan akun.
-   Untuk akun anak, alur pemulihan dan pengelolaan akun harus sesuai
    kebijakan perlindungan anak.

------------------------------------------------------------------------

# 4. Fitur Fungsional

## 4.1 User & Account Management

### Requirements

-   Membuat profil lokal.
-   Memilih avatar bawaan.
-   Mengatur nickname.
-   Melihat status local/cloud.
-   Menghubungkan akun cloud.
-   Sinkronisasi progres.
-   Memutuskan perangkat atau sesi jika didukung.
-   Mengajukan penghapusan akun/data.
-   Menampilkan kebijakan privasi dan ketentuan penggunaan.

### Acceptance criteria

-   Pengguna dapat memulai latihan tanpa akun cloud.
-   Profil lokal memiliki UUID unik.
-   Progres lokal tetap tersedia setelah aplikasi ditutup/dibuka
    kembali.
-   Pengguna memahami bahwa progres lokal belum dicadangkan ke cloud.
-   Linking tidak menyebabkan duplikasi profil atau attempt.
-   Penghapusan cloud account menghapus atau menganonimkan data sesuai
    kebijakan retensi yang ditetapkan.

## 4.2 Cognitive Training Engine

### Kategori latihan

  Kategori              Contoh materi
  --------------------- ---------------------------------------------
  Numerical Reasoning   Deret angka, aritmetika, perbandingan
  Logical Reasoning     Silogisme, hubungan logis, deduksi
  Verbal Reasoning      Sinonim, antonim, analogi, pemahaman
  Abstract Reasoning    Pola gambar, matriks, klasifikasi
  Spatial Reasoning     Rotasi objek, orientasi, visualisasi
  Concentration         Pencarian simbol, ketelitian, fokus
  Problem Solving       Analisis informasi dan penyelesaian masalah

### Metadata minimum setiap soal

-   `id` UUID.
-   `category_id`.
-   `subcategory_id` nullable.
-   `difficulty` (D1--D4).
-   `question_type`.
-   `prompt`/content.
-   `options` jika pilihan ganda.
-   `correct_answer` atau answer key.
-   `explanation`.
-   `estimated_time_seconds`.
-   `content_version`.
-   `status` (draft/review/published/archived).
-   `created_at`, `updated_at`.

### Best practice konten

-   Pisahkan data soal dari struktur level.
-   Simpan media soal dengan referensi asset, bukan blob besar di tabel
    utama.
-   Validasi bahwa soal memiliki jawaban dan pembahasan.
-   Gunakan versioning agar perubahan soal tidak merusak histori
    attempt.
-   Jangan mengubah jawaban benar pada versi soal yang sudah pernah
    dikerjakan tanpa membuat versi baru.
-   Sediakan preview dan proses review sebelum publish.
-   Hindari soal yang ambigu, bias, atau bergantung pada pengetahuan
    budaya yang tidak relevan.
-   Pastikan hak penggunaan gambar dan materi soal jelas.

## 4.3 Question Session / Attempt

Satu attempt adalah satu sesi latihan yang memiliki: - `attempt_id`
UUID. - `profile_id`/`user_id`. - `level_id` atau `practice_mode`. -
`question_set_version`. - Waktu mulai dan selesai. - Status:
`in_progress`, `completed`, `abandoned`, `expired`. - Jawaban per
soal. - Skor latihan. - Statistik waktu. - Versi algoritma adaptif.

### Rules

-   Simpan attempt dan jawaban secara lokal segera setelah perubahan
    penting.
-   Jangan menunggu seluruh sesi selesai untuk menyimpan semua jawaban.
-   Gunakan transaksi database untuk perubahan yang harus konsisten.
-   Attempt yang sudah completed tidak boleh diubah oleh operasi normal.
-   Retry request harus idempotent.
-   Simpan timestamp UTC; tampilkan sesuai zona waktu perangkat.
-   Bedakan jawaban salah, dilewati, timeout, dan tidak terkirim.

## 4.4 Result & Explanation

Hasil sesi menampilkan: - Jumlah soal. - Jumlah benar/salah/dilewati. -
Practice accuracy. - Total dan rata-rata waktu. - XP dan stars. -
Pembahasan soal. - Kategori yang dilatih. - Rekomendasi latihan
selanjutnya.

Jangan menampilkan diagnosis, IQ, atau label kemampuan permanen. Hindari
menyimpulkan kecerdasan dari satu sesi.

------------------------------------------------------------------------

# 5. Adaptive Progression Engine

## 5.1 Prinsip

Gunakan **Fixed Tier Structure + Adaptive Question Difficulty**.

-   Tier dan urutan level tetap.
-   Pengguna memulai dari Tier 1, Level 1.
-   Soal dalam level dapat memiliki variasi difficulty.
-   Engine memilih difficulty berdasarkan performa yang cukup
    representatif.
-   Pengguna tetap harus memenuhi syarat kelulusan level.
-   Tidak ada auto-skip tier.
-   Pengguna dapat mengulang atau melakukan remedial.

Untuk MVP, gunakan rule-based engine. Jangan mulai dengan machine
learning.

## 5.2 Struktur Tier

Target awal 55 level:

  ------------------------------------------------------------------------------
  Tier             Nama                             Level Fokus
  ---------------- ---------------- --------------------- ----------------------
  1                Foundation                       1--10 Pola dan kemampuan
                                                          dasar

  2                Exploration                     11--20 Hubungan pola dan
                                                          klasifikasi

  3                Analytical                      21--30 Penalaran
                                                          numerik/verbal/logis

  4                Strategic                       31--42 Analisis dan pemecahan
                                                          masalah

  5                Professional                    43--55 Penalaran kompleks dan
                                                          kombinasi kemampuan
  ------------------------------------------------------------------------------

Jumlah level per Tier dapat berubah melalui konfigurasi, tetapi
perubahan struktur harus versioned dan tidak boleh merusak progres
historis.

## 5.3 Difficulty

  Kode   Nama                Deskripsi
  ------ ------------------- -----------------------------------
  D1     Basic               Konsep sederhana dan langsung
  D2     Easy-Intermediate   Membutuhkan satu atau dua langkah
  D3     Intermediate        Kombinasi konsep dan penalaran
  D4     Advanced            Penalaran lebih kompleks

Difficulty adalah atribut konten, bukan ukuran kecerdasan pengguna.

## 5.4 Data yang digunakan engine

Minimum: - Akurasi pada window jawaban terakhir. - Jumlah jawaban dalam
window. - Difficulty saat ini. - Kategori. - Riwayat exposure soal. -
Status validitas attempt. - Versi algoritma.

Waktu pengerjaan dapat digunakan sebagai sinyal sekunder. Jangan membuat
speed menjadi faktor utama karena waktu dipengaruhi perangkat,
aksesibilitas, usia, dan kondisi pengguna.

## 5.5 Formula dasar

Akurasi:

`accuracy = correct_answers / eligible_answered_questions`

Gunakan hanya jawaban yang valid dan telah dijawab. Tentukan dengan
jelas perlakuan timeout dan skipped.

Contoh kebijakan awal (harus dikonfigurasi dan diuji): - Minimum sample:
10 jawaban valid pada kategori/window yang relevan. - Akurasi \>= 90%:
pertimbangkan naik satu tingkat. - Akurasi 70--89%: pertahankan. -
Akurasi \< 70%: remedial atau turun satu tingkat. - Perubahan maksimal
satu tingkat per evaluasi. - Jangan adaptasi jika jumlah sampel belum
cukup. - Gunakan cooldown atau hysteresis agar difficulty tidak
naik-turun terlalu sering.

Angka ini adalah baseline eksperimen, bukan standar psikometri.

## 5.6 Pseudocode adaptasi

``` text
function evaluateDifficulty(stats, currentDifficulty):
    if stats.validAnswers < MIN_SAMPLE:
        return currentDifficulty

    accuracy = stats.correct / stats.answered

    if accuracy >= UPPER_THRESHOLD:
        return min(currentDifficulty + 1, MAX_DIFFICULTY)

    if accuracy < LOWER_THRESHOLD:
        return max(currentDifficulty - 1, MIN_DIFFICULTY)

    return currentDifficulty
```

Implementasi produksi harus menambahkan: - Kategori yang tepat. - Window
sampel. - Exposure control. - Versi algoritma. - Hysteresis/cooldown. -
Penanganan data invalid. - Test untuk boundary conditions.

## 5.7 Level completion

Setiap level memiliki konfigurasi: - Jumlah soal wajib. - Kategori yang
diuji. - Difficulty minimum/maksimum. - Minimum accuracy. - Batas waktu
jika diperlukan. - Jumlah attempt atau aturan retry. - Reward. - Apakah
level merupakan boss exam.

Contoh: - Level awal: 10 soal, minimum accuracy 70%, tanpa timer
wajib. - Level menengah: 12--15 soal, minimum accuracy sesuai
konfigurasi. - Boss exam: kombinasi kategori, jumlah soal dan aturan
khusus.

Jangan hardcode syarat level dalam UI. Simpan sebagai konfigurasi yang
memiliki versi.

## 5.8 Fairness dan kualitas adaptasi

-   Semua pengguna memulai jalur yang sama, tetapi tidak selalu mendapat
    urutan soal yang identik.
-   Jangan menyatakan leaderboard sepenuhnya adil hanya karena semua
    mulai dari Level 1.
-   Pisahkan mode latihan dan mode kompetitif.
-   Untuk mode kompetitif, gunakan soal dan penilaian yang dapat
    divalidasi server.
-   Catat versi algoritma dan konten.
-   Jangan bandingkan skor dari versi soal/algoritma berbeda tanpa
    normalisasi yang tervalidasi.

------------------------------------------------------------------------

# 6. Gamification

## 6.1 XP

XP adalah reward aktivitas, bukan skor kemampuan.

Aturan: - XP diberikan untuk event yang sah. - XP tidak boleh diberikan
dua kali akibat retry request. - XP cloud dihitung atau diverifikasi
server. - Buat ledger/event reward agar audit dan koreksi memungkinkan.

## 6.2 Stars

Stars adalah reward penyelesaian level berdasarkan konfigurasi,
misalnya: - Akurasi. - Konsistensi. - Efisiensi waktu sebagai faktor
kecil jika relevan.

Jangan menjadikan kecepatan sebagai faktor dominan.

## 6.3 Streak

-   Tentukan definisi aktivitas harian secara eksplisit.
-   Gunakan zona waktu yang tepat.
-   Hindari menghukum pengguna secara berlebihan karena jeda.
-   Pertimbangkan perlindungan pengguna anak dan desain yang tidak
    manipulatif.
-   Jangan memakai notifikasi yang menekan atau menimbulkan rasa
    bersalah.

## 6.4 Achievement

Contoh: - First Session. - First Level Completed. - Five Sessions
Completed. - Accuracy Milestone. - Category Explorer.

## 6.5 Boss Exam

-   Ditempatkan di akhir Tier.
-   Menggabungkan beberapa kategori.
-   Memiliki aturan dan durasi yang jelas.
-   Menampilkan pembahasan setelah ujian.
-   Tidak mengklaim hasil sebagai asesmen profesional.

------------------------------------------------------------------------

# 7. Analytics untuk Pengguna

Tampilkan: - Total sesi latihan. - Total soal dijawab. - Practice
accuracy. - Rata-rata waktu. - Perkembangan per kategori. - Riwayat
sesi. - Kategori yang sering dilatih. - Rekomendasi latihan.

Contoh kategori: - Numerical. - Logical. - Verbal. - Spatial. -
Concentration. - Abstract.

Gunakan label "Practice Performance" atau "Latihan", bukan "IQ Score",
"Kecerdasan", atau diagnosis. Angka yang ditampilkan harus disertai
konteks jumlah sampel dan periode pengukuran.

------------------------------------------------------------------------

# 8. Leaderboard dan Fitur Sosial

Leaderboard bukan kebutuhan MVP.

Jika ditambahkan: - Gunakan nickname/pseudonym. - Jangan tampilkan nama
asli, email, nomor telepon, atau lokasi. - Jangan menyediakan chat bebas
pada versi awal. - Terapkan rate limit dan deteksi anomali. - Validasi
attempt di server. - Pisahkan leaderboard progres, accuracy, weekly
challenge, dan consistency. - Jangan mengklaim ranking sebagai ranking
kecerdasan. - Evaluasi khusus perlindungan anak dan kebijakan Families.

------------------------------------------------------------------------

# 9. Arsitektur Android

## 9.1 Stack yang direkomendasikan

  Area                   Teknologi
  ---------------------- -----------------------------------
  Language               Kotlin
  UI                     Jetpack Compose
  Architecture           MVVM + prinsip Clean Architecture
  Local DB               Room
  Preferences            DataStore
  Background work        WorkManager
  Networking             Retrofit + OkHttp
  Serialization          Kotlin Serialization
  Dependency Injection   Hilt
  Async/state            Coroutines + Flow

Jika project yang ada menggunakan stack lain atau sebagian teknologi
berbeda, agent wajib melakukan audit dan menyampaikan alasan sebelum
migrasi.

## 9.2 Layering

### Presentation

-   Compose screens.
-   UI state.
-   ViewModel.
-   Navigation.
-   UI components.

### Domain

-   Entities.
-   Repository interfaces.
-   Use cases.
-   Adaptive engine rules.
-   Completion rules.
-   Domain validation.

### Data

-   Room entities/DAO.
-   API services/DTO.
-   Repository implementations.
-   Mappers.
-   Sync queue.
-   DataStore.

Hindari business logic di Composable. Composable hanya menampilkan state
dan mengirim intent/event ke ViewModel.

## 9.3 Struktur package contoh

``` text
app/
  core/
    common/
    designsystem/
    navigation/
    database/
    network/
    security/
    sync/
  feature/
    onboarding/
    profile/
    home/
    practice/
    question/
    result/
    progression/
    challenge/
    analytics/
    settings/
  domain/
    model/
    repository/
    usecase/
    adaptive/
  data/
    local/
    remote/
    repository/
    mapper/
```

Struktur ini adalah contoh. Jangan memecah menjadi banyak Gradle module
sebelum ada kebutuhan build, ownership, atau isolasi yang jelas.

## 9.4 State management

-   Gunakan immutable UI state.
-   Gunakan `StateFlow` untuk state yang diamati UI.
-   Tangani loading, success, empty, dan error.
-   Hindari state duplikat di beberapa ViewModel.
-   Repository menjadi sumber data untuk UI.
-   Hindari menyimpan nilai turunan yang dapat dihitung dari sumber data
    utama kecuali ada alasan performa.

------------------------------------------------------------------------

# 10. Local-First dan Sinkronisasi Hybrid

## 10.1 Prinsip

Room adalah sumber data operasional untuk pengalaman lokal. Pengguna
dapat berlatih tanpa internet.

Ketika akun cloud terhubung: - Local changes masuk outbox. - Worker
mengirim operasi ke server. - Server memproses secara idempotent. -
Server mengirim hasil/versi terbaru. - Client memperbarui status sync. -
Konflik ditangani sesuai tipe data.

## 10.2 Local data model minimum

-   `local_profiles`
-   `local_progress`
-   `local_attempts`
-   `local_answers`
-   `local_skill_stats`
-   `sync_outbox`
-   `content_cache`
-   `schema_metadata`

Semua record lintas perangkat yang perlu disinkronkan sebaiknya memiliki
UUID.

## 10.3 Outbox pattern

Setiap perubahan yang perlu dikirim disimpan sebagai event/outbox record
dalam transaksi yang sama dengan perubahan domain terkait.

Kolom contoh: - `event_id` UUID. - `aggregate_type`. - `aggregate_id`. -
`event_type`. - `payload`. - `created_at`. - `attempt_count`. -
`last_error`. - `sync_status`.

Jangan menghapus event sebelum server mengonfirmasi penerimaan.

## 10.4 Idempotency

Setiap operasi sync memiliki `event_id` atau idempotency key yang unik.
Server menyimpan hasil pemrosesan key tersebut sehingga retry tidak
membuat duplikasi.

## 10.5 Conflict resolution

Jangan memakai satu aturan global untuk seluruh data.

  Data              Strategi
  ----------------- --------------------------------------------------
  Attempt/jawaban   Immutable event, dedup berdasarkan UUID
  XP/reward         Ledger server-side, idempotent
  Progress          Derived dari attempt yang tervalidasi
  Profile field     Versioning atau last-write-wins untuk field aman
  Account linking   Proses eksplisit dan verifikasi kepemilikan
  Content           Server version/content version

## 10.6 Offline content

-   Cache soal yang dibutuhkan untuk level aktif.
-   Tandai content version.
-   Jika soal berubah, jangan mengubah attempt yang sedang berlangsung.
-   Pastikan jawaban dan pembahasan yang tersedia offline sesuai versi
    konten.
-   Tentukan batas ukuran cache dan kebijakan pembersihan.
-   Untuk mode kompetitif, pertimbangkan pengambilan soal dan validasi
    server agar answer key tidak mudah diekstrak.

## 10.7 WorkManager

Gunakan WorkManager untuk: - Sync outbox. - Refresh content. - Backup
metadata. - Retry operasi jaringan.

Gunakan constraints jaringan dan exponential backoff. Jangan menjalankan
sync agresif atau timer background yang tidak diperlukan.

------------------------------------------------------------------------

# 11. Backend Architecture

## 11.1 Rekomendasi

Gunakan **Laravel modular monolith + PostgreSQL** untuk MVP.

Tidak perlu microservices pada tahap awal.

Komponen: - REST API. - Authentication. - Profile/account linking. -
Content/question service. - Attempt service. - Progression service. -
Adaptive configuration. - Sync service. - Analytics. - Admin web. -
Queue worker bila diperlukan.

Redis bersifat opsional, ditambahkan jika ada kebutuhan caching, rate
limiting terdistribusi, atau queue throughput.

## 11.2 Domain/module boundaries

-   Identity & Account.
-   Profile & Device.
-   Content Management.
-   Practice & Attempt.
-   Progression.
-   Adaptive Rules.
-   Gamification.
-   Analytics.
-   Sync.
-   Administration.
-   Privacy & Account Deletion.

## 11.3 Backend security

-   HTTPS wajib.
-   Password di-hash menggunakan algoritma yang sesuai framework.
-   Token disimpan aman di Android.
-   Gunakan token expiry/revocation yang jelas.
-   Validasi seluruh input server-side.
-   Rate limit autentikasi dan endpoint sensitif.
-   Terapkan authorization per resource.
-   Jangan expose answer key untuk mode kompetitif.
-   Jangan percaya XP, skor, duration, atau level unlock dari client.
-   Simpan audit log untuk aksi admin.
-   Lindungi endpoint penghapusan akun.
-   Jangan log token, recovery secret, jawaban sensitif, atau PII yang
    tidak perlu.

------------------------------------------------------------------------

# 12. Database Design

## 12.1 Entitas inti

  Tabel                 Tujuan
  --------------------- ---------------------------------------
  users                 Akun cloud
  user_profiles         Nickname dan avatar
  user_devices          Perangkat terkait
  tiers                 Definisi Tier
  levels                Definisi level
  categories            Kategori kemampuan
  questions             Bank soal
  question_options      Opsi jawaban
  question_versions     Versi konten soal
  level_questions       Relasi level dan soal/aturan sampling
  user_attempts         Sesi latihan
  user_answers          Jawaban per soal
  user_progress         Progres tier/level
  user_skill_stats      Statistik per kategori
  sync_events           Idempotency dan sync tracking
  reward_ledger         XP/reward yang diberikan
  achievements          Master achievement
  user_achievements     Achievement pengguna
  daily_challenges      Definisi tantangan
  leaderboard_entries   Data leaderboard jika fitur aktif
  audit_logs            Jejak aksi administratif
  deletion_requests     Status penghapusan akun/data

## 12.2 Aturan database

-   Gunakan UUID untuk entitas lintas perangkat.
-   Gunakan foreign key dan unique constraints.
-   Tambahkan index berdasarkan pola query aktual.
-   Simpan waktu dalam UTC.
-   Gunakan transaksi untuk operasi multi-tabel.
-   Hindari menyimpan data turunan yang bisa dihitung kecuali
    diperlukan.
-   Jika menyimpan agregat/cache, dokumentasikan sumber dan strategi
    rebuild.
-   Gunakan soft delete hanya jika ada alasan dan kebijakan retensi yang
    jelas.
-   Terapkan data retention dan deletion lifecycle.
-   Jangan menyimpan recovery code dalam plaintext.
-   Hindari menyimpan tanggal lahir atau data demografis yang tidak
    diperlukan.

## 12.3 Relasi konseptual

``` text
users
  ├── user_profiles
  ├── user_devices
  ├── user_progress
  ├── user_attempts
  │     └── user_answers
  ├── user_skill_stats
  ├── reward_ledger
  └── user_achievements

tiers
  └── levels
        └── level_questions
              └── questions
                    ├── question_versions
                    └── question_options

categories
  └── questions
```

## 12.4 Data adaptive

Contoh struktur konseptual:

``` json
{
  "profile_id": "uuid",
  "category_id": "numerical",
  "current_difficulty": 2,
  "valid_answers": 40,
  "accuracy_window": 0.85,
  "algorithm_version": 1,
  "evaluated_at": "2026-12-11T10:00:00Z"
}
```

Ini bukan schema final. Histori jawaban tetap menjadi sumber utama untuk
menghitung statistik; nilai agregat adalah cache yang harus dapat
dibangun ulang.

------------------------------------------------------------------------

# 13. REST API Contract

Gunakan prefix `/api/v1`.

  Method   Endpoint                      Keterangan
  -------- ----------------------------- ------------------------------
  POST     `/auth/register`              Registrasi cloud
  POST     `/auth/login`                 Login
  POST     `/auth/refresh`               Refresh token bila digunakan
  POST     `/auth/logout`                Logout/revoke
  POST     `/account/link-device`        Linking profil/perangkat
  GET      `/profile`                    Profil
  PATCH    `/profile`                    Update profil
  GET      `/tiers`                      Daftar tier
  GET      `/levels`                     Daftar level
  GET      `/content/manifest`           Versi konten
  GET      `/questions/next`             Mengambil soal sesuai aturan
  POST     `/attempts`                   Membuat attempt
  POST     `/attempts/{id}/answers`      Mengirim jawaban
  POST     `/attempts/{id}/complete`     Menyelesaikan attempt
  GET      `/progress`                   Progres
  GET      `/analytics`                  Statistik
  GET      `/achievements`               Achievement
  POST     `/sync`                       Sinkronisasi
  POST     `/account/deletion-request`   Permintaan penghapusan
  GET      `/account/deletion-status`    Status penghapusan

API harus memiliki: - Request validation. - Response envelope yang
konsisten. - Error code stabil. - Pagination untuk koleksi. -
Idempotency key untuk operasi retry. - API versioning. - OpenAPI/Swagger
documentation.

Contoh response:

``` json
{
  "data": {
    "attempt_id": "uuid",
    "status": "in_progress"
  },
  "meta": {
    "request_id": "uuid"
  }
}
```

Jangan menganggap contoh ini sebagai kontrak final tanpa menyesuaikan
kebutuhan backend yang ada.

------------------------------------------------------------------------

# 14. Admin Dashboard

## 14.1 Modul

1.  Overview.
2.  Tier & Level Management.
3.  Question Bank.
4.  Adaptive Engine Configuration.
5.  User Management.
6.  Analytics.
7.  Role & Permission.
8.  Audit Log.
9.  Privacy/Data Deletion Management.

## 14.2 Overview metrics

-   Total registered accounts.
-   Daily Active Users.
-   Monthly Active Users.
-   Total practice sessions.
-   Session completion rate.
-   Average practice accuracy.
-   Drop-off per level.
-   Popular categories.
-   Question performance.

Gunakan definisi metrik yang konsisten. DAU/MAU harus memiliki definisi
event dan zona waktu yang jelas.

## 14.3 Question management

Admin dapat: - Membuat/mengedit soal. - Mengatur kategori dan
difficulty. - Menambahkan opsi dan jawaban. - Menambahkan pembahasan. -
Upload asset. - Preview soal. - Menyimpan draft. - Mengirim untuk
review. - Publish/archive. - Melihat versi sebelumnya.

Sediakan validasi sebelum publish: - Prompt tidak kosong. - Opsi lengkap
jika pilihan ganda. - Jawaban benar valid. - Pembahasan tersedia sesuai
kebijakan konten. - Asset dapat diakses. - Kategori dan difficulty
ditetapkan.

## 14.4 Adaptive configuration

Admin dapat mengatur: - Minimum sample size. - Threshold. - Difficulty
bounds. - Cooldown/hysteresis. - Level pass criteria. - Algoritma
aktif. - Versi konfigurasi.

Setiap perubahan harus: - Memiliki audit log. - Memiliki effective
date/version. - Tidak mengubah hasil attempt historis. - Dapat
di-rollback jika diperlukan.

## 14.5 Roles

  Role              Permission
  ----------------- -------------------------------
  Super Admin       Seluruh konfigurasi dan akses
  Content Manager   Tier, level, soal, konten
  Analyst           Analytics agregat dan laporan

Terapkan least privilege. Analyst tidak otomatis dapat melihat data
identitas pengguna.

------------------------------------------------------------------------

# 15. UI/UX dan Design System

## 15.1 Prinsip visual

-   Modern, bersih, netral, ramah lintas usia.
-   Tidak terlalu kekanak-kanakan.
-   Kontras memadai.
-   Tipografi mudah dibaca.
-   Animasi singkat dan tidak menghambat.
-   Touch target nyaman (target sekitar 48dp atau lebih).
-   Mendukung ukuran font sistem.
-   Status loading/error/empty jelas.
-   Hindari warna sebagai satu-satunya penanda benar/salah.

## 15.2 Komponen UI inti

-   Profile avatar selector.
-   Mastery map.
-   Tier card.
-   Level node.
-   Question card.
-   Multiple-choice option.
-   Timer/progress indicator.
-   Result summary.
-   Explanation card.
-   Skill performance chart.
-   Sync status indicator.
-   Offline indicator.

## 15.3 Accessibility

-   Semantik dan content description.
-   Kontras warna.
-   Ukuran teks scalable.
-   Area sentuh memadai.
-   Jangan bergantung pada warna saja.
-   Hindari timer yang tidak dapat disesuaikan pada latihan
    non-kompetitif.
-   Pertimbangkan reduced motion jika relevan.

------------------------------------------------------------------------

# 16. Privacy, Safety, dan Kepatuhan

**Bagian ini wajib ditinjau sebelum release. Dokumen teknis ini bukan
nasihat hukum.**

Karena target audiens mixed dan mencakup anak: - UU PDP Indonesia,
khususnya ketentuan pemrosesan data pribadi anak, harus ditinjau. -
Ketentuan pelindungan anak dalam penyelenggaraan sistem elektronik harus
ditinjau. - Google Play Families Policy dan target audience declaration
harus ditinjau. - Semua SDK pihak ketiga harus dievaluasi. - Privacy
policy harus sesuai dengan praktik aktual. - Persetujuan orang tua/wali
harus diterapkan bila diwajibkan. - Age screening atau mekanisme
pemisahan pengalaman harus ditentukan berdasarkan target audiens dan
kebijakan platform.

## 16.1 Data minimization

Utamakan: - UUID internal. - Nickname. - Avatar bawaan. - Data progres
yang diperlukan.

Hindari jika tidak diperlukan: - Tanggal lahir. - Alamat. - Nomor
telepon. - Foto pribadi. - Kontak perangkat. - Lokasi. - Identitas
sekolah/perusahaan.

Nickname, UUID, device identifier, dan data progres tetap dapat menjadi
data pribadi jika dapat dihubungkan dengan seseorang. Jangan menyebut
aplikasi "zero-PII" tanpa penilaian menyeluruh.

## 16.2 Child safety

-   Default privacy yang ketat.
-   Tidak ada chat bebas pada MVP.
-   Tidak ada profil publik yang menampilkan identitas asli.
-   Hindari iklan personalisasi untuk anak.
-   Evaluasi semua SDK berdasarkan Families Policy.
-   Jangan menggunakan dark patterns atau tekanan streak berlebihan.
-   Sediakan mekanisme persetujuan orang tua/wali jika diperlukan.
-   Sediakan proses penghapusan data yang jelas.

## 16.3 Account deletion

Jika akun dapat dibuat: - Sediakan jalur pengajuan penghapusan dalam
aplikasi. - Sediakan jalur web yang relevan sesuai persyaratan Google
Play. - Jelaskan data yang dihapus dan data yang harus dipertahankan
berdasarkan kewajiban hukum. - Hapus atau anonimisasi data sesuai
kebijakan retensi. - Revoke token dan sesi. - Tangani backup, analytics,
dan data pihak ketiga. - Berikan status permintaan penghapusan.

## 16.4 Security checklist

-   HTTPS.
-   Token disimpan menggunakan mekanisme aman Android.
-   Jangan hardcode secret.
-   Server-side authorization.
-   Input validation.
-   Rate limiting.
-   Secure password hashing.
-   Audit log.
-   Dependency scanning.
-   Database backup dan restore test.
-   No sensitive data in logs.
-   Retention/deletion policy.
-   Secure recovery flow.

------------------------------------------------------------------------

# 17. Non-Functional Requirements

  Area              Requirement
  ----------------- ------------------------------------------
  Performance       Transisi soal dan navigasi responsif
  Offline           Core practice dapat berjalan offline
  Persistence       Jawaban tersimpan sebelum sesi selesai
  Reliability       Recovery dari process death
  Sync              Idempotent dan retry-safe
  Security          Token dan data sensitif terlindungi
  Privacy           Data minimization
  Accessibility     Font, kontras, semantics
  Maintainability   Separation of concerns dan test
  Scalability       Modular monolith dan query terindeks
  Observability     Error logging tanpa PII yang tidak perlu

Target angka performa perlu ditentukan setelah profiling perangkat
target, bukan ditetapkan tanpa pengukuran.

------------------------------------------------------------------------

# 18. Testing Strategy

## 18.1 Android unit tests

-   Adaptive engine thresholds.
-   Level completion rules.
-   Scoring.
-   XP calculation.
-   Repository behavior.
-   Sync event generation.
-   Conflict resolution.
-   Data mapping.

## 18.2 Android integration tests

-   Room persistence.
-   Migration.
-   Offline attempt.
-   Process death recovery.
-   WorkManager sync.
-   Account linking.
-   Duplicate request handling.

## 18.3 Backend tests

-   Authentication.
-   Authorization.
-   Question publication.
-   Attempt lifecycle.
-   Answer validation.
-   Idempotency.
-   Progress calculation.
-   Account deletion.
-   Admin permissions.

## 18.4 End-to-end scenarios

1.  Install baru → buat profil lokal → latihan offline.
2.  Tutup paksa aplikasi ketika attempt berlangsung → buka kembali →
    sesi pulih.
3.  Selesaikan level offline → online kembali → sync.
4.  Retry sync request → tidak ada duplikasi.
5.  Link akun cloud → progres lokal tetap utuh.
6.  Login di perangkat kedua → progres cloud dapat dipulihkan.
7.  Konflik profil → aturan resolusi berjalan.
8.  Hapus akun → data terkait diproses sesuai kebijakan.
9.  Admin publish soal versi baru → attempt lama tetap merujuk versi
    sebelumnya.

## 18.5 Content QA

-   Soal tidak ambigu.
-   Jawaban benar terverifikasi.
-   Pembahasan benar.
-   Difficulty konsisten.
-   Tidak ada duplikasi berlebihan.
-   Asset memiliki hak penggunaan.
-   Bahasa sesuai audiens.
-   Review bias dan aksesibilitas.

------------------------------------------------------------------------

# 19. Roadmap Implementasi

Estimasi untuk tim kecil: sekitar 12--18 minggu, bergantung kondisi
project existing, jumlah konten, dan kapasitas tim. Ini estimasi
perencanaan, bukan komitmen deadline.

## Phase 0 --- Audit dan keputusan teknis

**Estimasi: 1 minggu**

-   Audit repository Android.
-   Audit fitur yang sudah berjalan.
-   Audit dependency.
-   Audit data model dan state management.
-   Audit navigasi dan design system.
-   Identifikasi data migration risk.
-   Finalisasi ADR.

Deliverables: - `PROJECT_AUDIT.md` - `IMPLEMENTATION_GAP_ANALYSIS.md` -
`PROPOSED_MIGRATION_PLAN.md`

## Phase 1 --- Product & domain foundation

**Estimasi: 1 minggu**

-   Domain model.
-   Question model.
-   Attempt lifecycle.
-   Scoring rules.
-   Tier/level configuration.
-   Adaptive engine specification.
-   Privacy data map.

Deliverables: - Domain contracts. - Data model diagram. - Adaptive
algorithm tests.

## Phase 2 --- Core Android learning engine

**Estimasi: 2--3 minggu**

-   Local profile.
-   Room schema.
-   Question rendering.
-   Answer capture.
-   Attempt persistence.
-   Result screen.
-   Explanation.
-   Basic level completion.

Exit criteria: - Pengguna dapat menyelesaikan sesi offline. - Jawaban
tidak hilang saat process death. - Hasil konsisten dengan aturan
scoring.

## Phase 3 --- Adaptive progression

**Estimasi: 2--3 minggu**

-   Difficulty selection.
-   Skill statistics.
-   Minimum sample.
-   Level unlock.
-   Tier progression.
-   Boss exam dasar.
-   Algorithm versioning.

Exit criteria: - Adaptasi deterministik dan teruji. - Difficulty tidak
berubah sebelum sampel minimum. - Tidak ada level yang terbuka tanpa
memenuhi aturan.

## Phase 4 --- Backend dan hybrid sync

**Estimasi: 2--3 minggu**

-   Laravel modular monolith.
-   PostgreSQL schema.
-   Authentication.
-   Account linking.
-   Sync outbox.
-   Idempotency.
-   Conflict resolution.
-   Server-side validation.

Exit criteria: - Local-first tetap bekerja. - Retry tidak menggandakan
data. - Cloud restore berhasil pada perangkat kedua.

## Phase 5 --- Gamification

**Estimasi: 1--2 minggu**

-   XP ledger.
-   Stars.
-   Streak.
-   Achievement dasar.
-   Daily challenge jika masuk ruang lingkup MVP.

Exit criteria: - Reward tidak dapat digandakan melalui retry. - XP tidak
dianggap sebagai skor kemampuan.

## Phase 6 --- Admin dashboard

**Estimasi: 2--3 minggu**

-   Overview.
-   Question management.
-   Tier/level management.
-   Adaptive configuration.
-   User management.
-   Analytics.
-   Audit logs.
-   Role permissions.

Exit criteria: - Konten dapat dikelola tanpa update aplikasi untuk
setiap perubahan soal. - Publish workflow dan versioning berjalan.

## Phase 7 --- QA, privacy, dan release

**Estimasi: 2 minggu atau lebih**

-   Regression testing.
-   Security testing.
-   Offline/online testing.
-   Sync stress testing.
-   Content QA.
-   Privacy review.
-   Families Policy review.
-   Play Console declarations.
-   Closed testing.

Exit criteria: - Tidak ada defect kritis. - Backup/restore teruji. -
Kebijakan privasi sesuai praktik. - Target audiens dan SDK telah
ditinjau.

------------------------------------------------------------------------

# 20. MVP Scope

## Wajib MVP

-   Local profile.
-   Avatar dan nickname.
-   Room persistence.
-   Question engine.
-   Minimal satu set konten yang berkualitas untuk tiap kategori yang
    masuk MVP.
-   Attempt lifecycle.
-   Result dan explanation.
-   Adaptive difficulty rule-based.
-   Tier/level progression.
-   Basic skill analytics.
-   Hybrid account linking dan sync jika backend MVP sudah tersedia.
-   Account deletion flow untuk akun cloud.
-   Basic admin question management.

## Dapat ditunda

-   Global leaderboard.
-   Chat/social.
-   AI question generation.
-   Advanced recommendation.
-   Public profile.
-   Tournament.
-   Advanced cohort analytics.
-   Personalized learning report lanjutan.

## Catatan jumlah konten

Jangan memaksakan seluruh 55 level terisi sebelum menguji kualitas
engine. Buat pilot konten yang cukup untuk menguji: - Semua kategori
yang dipilih. - Semua difficulty. - Adaptasi naik/turun. - Remedial. -
Level completion. - Boss exam.

------------------------------------------------------------------------

# 21. Definition of Done

## Android Core

-   [ ] Profil lokal dapat dibuat.
-   [ ] Latihan dapat berjalan offline.
-   [ ] Jawaban tersimpan di Room.
-   [ ] Attempt pulih setelah aplikasi ditutup paksa.
-   [ ] Hasil dan pembahasan tampil benar.

## Adaptive Engine

-   [ ] Difficulty berubah berdasarkan aturan.
-   [ ] Minimum sample diterapkan.
-   [ ] Boundary test tersedia.
-   [ ] Level completion tervalidasi.
-   [ ] Algorithm version tersimpan.
-   [ ] Histori tidak berubah akibat konfigurasi baru.

## Cloud & Sync

-   [ ] Akun cloud dapat dihubungkan.
-   [ ] Sync idempotent.
-   [ ] Tidak ada duplikasi attempt.
-   [ ] Conflict resolution diuji.
-   [ ] Cloud restore berjalan.
-   [ ] Penghapusan akun/data diuji.

## Admin

-   [ ] Soal dapat dikelola.
-   [ ] Kategori dan difficulty dapat diatur.
-   [ ] Tier dan level dapat dikonfigurasi.
-   [ ] Role permission berfungsi.
-   [ ] Audit log tersedia.
-   [ ] Analytics memiliki definisi metrik.

## Release

-   [ ] Offline dan online regression test lulus.
-   [ ] Tidak ada kehilangan data pada skenario kritis.
-   [ ] Privacy policy tersedia.
-   [ ] Target audience ditinjau.
-   [ ] SDK pihak ketiga ditinjau.
-   [ ] Families Policy dan kewajiban hukum ditinjau.
-   [ ] Account deletion flow tersedia sesuai persyaratan.
-   [ ] Backup dan restore teruji.

------------------------------------------------------------------------

# 22. Architecture Decision Records (ADR) Awal

  -------------------------------------------------------------------------
  ADR                     Keputusan                 Alasan
  ----------------------- ------------------------- -----------------------
  ADR-001                 Android native            Integrasi native dan
                          Kotlin/Compose            maintainability

  ADR-002                 Room local-first          Offline dan persistence

  ADR-003                 Hybrid local/cloud        Pengalaman tanpa akun
                                                    wajib dan backup

  ADR-004                 Laravel modular monolith  Kompleksitas MVP lebih
                                                    rendah

  ADR-005                 PostgreSQL                Relasional dan
                                                    transaksi

  ADR-006                 Rule-based adaptive       Transparan dan mudah
                          engine                    diuji

  ADR-007                 Fixed Tier + adaptive     Jalur jelas dengan
                          difficulty                variasi kesulitan

  ADR-008                 XP terpisah dari skill    Menghindari pencampuran
                          score                     reward dan performa

  ADR-009                 Versioned                 Histori dapat diaudit
                          questions/configuration   

  ADR-010                 No public social feature  Mengurangi risiko
                          in MVP                    moderasi dan privasi
  -------------------------------------------------------------------------

Setiap ADR dapat diperbarui jika audit project atau pengujian
membuktikan keputusan lain lebih tepat. Perubahan harus disertai alasan
dan dampaknya.

------------------------------------------------------------------------

# 23. Instruksi Implementasi Bertahap untuk Coding Agent

## Tahap A --- Audit terlebih dahulu

Jangan langsung menulis ulang kode.

Periksa: - `settings.gradle` dan module Gradle. - Kotlin/Compose
versions. - Dependency. - Package structure. - Navigation. -
ViewModel. - Repository. - Room entities/DAO/database. - DataStore. -
Model soal dan progres. - Mock data. - Existing backend/API. - Test
coverage.

Laporkan: 1. Apa yang sudah tersedia. 2. Apa yang masih mock. 3. Apa
yang perlu dipertahankan. 4. Apa yang perlu diubah. 5. Risiko migrasi.
6. Urutan implementasi.

## Tahap B --- Buat rencana perubahan

Sebelum implementasi: - Buat daftar file yang akan dibuat/diubah. -
Jelaskan alasan setiap perubahan. - Identifikasi schema migration. -
Identifikasi fitur yang berpotensi rusak. - Tentukan test yang akan
dijalankan.

## Tahap C --- Implementasikan vertical slice

Mulai dari satu alur lengkap:

`Open App → Local Profile → Load Question → Answer → Save Attempt → Result → Update Progress`

Setelah alur ini stabil, implementasikan adaptive engine, kemudian sync
cloud.

Jangan membangun banyak layar UI yang belum terhubung ke domain logic.

## Tahap D --- Validasi setiap fase

Setelah setiap fase: - Jalankan build. - Jalankan unit test. - Jalankan
integration test yang relevan. - Periksa log dan error. - Periksa
migration. - Laporkan perubahan dan hasil pengujian.

## Tahap E --- Jangan melakukan hal berikut tanpa persetujuan

-   Rewrite seluruh aplikasi.
-   Menghapus database atau data pengguna.
-   Mengubah package/application ID.
-   Mengganti framework.
-   Menambahkan layanan berbayar.
-   Mengaktifkan iklan atau analytics pihak ketiga.
-   Mengubah target audiens.
-   Mengirim data pengguna ke layanan eksternal.
-   Mengubah aturan progres yang sudah digunakan pengguna.

------------------------------------------------------------------------

# 24. Prompt Eksekusi untuk Coding Agent

Gunakan instruksi berikut bersama dokumen ini:

> Anda bertindak sebagai senior Android engineer dan software architect.
> Gunakan dokumen PRD ini sebagai baseline kebutuhan produk.
>
> Langkah pertama adalah melakukan audit menyeluruh terhadap repository
> yang tersedia. Jangan langsung melakukan rewrite atau mengubah banyak
> file.
>
> Bandingkan implementasi saat ini dengan PRD, lalu hasilkan
> PROJECT_AUDIT.md, IMPLEMENTATION_GAP_ANALYSIS.md, dan
> PROPOSED_MIGRATION_PLAN.md.
>
> Setelah audit, ajukan rencana implementasi bertahap yang
> mempertahankan fitur dan kode yang masih layak.
>
> Prioritaskan vertical slice Core Learning Engine: local profile,
> question loading, answer capture, attempt persistence, result, dan
> progress update.
>
> Pastikan business logic berada di domain/repository, bukan di
> Composable. Gunakan Room sebagai local source of truth untuk
> pengalaman offline. Rancang sync menggunakan outbox dan idempotency
> jika backend tersedia.
>
> Adaptive engine MVP harus rule-based, deterministik, memiliki minimum
> sample size, cooldown/hysteresis, algorithm versioning, dan unit
> tests.
>
> Jangan menganggap XP sebagai skor kemampuan. Jangan membuat klaim IQ
> atau diagnosis psikologis.
>
> Perhatikan mixed audience dan jangan menganggap penghilangan input
> usia menghapus kewajiban perlindungan anak. Jangan menambahkan SDK
> pihak ketiga tanpa evaluasi privasi dan target audiens.
>
> Implementasikan satu fase pada satu waktu. Setelah setiap fase,
> jalankan build dan test, laporkan file yang berubah, keputusan teknis,
> risiko, dan hasil pengujian.
>
> Jangan melakukan destructive migration, menghapus data, atau rewrite
> arsitektur tanpa rencana dan persetujuan.

------------------------------------------------------------------------

# 25. Referensi Kebijakan yang Harus Diverifikasi Sebelum Release

Dokumen ini merupakan baseline engineering dan product planning, bukan
pendapat hukum. Coding agent tidak boleh menganggap checklist regulasi
sebagai bukti kepatuhan otomatis.

Referensi: - UU Republik Indonesia No. 27 Tahun 2022 tentang Pelindungan
Data Pribadi. - PP Republik Indonesia No. 17 Tahun 2025 tentang Tata
Kelola Penyelenggaraan Sistem Elektronik dalam Pelindungan Anak. -
Google Play Developer Program Policies. - Google Play Families Policy. -
Google Play User Data policy. - Android Developers documentation untuk
Room, WorkManager, DataStore, dan keamanan aplikasi.

Periksa versi kebijakan terbaru sebelum submission karena aturan
platform dapat berubah.

------------------------------------------------------------------------

# 26. Ringkasan Keputusan Final

  Area           Keputusan
  -------------- --------------------------------------------------
  Product        Platform latihan kognitif dan persiapan psikotes
  Audience       Mixed audience
  Progression    Adaptive
  Path           5 Tier, target awal 55 Level
  Difficulty     D1--D4
  Account        Hybrid local-first + cloud
  Offline        Core practice offline
  Android        Kotlin + Jetpack Compose (jika sesuai audit)
  Local DB       Room
  Backend        Laravel modular monolith
  Database       PostgreSQL
  API            REST
  Adaptive MVP   Rule-based
  Admin          Web dashboard
  Gamification   XP, stars, streak, achievements
  Analytics      Practice performance per kategori
  Privacy        Privacy by design dan child-safety review
  Release        Bertahap setelah QA dan compliance review

**Prinsip paling penting:** bangun mesin latihan dan pengelolaan progres
yang benar terlebih dahulu. UI, gamifikasi, leaderboard, dan fitur
lanjutan harus berdiri di atas fondasi data serta business logic yang
konsisten.
