import { Stage, STAGE_ORDER } from './stage-config';
import { Question, TestCategory } from './types';

function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: string): () => number {
  let a = hashSeed(seed) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng: () => number, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function shuffle<T>(rng: () => number, arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function stageMultiplier(stage: Stage): number {
  return STAGE_ORDER.indexOf(stage) + 1;
}

function uniqueNumericOptions(rng: () => number, answer: number, spread = 4): string[] {
  const distractors = new Set<number>();
  let guard = 0;
  while (distractors.size < 3 && guard < 40) {
    guard++;
    const offset = randInt(rng, -spread, spread);
    if (offset !== 0 && answer + offset > 0) {
      distractors.add(answer + offset);
    }
  }
  while (distractors.size < 3) {
    distractors.add(answer + distractors.size + 1);
  }
  return shuffle(rng, [String(answer), ...Array.from(distractors).map(String)]);
}

function generateNumberSequence(rng: () => number, id: string, level: number, stage: Stage): Question {
  const mult = stageMultiplier(stage);
  let seq: number[];
  let answer: number;
  let explanation: string;

  const patternPick = randInt(rng, 0, 2);

  if (level >= 6 && (stage === 'SMA' || stage === 'KULIAH' || stage === 'KERJA')) {
    if (patternPick === 0) {
      // Alternating two-step pattern
      const a = randInt(rng, 2, 10 + level);
      const d1 = randInt(rng, 2, 5 + mult);
      const d2 = randInt(rng, 1, 4);
      seq = [a, a + d1, a + d1 - d2, a + 2 * d1 - d2];
      answer = a + 2 * d1 - 2 * d2;
      explanation = `Pola bergantian +${d1} lalu -${d2}, sehingga bilangan berikutnya adalah ${seq[3]} - ${d2} = ${answer}.`;
    } else if (patternPick === 1) {
      // Fibonacci-like additive pattern
      const a = randInt(rng, 1, 5);
      const b = randInt(rng, 2, 7);
      const c = a + b;
      const d = b + c;
      seq = [a, b, c, d];
      answer = c + d;
      explanation = `Setiap bilangan adalah jumlah dua bilangan sebelumnya (${c} + ${d} = ${answer}).`;
    } else {
      // Multiplicative + constant offset
      const start = randInt(rng, 1, 4);
      const add = randInt(rng, 1, 3);
      const n2 = start * 2 + add;
      const n3 = n2 * 2 + add;
      const n4 = n3 * 2 + add;
      seq = [start, n2, n3, n4];
      answer = n4 * 2 + add;
      explanation = `Setiap bilangan dikali 2 lalu ditambah ${add}, sehingga ${n4} × 2 + ${add} = ${answer}.`;
    }
  } else if (level >= 3 && stage !== 'SD') {
    if (patternPick === 0) {
      const start = randInt(rng, 2, 6 + mult * 2);
      const baseStep = randInt(rng, 1, 3 + Math.floor(level / 2));
      seq = [start, start + baseStep, start + baseStep * 3, start + baseStep * 6];
      answer = start + baseStep * 10;
      explanation = `Selisih bertambah bertingkat (+${baseStep}, +${baseStep * 2}, +${baseStep * 3}, +${baseStep * 4}), sehingga hasilnya ${seq[3]} + ${baseStep * 4} = ${answer}.`;
    } else if (patternPick === 1) {
      // Geometric doubling
      const start = randInt(rng, 1, 5);
      seq = [start, start * 2, start * 4, start * 8];
      answer = start * 16;
      explanation = `Setiap bilangan dikali 2 dari bilangan sebelumnya (${seq[3]} × 2 = ${answer}).`;
    } else {
      // Fibonacci-like
      const a = randInt(rng, 1, 4);
      const b = randInt(rng, 2, 5);
      seq = [a, b, a + b, a + 2 * b];
      answer = seq[2] + seq[3];
      explanation = `Setiap bilangan merupakan penjumlahan dua bilangan sebelumnya (${seq[2]} + ${seq[3]} = ${answer}).`;
    }
  } else {
    const step = randInt(rng, 1, Math.max(2, level + mult));
    const start = randInt(rng, 1, 5 + level * 2 + mult * 3);
    seq = [start, start + step, start + step * 2, start + step * 3];
    answer = start + step * 4;
    explanation = `Setiap bilangan bertambah +${step}, sehingga bilangan berikutnya adalah ${seq[3]} + ${step} = ${answer}.`;
  }

  return {
    id,
    stage,
    category: 'COGNITIVE',
    level,
    type: 'MULTIPLE_CHOICE',
    promptText:
      stage === 'SD'
        ? `Lanjutkan pola angka berikut: ${seq.join(', ')}, ...`
        : `Tentukan bilangan berikutnya pada deret: ${seq.join(', ')}, ...`,
    options: uniqueNumericOptions(rng, answer, 5 + level),
    correctAnswer: String(answer),
    explanation,
  };
}

function generateLetterSequence(rng: () => number, id: string, level: number, stage: Stage): Question {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const step = level >= 7 ? 3 : level >= 3 || stage !== 'SD' ? 2 : 1;
  const startIdx = randInt(rng, 0, alphabet.length - 1 - step * 4);
  const seq = [0, 1, 2, 3].map((i) => alphabet[startIdx + i * step]);
  const answer = alphabet[startIdx + 4 * step];

  const distractors = new Set<string>();
  while (distractors.size < 3) {
    const idx = randInt(rng, 0, alphabet.length - 1);
    if (alphabet[idx] !== answer) {
      distractors.add(alphabet[idx]);
    }
  }

  return {
    id,
    stage,
    category: 'COGNITIVE',
    level,
    type: 'MULTIPLE_CHOICE',
    promptText:
      stage === 'SD'
        ? `Huruf apakah yang melanjutkan pola ini? ${seq.join(', ')}, ...`
        : `Tentukan huruf yang melanjutkan pola berikut: ${seq.join(', ')}, ...`,
    options: shuffle(rng, [answer, ...Array.from(distractors)]),
    correctAnswer: answer,
    explanation: `Setiap huruf maju +${step} langkah pada urutan alfabet, sehingga setelah ${seq[3]} adalah ${answer}.`,
  };
}

function generateWordLogic(rng: () => number, id: string, level: number, stage: Stage): Question {
  const mult = stageMultiplier(stage);

  if (stage === 'SD') {
    if (level >= 5) {
      const boxes = randInt(rng, 2, 4 + Math.floor(level / 3));
      const each = randInt(rng, 3, 6 + level);
      const answer = boxes * each;
      return {
        id,
        stage,
        category: 'COGNITIVE',
        level,
        type: 'MULTIPLE_CHOICE',
        promptText: `Ada ${boxes} kotak pensil. Setiap kotak berisi ${each} pensil. Berapa jumlah semua pensil?`,
        options: uniqueNumericOptions(rng, answer, 5),
        correctAnswer: String(answer),
      };
    }
    const base = randInt(rng, 2, 5 + level);
    const extra = randInt(rng, 1, 3 + Math.floor(level / 2));
    const answer = base + extra;
    return {
      id,
      stage,
      category: 'COGNITIVE',
      level,
      type: 'MULTIPLE_CHOICE',
      promptText: `Ani memiliki ${base} buku, lalu diberi ${extra} buku lagi oleh ibu. Berapa jumlah buku Ani sekarang?`,
      options: uniqueNumericOptions(rng, answer, 3),
      correctAnswer: String(answer),
    };
  }

  if (stage === 'SMP' || stage === 'SMA') {
    const perGroup = randInt(rng, 3, 6 + level);
    const groups = randInt(rng, 2, 4 + Math.floor(level / 2));
    const bonus = randInt(rng, 1, 5 + level);
    const answer = perGroup * groups + bonus;
    return {
      id,
      stage,
      category: 'COGNITIVE',
      level,
      type: 'MULTIPLE_CHOICE',
      promptText: `Sebuah panitia menyiapkan ${groups} paket alat tulis, masing-masing berisi ${perGroup} buah, ditambah ${bonus} cadangan. Berapa total alat tulis yang disiapkan?`,
      options: uniqueNumericOptions(rng, answer, 6 + level),
      correctAnswer: String(answer),
    };
  }

  const rate = randInt(rng, 4, 8 + mult + level);
  const hours = randInt(rng, 3, 6 + Math.floor(level / 3));
  const answer = rate * hours;
  return {
    id,
    stage,
    category: 'COGNITIVE',
    level,
    type: 'MULTIPLE_CHOICE',
    promptText: `Jika seorang analis memproses ${rate} dokumen per jam secara konsisten selama ${hours} jam, berapa total dokumen yang selesai diproses?`,
    options: uniqueNumericOptions(rng, answer, 8 + level),
    correctAnswer: String(answer),
  };
}

function generateOddOneOut(rng: () => number, id: string, level: number, stage: Stage): Question {
  const groups: Array<{ common: string[]; odd: string }> = [
    { common: ['Apel', 'Jeruk', 'Mangga'], odd: 'Meja' },
    { common: ['Segitiga', 'Persegi', 'Lingkaran'], odd: 'Merah' },
    { common: ['Kucing', 'Kelinci', 'Burung'], odd: 'Sepeda' },
    { common: ['Dokter', 'Guru', 'Insinyur'], odd: 'Kantor' },
    { common: [' Januari', 'Maret', 'Agustus'], odd: 'Senin' },
  ];
  const pick = groups[randInt(rng, 0, groups.length - 1)];
  const opts = shuffle(rng, [...pick.common.map((s) => s.trim()), pick.odd]);
  return {
    id,
    stage,
    category: 'COGNITIVE',
    level,
    type: 'MULTIPLE_CHOICE',
    promptText: 'Manakah yang tidak termasuk dalam kelompok yang sama?',
    options: opts,
    correctAnswer: pick.odd,
  };
}

const ANALOGY_BANK: Record<Stage, Array<{ a: string; b: string; c: string; answer: string; distractors: string[]; explanation: string }>> = {
  SD: [
    { a: 'Buku', b: 'Membaca', c: 'Pensil', answer: 'Menulis', distractors: ['Makan', 'Tidur', 'Berlari'], explanation: 'Buku digunakan untuk membaca, sedangkan pensil digunakan untuk menulis.' },
    { a: 'Ikan', b: 'Air', c: 'Burung', answer: 'Udara', distractors: ['Tanah', 'Api', 'Batu'], explanation: 'Ikan hidup di air, sedangkan burung terbang di udara.' },
    { a: 'Pagi', b: 'Sarapan', c: 'Malam', answer: 'Makan malam', distractors: ['Sekolah', 'Bermain', 'Berenang'], explanation: 'Pagi hari waktunya sarapan, sedangkan malam hari waktunya makan malam.' },
    { a: 'Dokter', b: 'Rumah sakit', c: 'Guru', answer: 'Sekolah', distractors: ['Pasar', 'Stasiun', 'Kebun'], explanation: 'Dokter bekerja di rumah sakit, sedangkan guru mengajar di sekolah.' },
  ],
  SMP: [
    { a: 'Termometer', b: 'Suhu', c: 'Penggaris', answer: 'Panjang', distractors: ['Berat', 'Waktu', 'Kecepatan'], explanation: 'Termometer mengukur suhu, sedangkan penggaris mengukur panjang.' },
    { a: 'Akar', b: 'Tumbuhan', c: 'Fondasi', answer: 'Bangunan', distractors: ['Atap', 'Jendela', 'Jalan'], explanation: 'Akar menopang tumbuhan, sedangkan fondasi menopang bangunan.' },
    { a: 'Kompas', b: 'Arah', c: 'Jam', answer: 'Waktu', distractors: ['Jarak', 'Suhu', 'Tekanan'], explanation: 'Kompas menunjukkan arah, sedangkan jam menunjukkan waktu.' },
    { a: 'Penulis', b: 'Novel', c: 'Komposer', answer: 'Lagu', distractors: ['Lukisan', 'Patung', 'Foto'], explanation: 'Penulis menciptakan novel, sedangkan komposer menciptakan lagu.' },
  ],
  SMA: [
    { a: 'Hipotesis', b: 'Eksperimen', c: 'Rancangan', answer: 'Implementasi', distractors: ['Evaluasi', 'Arsip', 'Ringkasan'], explanation: 'Hipotesis diuji melalui eksperimen, sedangkan rancangan diwujudkan melalui implementasi.' },
    { a: 'Katalis', b: 'Reaksi', c: 'Insentif', answer: 'Motivasi', distractors: ['Hambatan', 'Beban', 'Sanksi'], explanation: 'Katalis mempercepat reaksi, sedangkan insentif meningkatkan motivasi.' },
    { a: 'Peta', b: 'Navigasi', c: 'Indeks', answer: 'Pencarian', distractors: ['Penulisan', 'Pencetakan', 'Penghapusan'], explanation: 'Peta membantu navigasi, sedangkan indeks membantu pencarian informasi.' },
    { a: 'Premis', b: 'Kesimpulan', c: 'Sebab', answer: 'Akibat', distractors: ['Syarat', 'Pengecualian', 'Dugaan'], explanation: 'Premis menghasilkan kesimpulan, sebagaimana sebab menghasilkan akibat.' },
  ],
  KULIAH: [
    { a: 'Abstrak', b: 'Jurnal', c: 'Sinopsis', answer: 'Buku', distractors: ['Catatan kaki', 'Daftar pustaka', 'Lampiran'], explanation: 'Abstrak merangkum jurnal, sedangkan sinopsis merangkum buku.' },
    { a: 'Variabel', b: 'Eksperimen', c: 'Parameter', answer: 'Model', distractors: ['Opini', 'Anekdot', 'Asumsi'], explanation: 'Variabel diuji dalam eksperimen, sedangkan parameter mengatur perilaku model.' },
    { a: 'Aksioma', b: 'Teorema', c: 'Konstitusi', answer: 'Undang-undang', distractors: ['Opini publik', 'Berita', 'Editorial'], explanation: 'Teorema diturunkan dari aksioma, sebagaimana undang-undang diturunkan dari konstitusi.' },
    { a: 'Validitas', b: 'Pengukuran', c: 'Kredibilitas', answer: 'Sumber', distractors: ['Ukuran', 'Format', 'Warna'], explanation: 'Validitas menilai ketepatan pengukuran, sedangkan kredibilitas menilai keandalan sumber.' },
  ],
  KERJA: [
    { a: 'KPI', b: 'Kinerja', c: 'Audit', answer: 'Kepatuhan', distractors: ['Promosi', 'Rekrutmen', 'Pelatihan'], explanation: 'KPI mengukur kinerja, sedangkan audit memeriksa kepatuhan.' },
    { a: 'Anggaran', b: 'Keuangan', c: 'Jadwal', answer: 'Waktu', distractors: ['Lokasi', 'Kualitas', 'Stok'], explanation: 'Anggaran mengelola keuangan, sedangkan jadwal mengelola waktu.' },
    { a: 'Prototipe', b: 'Produk', c: 'Draf', answer: 'Dokumen', distractors: ['Arsip', 'Katalog', 'Brosur'], explanation: 'Prototipe adalah versi awal produk, sedangkan draf adalah versi awal dokumen.' },
    { a: 'Eskalasi', b: 'Risiko', c: 'Mitigasi', answer: 'Dampak', distractors: ['Target', 'Anggaran', 'Pendapatan'], explanation: 'Eskalasi menangani risiko tingkat lanjut, sedangkan mitigasi mengurangi dampak.' },
  ],
};

function generateAnalogyQuestion(rng: () => number, id: string, level: number, stage: Stage): Question {
  const pool = ANALOGY_BANK[stage];
  const item = pool[randInt(rng, 0, pool.length - 1)];
  return {
    id,
    stage,
    category: 'COGNITIVE',
    level,
    type: 'MULTIPLE_CHOICE',
    promptText: `${item.a} berhubungan dengan ${item.b}, sebagaimana ${item.c} berhubungan dengan ...`,
    options: shuffle(rng, [item.answer, ...item.distractors]),
    correctAnswer: item.answer,
    explanation: item.explanation,
  };
}

const SYLLOGISM_BANK: Record<Stage, Array<{ prompt: string; answer: string; distractors: string[]; explanation: string }>> = {
  SD: [
    {
      prompt: 'Semua kucing adalah hewan. Milo adalah seekor kucing. Kesimpulan yang benar adalah...',
      answer: 'Milo adalah hewan',
      distractors: ['Semua hewan adalah kucing', 'Milo bukan hewan', 'Milo bisa terbang'],
      explanation: 'Karena semua kucing adalah hewan dan Milo adalah kucing, maka Milo pasti hewan.',
    },
    {
      prompt: 'Jika hujan turun, halaman menjadi basah. Hari ini hujan turun. Maka...',
      answer: 'Halaman menjadi basah',
      distractors: ['Halaman tetap kering', 'Matahari terik', 'Tidak terjadi apa-apa'],
      explanation: 'Syarat hujan turun terpenuhi, sehingga akibatnya halaman menjadi basah.',
    },
    {
      prompt: 'Semua buah apel di keranjang berwarna merah. Rani mengambil satu buah apel dari keranjang. Warna apel Rani adalah...',
      answer: 'Merah',
      distractors: ['Hijau', 'Kuning', 'Biru'],
      explanation: 'Karena seluruh apel di keranjang berwarna merah, apel yang diambil Rani pasti merah.',
    },
  ],
  SMP: [
    {
      prompt: 'Semua siswa kelas 8 wajib mengikuti pramuka. Dimas adalah siswa kelas 8. Kesimpulan yang tepat adalah...',
      answer: 'Dimas wajib mengikuti pramuka',
      distractors: ['Semua peserta pramuka kelas 8', 'Dimas tidak ikut pramuka', 'Hanya Dimas yang ikut pramuka'],
      explanation: 'Dimas termasuk anggota himpunan siswa kelas 8, sehingga aturan wajib pramuka berlaku baginya.',
    },
    {
      prompt: 'Jika belajar rutin, nilai ujian meningkat. Nilai ujian Sinta tidak meningkat. Kesimpulan logisnya adalah...',
      answer: 'Sinta tidak belajar rutin',
      distractors: ['Sinta belajar terlalu lama', 'Ujian sangat mudah', 'Sinta pasti juara kelas'],
      explanation: 'Dengan modus tollens (jika P maka Q; bukan Q, maka bukan P), Sinta tidak belajar rutin.',
    },
    {
      prompt: 'Sebagian pelari adalah pelajar. Semua pelajar membawa kartu identitas. Maka...',
      answer: 'Sebagian pelari membawa kartu identitas',
      distractors: ['Semua pelari adalah pelajar', 'Tidak ada pelari yang membawa kartu', 'Semua pembawa kartu adalah pelari'],
      explanation: 'Pelari yang juga berstatus pelajar pasti membawa kartu identitas.',
    },
  ],
  SMA: [
    {
      prompt: 'Semua peserta olimpiade memiliki skor minimal 80. Sebagian siswa SMA B adalah peserta olimpiade. Kesimpulan yang sah adalah...',
      answer: 'Sebagian siswa SMA B memiliki skor minimal 80',
      distractors: ['Semua siswa SMA B ikut olimpiade', 'Tidak ada siswa SMA B berskor 80', 'Semua pemilik skor 80 dari SMA B'],
      explanation: 'Irisan siswa SMA B yang menjadi peserta olimpiade pasti memenuhi syarat skor minimal 80.',
    },
    {
      prompt: 'Jika server aktif, aplikasi dapat diakses. Saat ini aplikasi tidak dapat diakses. Kesimpulan yang valid adalah...',
      answer: 'Server tidak aktif',
      distractors: ['Server sedang aktif', 'Pengguna lupa kata sandi', 'Aplikasi selalu aktif'],
      explanation: 'Berdasarkan aturan kontraposisi (¬Q → ¬P), jika aplikasi tidak dapat diakses maka server tidak aktif.',
    },
    {
      prompt: 'Tidak ada logam yang bersifat isolator listrik. Tembaga adalah logam. Maka...',
      answer: 'Tembaga bukan isolator listrik',
      distractors: ['Tembaga adalah isolator listrik', 'Sebagian tembaga isolator', 'Semua konduktor adalah tembaga'],
      explanation: 'Karena tidak ada logam yang isolator dan tembaga adalah logam, tembaga bukan isolator.',
    },
  ],
  KULIAH: [
    {
      prompt: 'Semua jurnal terindeks melalui proses peer-review. Artikel X dimuat di jurnal terindeks. Kesimpulan deduktifnya adalah...',
      answer: 'Artikel X telah melalui proses peer-review',
      distractors: ['Semua artikel peer-review terindeks', 'Artikel X tidak direview', 'Hanya artikel X yang terindeks'],
      explanation: 'Silogisme kategoris: semua A adalah B; X adalah A; maka X adalah B.',
    },
    {
      prompt: 'Jika sampel terlalu kecil, margin of error melebar. Margin of error penelitian ini tidak melebar. Maka...',
      answer: 'Sampel penelitian ini tidak terlalu kecil',
      distractors: ['Sampel penelitian pasti 1000 orang', 'Hasil penelitian tidak valid', 'Sampel terlalu kecil'],
      explanation: 'Modus tollens: P → Q dan ¬Q menyimpulkan ¬P (sampel tidak terlalu kecil).',
    },
    {
      prompt: 'Sebagian mahasiswa mengambil mata kuliah statistika. Semua pengambil statistika wajib praktikum lab. Kesimpulan yang tepat adalah...',
      answer: 'Sebagian mahasiswa wajib praktikum lab',
      distractors: ['Semua mahasiswa wajib praktikum lab', 'Tidak ada mahasiswa yang praktikum', 'Semua praktikan mengambil semua mata kuliah'],
      explanation: 'Mahasiswa yang mengambil statistika otomatis masuk dalam kelompok wajib praktikum lab.',
    },
  ],
  KERJA: [
    {
      prompt: 'Semua proyek prioritas tinggi wajib ditinjau mingguan. Proyek Migrasi API adalah proyek prioritas tinggi. Maka...',
      answer: 'Proyek Migrasi API wajib ditinjau mingguan',
      distractors: ['Semua rapat mingguan membahas API', 'Proyek Migrasi API ditinjau bulanan', 'Tidak ada proyek lain yang ditinjau'],
      explanation: 'Aturan umum berlaku penuh pada anggota kategori prioritas tinggi.',
    },
    {
      prompt: 'Jika anggaran disetujui sebelum Jumat, pengadaan dimulai Senin. Pengadaan tidak dimulai Senin. Kesimpulan yang valid adalah...',
      answer: 'Anggaran tidak disetujui sebelum Jumat',
      distractors: ['Anggaran disetujui hari Kamis', 'Pengadaan dibatalkan permanen', 'Tim pengadaan libur'],
      explanation: 'Dengan modus tollens, tidak tercapainya konsekuensi berarti syarat awal tidak terpenuhi.',
    },
    {
      prompt: 'Tidak ada dokumen rahasia yang boleh dibagikan ke publik. Laporan Audit Q3 adalah dokumen rahasia. Maka...',
      answer: 'Laporan Audit Q3 tidak boleh dibagikan ke publik',
      distractors: ['Sebagian Laporan Audit Q3 boleh dipublikasikan', 'Semua dokumen publik adalah audit', 'Laporan Audit Q3 boleh dibagikan'],
      explanation: 'Karena masuk kategori dokumen rahasia, larangan distribusi publik berlaku penuh.',
    },
  ],
};

const STORY_LOGIC_BANK: Record<Stage, Array<{ prompt: string; answer: string; distractors: string[]; explanation: string }>> = {
  SD: [
    {
      prompt: 'Andi lebih tinggi dari Budi. Budi lebih tinggi dari Citra. Siapakah yang paling tinggi?',
      answer: 'Andi',
      distractors: ['Budi', 'Citra', 'Sama tinggi'],
      explanation: 'Urutan dari paling tinggi: Andi > Budi > Citra.',
    },
    {
      prompt: 'Di sebuah antrean, Lina berdiri tepat di depan Tono, dan Siska berdiri tepat di depan Lina. Siapa yang paling depan?',
      answer: 'Siska',
      distractors: ['Lina', 'Tono', 'Tidak dapat ditentukan'],
      explanation: 'Urutan dari depan ke belakang: Siska → Lina → Tono.',
    },
  ],
  SMP: [
    {
      prompt: 'Nilai Matematika Raka lebih tinggi dari Dito, tetapi lebih rendah dari Nadia. Siapa yang nilainya paling rendah?',
      answer: 'Dito',
      distractors: ['Raka', 'Nadia', 'Raka dan Dito'],
      explanation: 'Urutan nilai dari tertinggi: Nadia > Raka > Dito.',
    },
    {
      prompt: 'Kereta A berangkat 20 menit lebih awal dari Kereta B. Jika Kereta B berangkat pukul 08.15, pukul berapa Kereta A berangkat?',
      answer: '07.55',
      distractors: ['07.45', '08.05', '08.35'],
      explanation: '08.15 dikurangi 20 menit adalah pukul 07.55.',
    },
  ],
  SMA: [
    {
      prompt: 'Empat buku disusun bertumpuk: Fisika di atas Kimia, Biologi di bawah Kimia, dan Matematika paling atas. Buku apa yang berada di urutan kedua dari bawah?',
      answer: 'Kimia',
      distractors: ['Biologi', 'Fisika', 'Matematika'],
      explanation: 'Urutan dari atas ke bawah: Matematika, Fisika, Kimia, Biologi. Kedua dari bawah adalah Kimia.',
    },
    {
      prompt: 'Jika 3 hari sebelum hari Rabu adalah hari X, maka hari X adalah...',
      answer: 'Minggu',
      distractors: ['Sabtu', 'Senin', 'Kamis'],
      explanation: 'Mundur 3 hari dari Rabu: Selasa (1), Senin (2), Minggu (3).',
    },
  ],
  KULIAH: [
    {
      prompt: 'Dalam jadwal presentasi, Tim B maju setelah Tim A, Tim D maju sebelum Tim A, dan Tim C maju paling akhir. Tim manakah yang maju pertama?',
      answer: 'Tim D',
      distractors: ['Tim A', 'Tim B', 'Tim C'],
      explanation: 'Urutan presentasi: Tim D → Tim A → Tim B → Tim C.',
    },
    {
      prompt: 'Sebuah rapat dimulai pukul 13.40 dan berlangsung selama 1 jam 35 menit. Pukul berapa rapat berakhir?',
      answer: '15.15',
      distractors: ['15.05', '15.25', '14.55'],
      explanation: '13.40 + 1 jam = 14.40; ditambah 35 menit menjadi 15.15.',
    },
  ],
  KERJA: [
    {
      prompt: 'Dalam evaluasi 4 vendor, Vendor P lebih murah dari Q, Vendor R lebih mahal dari Q, dan Vendor S lebih murah dari P. Vendor mana yang paling murah?',
      answer: 'Vendor S',
      distractors: ['Vendor P', 'Vendor Q', 'Vendor R'],
      explanation: 'Urutan harga dari termurah: S < P < Q < R.',
    },
    {
      prompt: 'Tugas A butuh 2 hari dan harus selesai sebelum Tugas B (3 hari). Tugas C (4 hari) berjalan paralel dengan A dan B. Berapa hari minimal seluruh tugas selesai?',
      answer: '5 hari',
      distractors: ['4 hari', '7 hari', '9 hari'],
      explanation: 'Jalur A + B membutuhkan 2 + 3 = 5 hari, sedangkan C paralel 4 hari. Waktu minimal adalah maksimum keduanya, yaitu 5 hari.',
    },
  ],
};

function generateSyllogismQuestion(rng: () => number, id: string, level: number, stage: Stage): Question {
  const pool = SYLLOGISM_BANK[stage];
  const item = pool[randInt(rng, 0, pool.length - 1)];
  return {
    id,
    stage,
    category: 'COGNITIVE',
    level,
    type: 'MULTIPLE_CHOICE',
    promptText: item.prompt,
    options: shuffle(rng, [item.answer, ...item.distractors]),
    correctAnswer: item.answer,
    explanation: item.explanation,
  };
}

function generateStoryLogicQuestion(rng: () => number, id: string, level: number, stage: Stage): Question {
  const pool = STORY_LOGIC_BANK[stage];
  const item = pool[randInt(rng, 0, pool.length - 1)];
  return {
    id,
    stage,
    category: 'COGNITIVE',
    level,
    type: 'MULTIPLE_CHOICE',
    promptText: item.prompt,
    options: shuffle(rng, [item.answer, ...item.distractors]),
    correctAnswer: item.answer,
    explanation: item.explanation,
  };
}

function generateCognitiveQuestion(rng: () => number, id: string, level: number, stage: Stage, forcedVariant?: number): Question {
  const variant = forcedVariant !== undefined ? forcedVariant % 7 : randInt(rng, 0, 6);
  if (variant === 0) return generateNumberSequence(rng, id, level, stage);
  if (variant === 1) return generateLetterSequence(rng, id, level, stage);
  if (variant === 2) return generateWordLogic(rng, id, level, stage);
  if (variant === 3) return generateOddOneOut(rng, id, level, stage);
  if (variant === 4) return generateAnalogyQuestion(rng, id, level, stage);
  if (variant === 5) return generateSyllogismQuestion(rng, id, level, stage);
  return generateStoryLogicQuestion(rng, id, level, stage);
}

const VISUAL_ACCURACY_BANK: Array<{
  imageUrl: string;
  promptText: string;
  answer: string;
  distractors: string[];
  explanation: string;
}> = [
  {
    imageUrl: '/assets/accuracy/desk-study.jpg',
    promptText: 'Amati ilustrasi meja belajar di atas. Objek manakah yang TIDAK terdapat pada gambar?',
    answer: 'Jam dinding',
    distractors: ['Lampu meja', 'Kaktus kecil', 'Cangkir biru'],
    explanation: 'Pada gambar terdapat laptop, lampu meja kuning, cangkir biru, tumpukan buku, dan kaktus kecil, namun tidak ada jam dinding.',
  },
  {
    imageUrl: '/assets/accuracy/desk-study.jpg',
    promptText: 'Perhatikan detail warna pada ilustrasi meja belajar. Warna apakah lampu meja di sisi kiri?',
    answer: 'Kuning',
    distractors: ['Merah', 'Hijau', 'Hitam'],
    explanation: 'Lampu meja yang berada di sisi kiri meja berwarna kuning.',
  },
  {
    imageUrl: '/assets/accuracy/park-scene.jpg',
    promptText: 'Amati ilustrasi taman kota di atas. Warna apakah sepeda yang terparkir di dekat bangku?',
    answer: 'Merah',
    distractors: ['Biru', 'Kuning', 'Putih'],
    explanation: 'Sepeda yang terparkir di samping bangku kayu berwarna merah.',
  },
  {
    imageUrl: '/assets/accuracy/park-scene.jpg',
    promptText: 'Perhatikan detail ilustrasi taman di atas. Objek manakah yang TIDAK ada pada gambar?',
    answer: 'Air mancur',
    distractors: ['Bangku kayu', 'Lampu jalan', 'Sepeda merah'],
    explanation: 'Pada gambar terdapat bangku kayu, sepeda merah, pohon hijau, lampu jalan, dan burung, tanpa air mancur.',
  },
  {
    imageUrl: '/assets/accuracy/kitchen-table.jpg',
    promptText: 'Amati ilustrasi meja dapur di atas. Objek manakah yang tergantung di dinding?',
    answer: 'Jam dinding',
    distractors: ['Cermin', 'Lukisan', 'Rak bumbu'],
    explanation: 'Di bagian dinding atas terdapat sebuah jam dinding bundar.',
  },
  {
    imageUrl: '/assets/accuracy/kitchen-table.jpg',
    promptText: 'Perhatikan warna detail pada ilustrasi dapur di atas. Warna apakah ketel air yang terlihat?',
    answer: 'Merah',
    distractors: ['Biru', 'Hijau', 'Kuning'],
    explanation: 'Ketel air di atas meja dapur berwarna merah.',
  },
  {
    imageUrl: '/assets/accuracy/shelf-objects.jpg',
    promptText: 'Amati ilustrasi rak buku di atas. Objek manakah yang TIDAK terdapat pada rak tersebut?',
    answer: 'Headphone',
    distractors: ['Globe biru', 'Piala emas', 'Kamera hitam'],
    explanation: 'Di rak terdapat globe biru, piala emas, tanaman pakis, kamera hitam, dan jam weker merah, tanpa headphone.',
  },
  {
    imageUrl: '/assets/accuracy/shelf-objects.jpg',
    promptText: 'Perhatikan detail benda di rak buku. Warna apakah jam weker pada ilustrasi di atas?',
    answer: 'Merah',
    distractors: ['Hijau', 'Ungu', 'Abu-abu'],
    explanation: 'Jam weker yang diletakkan di rak berwarna merah.',
  },
];

function generateAccuracyQuestion(rng: () => number, id: string, level: number, stage: Stage): Question {
  const variant = level >= 4 ? randInt(rng, 0, 2) : randInt(rng, 0, 1);

  if (variant === 0) {
    const item = VISUAL_ACCURACY_BANK[randInt(rng, 0, VISUAL_ACCURACY_BANK.length - 1)];
    return {
      id,
      stage,
      category: 'ACCURACY',
      level,
      type: 'TIMED_SYMBOL',
      promptText: item.promptText,
      imageUrl: item.imageUrl,
      options: shuffle(rng, [item.answer, ...item.distractors]),
      correctAnswer: item.answer,
      explanation: item.explanation,
      timeLimitSeconds: Math.max(12, 28 - level),
    };
  }

  if (variant === 1) {
    // Code-matching accuracy: find which code matches the reference exactly
    const len = Math.min(4 + Math.floor(level / 3), 7);
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const base = Array.from({ length: len }, () => chars[randInt(rng, 0, chars.length - 1)]).join('');
    const distractors = new Set<string>();
    while (distractors.size < 3) {
      const diffPos = randInt(rng, 0, len - 1);
      const replacement = chars[randInt(rng, 0, chars.length - 1)];
      if (replacement !== base[diffPos]) {
        distractors.add(base.slice(0, diffPos) + replacement + base.slice(diffPos + 1));
      }
    }
    return {
      id,
      stage,
      category: 'ACCURACY',
      level,
      type: 'TIMED_SYMBOL',
      promptText: `Manakah kode yang SAMA persis dengan acuan "${base}"?`,
      options: shuffle(rng, [base, ...Array.from(distractors)]),
      correctAnswer: base,
      explanation: `Periksa setiap karakter secara teliti: kode yang sama persis dengan acuan adalah "${base}".`,
      timeLimitSeconds: Math.max(10, 25 - level),
    };
  }

  const symbols = ['★', '●', '▲', '■', '◆', '♥'];
  const target = symbols[randInt(rng, 0, symbols.length - 1)];
  const count = Math.min(4 + Math.floor(level / 2) + (stage === 'SD' ? 0 : 2), 11);
  const items = Array.from({ length: count }, () => symbols[randInt(rng, 0, symbols.length - 1)]);
  const targetCount = items.filter((s) => s === target).length;

  const distractors = new Set<number>();
  let guard = 0;
  while (distractors.size < 3 && guard < 40) {
    guard++;
    const candidate = Math.max(0, targetCount + randInt(rng, -2, 2));
    if (candidate !== targetCount) {
      distractors.add(candidate);
    }
  }
  let fallback = targetCount + 1;
  while (distractors.size < 3) {
    if (fallback !== targetCount) {
      distractors.add(fallback);
    }
    fallback++;
  }

  const promptText =
    stage === 'SD'
      ? `Ada berapa simbol "${target}" pada deretan ini? ${items.join(' ')}`
      : `Hitung jumlah simbol "${target}" pada rangkaian berikut: ${items.join(' ')}`;

  return {
    id,
    stage,
    category: 'ACCURACY',
    level,
    type: 'TIMED_SYMBOL',
    promptText,
    options: shuffle(rng, [String(targetCount), ...Array.from(distractors).map(String)]),
    correctAnswer: String(targetCount),
    explanation: `Pada rangkaian tersebut, simbol "${target}" muncul tepat ${targetCount} kali.`,
    timeLimitSeconds: Math.max(10, 25 - level),
  };
}

const SITUATIONAL_BANK: Record<Stage, Array<{ prompt: string; options: string[]; best: string }>> = {
  SD: [
    {
      prompt: 'Temanmu tidak sengaja menjatuhkan kotak pensilnya di kelas. Apa yang kamu lakukan?',
      options: ['Membantunya memungut pensil yang jatuh', 'Menertawakannya bersama teman lain', 'Pura-pura tidak melihat', 'Meninggalkannya pergi'],
      best: 'Membantunya memungut pensil yang jatuh',
    },
    {
      prompt: 'Kamu melihat sampah plastik di halaman sekolah. Apa yang sebaiknya kamu lakukan?',
      options: ['Membuangnya ke tempat sampah terdekat', 'Menendangnya ke pojok halaman', 'Membiarkannya saja', 'Menyuruh teman lain mengambilnya'],
      best: 'Membuangnya ke tempat sampah terdekat',
    },
    {
      prompt: 'Adikmu kesulitan mengerjakan PR mewarnai. Apa sikap terbaikmu?',
      options: ['Membantunya dengan sabar dan memberi semangat', 'Mengerjakan semuanya tanpa mengajarinya', 'Memarahinya karena lambat', 'Meninggalkannya bermain sendiri'],
      best: 'Membantunya dengan sabar dan memberi semangat',
    },
    {
      prompt: 'Kamu menemukan uang jajan jatuh di koridor sekolah. Apa yang harus kamu lakukan?',
      options: ['Menyerahkannya kepada guru piket', 'Memasukkannya ke saku sendiri', 'Membelanjakannya di kantin', 'Membiarkannya di lantai'],
      best: 'Menyerahkannya kepada guru piket',
    },
    {
      prompt: 'Saat bermain bersama, temanmu tidak sengaja menyenggolmu hingga jatuh. Apa yang kamu lakukan?',
      options: ['Menerima permintaan maafnya dan bangkit kembali', 'Membalas mendorongnya', 'Berteriak marah kepadanya', 'Melaporkan dengan cerita yang dilebih-lebihkan'],
      best: 'Menerima permintaan maafnya dan bangkit kembali',
    },
    {
      prompt: 'Guru sedang menjelaskan pelajaran di depan kelas, tetapi teman sebangkumu mengajak mengobrol. Sikapmu adalah...',
      options: ['Mengingatkannya dengan sopan agar memperhatikan guru', 'Ikut mengobrol sampai guru menegur', 'Memukul mejanya dengan keras', 'Berpindah tempat duduk tanpa izin'],
      best: 'Mengingatkannya dengan sopan agar memperhatikan guru',
    },
  ],
  SMP: [
    {
      prompt: 'Dalam kerja kelompok, satu anggota belum menyelesaikan bagiannya menjelang tenggat. Sikap terbaik adalah...',
      options: ['Menghubunginya dengan baik dan membagi ulang tugas agar selesai tepat waktu', 'Menghapus namanya tanpa pemberitahuan', 'Membiarkan tugas tidak lengkap', 'Menyalahkannya di grup obrolan'],
      best: 'Menghubunginya dengan baik dan membagi ulang tugas agar selesai tepat waktu',
    },
    {
      prompt: 'Kamu melihat komentar bernada mengejek terhadap teman sekelas di grup chat. Apa yang sebaiknya kamu lakukan?',
      options: ['Tidak ikut menyebarkan dan mendukung teman yang diejek', 'Ikut menertawakan agar dianggap kompak', 'Mengambil tangkapan layar untuk disebar lagi', 'Diam saja sambil ikut menyindir'],
      best: 'Tidak ikut menyebarkan dan mendukung teman yang diejek',
    },
    {
      prompt: 'Jadwal latihan ekstrakurikuler bentrok dengan tugas ulangan besok. Langkah paling bijak adalah...',
      options: ['Mengatur prioritas belajar lebih dulu dan memberi izin resmi ke pembina', 'Membolos sekolah keesokan harinya', 'Menunda belajar sampai tengah malam tanpa persiapan', 'Menyalahkan jadwal pembina'],
      best: 'Mengatur prioritas belajar lebih dulu dan memberi izin resmi ke pembina',
    },
    {
      prompt: 'Dua temanmu berbeda pendapat soal tema mading kelas hingga suasana memanas. Sikapmu adalah...',
      options: ['Mengajak keduanya berdiskusi tenang dan mencari jalan tengah', 'Memihak teman yang paling dekat saja', 'Meninggalkan ruangan tanpa solusi', 'Memanasi perdebatan agar seru'],
      best: 'Mengajak keduanya berdiskusi tenang dan mencari jalan tengah',
    },
    {
      prompt: 'Kamu mendapat nilai kuis lebih rendah dari targetmu. Langkah paling produktif adalah...',
      options: ['Mengevaluasi soal yang keliru dan berlatih lagi', 'Menyalahkan soal yang dianggap terlalu sulit', 'Menyembunyikan nilai dan berhenti belajar', 'Menyalin jawaban teman di kuis berikutnya'],
      best: 'Mengevaluasi soal yang keliru dan berlatih lagi',
    },
  ],
  SMA: [
    {
      prompt: 'Sebagai panitia acara sekolah, vendor perlengkapan mengabarkan keterlambatan pengiriman H-1. Langkah pertamamu adalah...',
      options: ['Mengonfirmasi estimasi waktu pasti dan menyiapkan rencana cadangan bersama tim', 'Menunggu sampai hari acara tanpa koordinasi', 'Menyalahkan divisi lain di depan peserta', 'Membatalkan acara secara sepihak'],
      best: 'Mengonfirmasi estimasi waktu pasti dan menyiapkan rencana cadangan bersama tim',
    },
    {
      prompt: 'Rekan satu tim menawarkan contekan saat ujian try-out agar nilai kelas terlihat tinggi. Sikapmu adalah...',
      options: ['Menolak dengan sopan dan mengerjakan sesuai kemampuan sendiri', 'Menerima agar tidak dianggap kaku', 'Ikut menyebarkan ke teman lain', 'Melaporkan secara kasar di tengah ujian'],
      best: 'Menolak dengan sopan dan mengerjakan sesuai kemampuan sendiri',
    },
    {
      prompt: 'Kamu mendapat kritik tajam atas presentasi proyek kelas dari penguji. Respons terbaik adalah...',
      options: ['Mencatat poin perbaikan dan menjadikannya bahan evaluasi', 'Membela diri dengan nada tinggi', 'Mengabaikan seluruh masukan', 'Menyalahkan anggota tim lain'],
      best: 'Mencatat poin perbaikan dan menjadikannya bahan evaluasi',
    },
    {
      prompt: 'Persiapan lomba karya ilmiah berdekatan dengan ujian akhir semester. Strategi terbaikmu adalah...',
      options: ['Membuat jadwal belajar dan riset harian yang terukur', 'Mengorbankan seluruh mata pelajaran demi lomba', 'Berhenti dari lomba secara mendadak tanpa kabar', 'Mengerjakan semuanya sekaligus tanpa istirahat'],
      best: 'Membuat jadwal belajar dan riset harian yang terukur',
    },
    {
      prompt: 'Anggota organisasi terlihat kehilangan motivasi menjelang akhir masa kepengurusan. Sebagai koordinator, kamu sebaiknya...',
      options: ['Mengapresiasi kontribusi tim dan menyederhanakan target akhir bersama', 'Memarahi anggota di forum terbuka', 'Mengerjakan seluruh tugas sendirian tanpa komunikasi', 'Menutup program lebih awal tanpa evaluasi'],
      best: 'Mengapresiasi kontribusi tim dan menyederhanakan target akhir bersama',
    },
  ],
  KULIAH: [
    {
      prompt: 'Dalam proyek riset kelompok, dua rekan menggunakan metode analisis yang bertentangan. Langkah paling tepat adalah...',
      options: ['Mengajak diskusi berbasis data dan membandingkan kelebihan tiap metode secara objektif', 'Memilih metode teman terdekat tanpa evaluasi', 'Menghapus bagian kerja salah satu rekan', 'Menyerahkan laporan dengan dua hasil yang saling bertabrakan'],
      best: 'Mengajak diskusi berbasis data dan membandingkan kelebihan tiap metode secara objektif',
    },
    {
      prompt: 'Anda menemukan data referensi yang meragukan pada draf makalah tim menjelang pengumpulan. Sikap terbaik adalah...',
      options: ['Memverifikasi sumber asli dan menggantinya dengan referensi tepercaya sebelum dikumpulkan', 'Tetap mengumpulkan agar tidak terlambat', 'Menghapus seluruh bab tanpa memberi tahu tim', 'Mengubah angka secara manual agar terlihat rapi'],
      best: 'Memverifikasi sumber asli dan menggantinya dengan referensi tepercaya sebelum dikumpulkan',
    },
    {
      prompt: 'Anda mendapat dua tenggat tugas besar pada minggu yang sama. Cara pengelolaan terbaik adalah...',
      options: ['Memecah tugas menjadi target harian berdasarkan bobot dan urgensi', 'Menunggu hingga satu hari sebelum tenggat', 'Mengerjakan tugas yang paling mudah saja dan mengabaikan sisanya', 'Meminta perpanjangan tanpa alasan jelas'],
      best: 'Memecah tugas menjadi target harian berdasarkan bobot dan urgensi',
    },
    {
      prompt: 'Rekan satu tim kesulitan memahami bagian teknis presentasi sehari sebelum seminar. Sikap Anda adalah...',
      options: ['Meluangkan waktu untuk berlatih bersama agar penyampaian tim solid', 'Mengambil alih seluruh presentasi tanpa berdiskusi', 'Membiarkannya tampil apa adanya meski berisiko', 'Mengeluh ke dosen pembimbing sebelum berkoordinasi'],
      best: 'Meluangkan waktu untuk berlatih bersama agar penyampaian tim solid',
    },
    {
      prompt: 'Saat magang, Anda diberi tugas dengan instruksi yang belum jelas. Langkah paling profesional adalah...',
      options: ['Menyiapkan pertanyaan spesifik dan mengonfirmasi ekspektasi kepada mentor', 'Menebak-nebak hasil akhir tanpa bertanya', 'Menunda pekerjaan sampai ditanya mentor', 'Menyerahkan tugas ke sesama mahasiswa magang'],
      best: 'Menyiapkan pertanyaan spesifik dan mengonfirmasi ekspektasi kepada mentor',
    },
  ],
  KERJA: [
    {
      prompt: 'Anda menemukan ketidaksesuaian data pada laporan tim tepat sebelum presentasi klien. Langkah paling tepat adalah...',
      options: ['Segera memberi tahu penanggung jawab dan menyiapkan koreksi cepat berbasis data', 'Tetap mempresentasikan data keliru agar tidak menunda jadwal', 'Menunda tanpa memberi kabar ke tim', 'Menyalahkan rekan yang menyusun tabel tersebut'],
      best: 'Segera memberi tahu penanggung jawab dan menyiapkan koreksi cepat berbasis data',
    },
    {
      prompt: 'Dua divisi meminta revisi mendadak dengan prioritas yang saling bertentangan. Tindakan profesional Anda adalah...',
      options: ['Mengonfirmasi dampak bisnis dan menyelaraskan prioritas bersama atasan terkait', 'Mengerjakan permintaan yang paling keras mendesak tanpa koordinasi', 'Mengabaikan kedua permintaan sampai situasi mereda', 'Menolak komunikasi dengan salah satu divisi'],
      best: 'Mengonfirmasi dampak bisnis dan menyelaraskan prioritas bersama atasan terkait',
    },
    {
      prompt: 'Rekan kerja baru berulang kali melakukan kesalahan prosedur yang sama. Pendekatan terbaik adalah...',
      options: ['Memberikan umpan balik konstruktif secara pribadi disertai contoh langkah yang benar', 'Menegurnya di depan forum rapat besar', 'Melaporkan langsung tanpa pernah memberi masukan', 'Membiarkannya terus salah agar terlihat lebih kompeten'],
      best: 'Memberikan umpan balik konstruktif secara pribadi disertai contoh langkah yang benar',
    },
    {
      prompt: 'Target kuartal terancam meleset karena ketergantungan pada vendor eksternal. Sikap yang paling efektif adalah...',
      options: ['Mengeskalasi risiko lebih awal beserta opsi mitigasi yang realistis', 'Menunggu sampai tenggat terlewati baru melapor', 'Menyembunyikan status keterlambatan dari laporan mingguan', 'Mengalihkan tanggung jawab sepenuhnya ke pihak lain'],
      best: 'Mengeskalasi risiko lebih awal beserta opsi mitigasi yang realistis',
    },
    {
      prompt: 'Anda menerima masukan kritis dari atasan saat evaluasi kinerja. Respons paling matang adalah...',
      options: ['Mendengarkan dengan terbuka, meminta contoh konkret, dan menyusun rencana perbaikan', 'Membela diri dan menyalahkan kondisi tim', 'Menganggap evaluasi tersebut tidak adil tanpa diskusi', 'Menarik diri dari proyek tim'],
      best: 'Mendengarkan dengan terbuka, meminta contoh konkret, dan menyusun rencana perbaikan',
    },
  ],
};

// 11 prompts per stage (tailored to Level 0..10)
const PROJECTIVE_BANK: Record<Stage, string[]> = {
  SD: [
    'Gambarlah bentuk bebas yang paling kamu sukai!',
    'Gambarlah sebuah pohon besar di halaman rumahmu!',
    'Gambarlah rumah impianmu bersama keluargamu!',
    'Gambarlah kegiatan yang paling kamu sukai di sekolah!',
    'Gambarlah suasana bermain bersama teman-teman di taman!',
    'Gambarlah hewan peliharaan atau hewan favoritmu!',
    'Gambarlah pemandangan alam yang membuatmu senang!',
    'Gambarlah dirimu sedang membantu orang tua di rumah!',
    'Gambarlah benda yang menurutmu paling berguna di kelas!',
    'Gambarlah petualangan seru yang ingin kamu alami!',
    'Gambarlah cita-citamu saat sudah besar nanti!',
  ],
  SMP: [
    'Gambarlah garis dan bentuk yang mencerminkan suasana hatimu hari ini.',
    'Gambarlah aktivitas atau hobi yang paling membuatmu bersemangat.',
    'Gambarlah sudut atau ruang belajar favoritmu di rumah.',
    'Gambarlah suasana kebersamaan bersama teman atau keluarga.',
    'Gambarlah sebuah pohon dan lingkungan di sekitarnya.',
    'Gambarlah objek yang melambangkan rasa ingin tahu.',
    'Gambarlah perjalanan dari satu tempat ke tempat lain.',
    'Gambarlah situasi saat kamu berhasil menyelesaikan tantangan.',
    'Gambarlah lingkungan sekolah ideal menurut versimu.',
    'Gambarlah peta sederhana menuju tujuan belajarmu.',
    'Gambarlah simbol atau pemandangan yang menggambarkan cita-citamu.',
  ],
  SMA: [
    'Gambarlah komposisi bentuk geometris yang seimbang.',
    'Gambarlah suasana tempat yang paling membantumu fokus dan tenang.',
    'Gambarlah simbol ketekunan menurut versimu sendiri.',
    'Gambarlah jembatan yang menghubungkan dua sisi berbeda.',
    'Gambarlah metafora visual tentang menghadapi tantangan.',
    'Gambarlah ruang aktivitas belajar yang paling efektif menurutmu.',
    'Gambarlah interaksi dua figur dalam kerja sama tim.',
    'Gambarlah alur perubahan dari awal menuju hasil akhir.',
    'Gambarlah lingkungan masa depan yang ingin kamu bangun.',
    'Gambarlah keseimbangan antara kesibukan dan waktu istirahat.',
    'Gambarlah representasi visual dari tujuan yang ingin kamu capai dalam 5 tahun ke depan.',
  ],
  KULIAH: [
    'Gambarlah pola bebas yang menggambarkan kejernihan pikiran.',
    'Gambarlah metafora visual tentang perjalanan belajarmu saat ini.',
    'Gambarlah ruang kerja atau lingkungan kolaborasi ideal menurutmu.',
    'Gambarlah simbol struktur dan keteraturan dalam proyek.',
    'Gambarlah interaksi ide-ide yang saling terhubung.',
    'Gambarlah situasi pemecahan masalah yang kompleks menjadi sederhana.',
    'Gambarlah bentuk bebas yang mencerminkan keseimbangan antara target dan ketenangan.',
    'Gambarlah perjalanan pertumbuhan kompetensi dari awal hingga mahir.',
    'Gambarlah suasana diskusi akademik yang produktif.',
    'Gambarlah simbol ketahanan mental saat menghadapi tenggat.',
    'Gambarlah visi kontribusi profesional yang ingin Anda wujudkan.',
  ],
  KERJA: [
    'Gambarlah komposisi garis yang mencerminkan fokus dan keteraturan.',
    'Gambarlah ruang kerja atau lingkungan profesional ideal yang mendukung produktivitas Anda.',
    'Gambarlah metafora visual tentang keseimbangan antara pekerjaan dan kehidupan pribadi.',
    'Gambarlah diagram simbolis tentang kolaborasi tim yang efektif.',
    'Gambarlah simbol ketangguhan dalam menghadapi perubahan.',
    'Gambarlah alur transformasi tantangan menjadi peluang.',
    'Gambarlah representasi komunikasi yang jernih antar rekan.',
    'Gambarlah struktur prioritas dalam menyelesaikan tugas penting.',
    'Gambarlah suasana pemulihan energi setelah pekan kerja yang padat.',
    'Gambarlah simbol kepemimpinan yang melayani dan objektif.',
    'Gambarlah simbol pencapaian karier atau pertumbuhan diri menurut perspektif Anda.',
  ],
};

export function generateQuestionPacket(
  category: TestCategory,
  level: number,
  count = 5,
  seed = `${Date.now()}-${Math.random()}`,
  stage: Stage = 'SD',
): Question[] {
  const safeLevel = Math.max(0, Math.min(10, level));
  const rng = createRng(seed);

  if (category === 'COGNITIVE') {
    const variantDeck = shuffle(rng, [0, 1, 2, 3, 4, 5, 6]);
    return Array.from({ length: count }, (_, i) =>
      generateCognitiveQuestion(rng, `${seed}-q${i}`, safeLevel, stage, variantDeck[i % variantDeck.length]),
    );
  }
  if (category === 'ACCURACY') {
    return Array.from({ length: count }, (_, i) => generateAccuracyQuestion(rng, `${seed}-q${i}`, safeLevel, stage));
  }
  if (category === 'SITUATIONAL') {
    const pool = SITUATIONAL_BANK[stage] || SITUATIONAL_BANK.SD;
    // Offset pool by level so each level 0..10 draws a distinct starting slice
    const rotated = [...pool.slice(safeLevel % pool.length), ...pool.slice(0, safeLevel % pool.length)];
    return shuffle(rng, rotated)
      .slice(0, Math.min(count, pool.length))
      .map((item, i) => ({
        id: `${seed}-q${i}`,
        stage,
        category: 'SITUATIONAL',
        level: safeLevel,
        type: 'SCENARIO',
        promptText: item.prompt,
        options: shuffle(rng, item.options),
        correctAnswer: item.best,
      }));
  }

  const prompts = PROJECTIVE_BANK[stage] || PROJECTIVE_BANK.SD;
  const prompt = prompts[safeLevel % prompts.length];
  return [
    {
      id: `${seed}-q0`,
      stage,
      category: 'PROJECTIVE',
      level: safeLevel,
      type: 'DRAWING_PROMPT',
      promptText: prompt,
    },
  ];
}

export function generatePlacementPacket(stage: Stage, baseStartLevel: number, seed: string): Question[] {
  const rng = createRng(seed);
  const deltas = [-1, 0, 0, 1, 1, 2];
  const variantDeck = shuffle(rng, [0, 1, 2, 3, 4, 5, 6]);
  return deltas.map((delta, i) => {
    const lvl = Math.max(0, Math.min(10, baseStartLevel + delta));
    return generateCognitiveQuestion(rng, `${seed}-p${i}`, lvl, stage, variantDeck[i % variantDeck.length]);
  });
}
