# Roadmap: KawanCV sebagai SaaS

> Status: draf rencana, 23 Desember 2026. Branch: `saas`.
> Angka harga dan estimasi waktu adalah asumsi awal yang perlu divalidasi.

## 1. Dari mana kita mulai

Saat ini KawanCV adalah produk **self-host, single-tenant**:

| Aspek | Sekarang | Yang dibutuhkan SaaS |
|---|---|---|
| Data | Satu baris `site_content` (`id = 1`) | Satu baris per situs, milik satu akun |
| Akses tulis | RLS dicek ke satu email admin (`{{ADMIN_EMAIL}}`) | RLS dicek ke `auth.uid()` pemilik situs |
| Instalasi | Pembeli membuat Supabase + Vercel sendiri, lalu menjalankan wizard SQL | Daftar → langsung punya situs, tanpa setup teknis |
| Alamat situs | Domain milik pembeli | `kawancv.web.id/nama` (path) + domain sendiri (paket berbayar) |
| File | Folder `profile/`, `portfolio/`, dll. di satu bucket | Prefix per situs: `{site_id}/portfolio/...` |
| Pesan, kunjungan, revisi | Tabel tanpa kolom pemilik | Semua punya `site_id` |
| Pembayaran | Lisensi dijual sekali | Langganan bulanan/tahunan |

Bagian yang **bisa dipakai ulang hampir utuh**: semua tampilan publik (22 template situs, 12 template CV, dua bahasa), editor dashboard, kompresi gambar, CV PDF, backup/restore, dan statistik.

Kode yang **harus diubah**:
- `src/lib/content.js`: `TABLE` / `ROW_ID`, `uploadImage`, `listMedia`, `checkSetup`
- `public/setup.sql`: menjadi migrasi skema multi-tenant
- `middleware.js`: menentukan situs dari hostname, bukan dari `id = 1`
- `vercel.json` dan `src/index.jsx`: routing untuk halaman pemasaran, aplikasi, dan situs pengguna
- `dashboard/Auth.jsx`: wizard instalasi diganti pendaftaran dan onboarding

## 2. Keputusan arsitektur (rekomendasi)

1. **Satu codebase, dua edisi.** Tambahkan mode `VITE_EDITION=saas|selfhost`. Lapisan data (`content.js`) memilih sumber situs: `id = 1` untuk self-host, atau hostname/slug untuk SaaS. Dengan begitu template dan editor tidak bercabang, dan pembeli lisensi lama tetap mendapat pembaruan.
2. **Satu proyek Supabase untuk semua tenant**, dengan isolasi lewat RLS. Lebih murah dan sederhana daripada satu database per tenant. RLS wajib diuji otomatis karena kebocoran antar-tenant adalah risiko terbesar.
3. **Draf dan terbit dipisah.** Kolom `draft` dan `published` di tabel `sites`. Simpan berarti draf; tombol "Terbitkan" baru mengubah situs publik. Ini menggantikan mekanisme pratinjau lewat localStorage dan aman dipakai lintas perangkat.
4. **Data publik hanya lewat RPC.** `get_public_site(host text)` mengembalikan `published` saja, untuk situs yang aktif. Tabel `sites` tidak dibuka untuk dibaca langsung oleh `anon`.
5. **Pembayaran lokal dulu.** Untuk pasar Indonesia, Midtrans atau Xendit (QRIS, VA, e-wallet) lebih cocok daripada Stripe. Webhook diterima oleh serverless function yang memakai service key di server, bukan di browser.

Sketsa skema inti:

```sql
create table public.sites (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade,
  slug text unique not null check (slug ~ '^[a-z0-9](-?[a-z0-9]){2,29}$'),
  custom_domain text unique,
  plan text not null default 'free',
  status text not null default 'active',      -- active | suspended
  draft jsonb not null default '{}',
  published jsonb,
  published_at timestamptz,
  created_at timestamptz not null default now()
);
-- RLS: owner_id = auth.uid() untuk select/update; insert dibatasi jumlah situs per paket.
-- messages / visits / revisions: tambah site_id uuid references sites on delete cascade.
-- storage.objects: (storage.foldername(name))[1] = id situs milik auth.uid().
```

## 3. Paket

**Yang berlaku sekarang (skema v34–v36, Desember 2026).** Harga, masa aktif, fitur, template, dan kuota AI diatur admin di **Harga paket** tanpa ubah kode; tabel ini nilai awalnya.

| | **Trial** | **Starter** | **Lite** | **Pro** | **Agensi** | **Institusi** |
|---|---|---|---|---|---|---|
| Harga | Rp0 | Rp25.000 | Rp50.000 | Rp100.000 | diatur admin | diatur admin |
| Masa aktif | 15 hari (sekali per akun) | 3 bulan | 6 bulan | 12 bulan | diatur admin | diatur admin |
| Asisten AI | 1×/bulan | 3×/bulan | 6×/bulan | 10×/bulan | 30×/hari | 30×/hari |
| Domain .my.id | – | – | – | Ya | Ya | Ya |

Dibayar sekali (Midtrans atau transfer manual/QRIS), tanpa tagihan otomatis; naik paket membayar selisih. Situs tanpa paket aktif tidak tampil publik, isinya tetap tersimpan. Penyedia Asisten AI (Claude atau Gemini) dipilih admin di menu **Asisten AI**.

### Usulan awal (arsip, tidak berlaku lagi)

| | **Gratis** | **Pro** | **Bisnis / Agensi** |
|---|---|---|---|
| Harga (asumsi) | Rp0 | ±Rp29.000/bln atau ±Rp249.000/thn | ±Rp149.000/bln |
| Situs | 1 | 1 | Hingga 10 (kelola klien) |
| Alamat | `nama.kawancv.web.id` | + domain sendiri | + domain sendiri per situs |
| Template situs | 6 pilihan | Semua (22+) | Semua |
| Template CV | Klasik ATS + 2 | Semua (12+) + unggah PDF | Semua |
| Branding "Dibuat dengan KawanCV" | Tampil | Bisa dihapus | Bisa dihapus / white-label |
| Portofolio | 6 item, 50 MB | Tanpa batas wajar, 2 GB | 5 GB per situs |
| Statistik | 7 hari | 365 hari + sumber kunjungan | 365 hari + laporan klien |
| Formulir kontak | Ya (dengan batas harian) | Ya + notifikasi email | Ya + notifikasi email |
| Dua bahasa | Tidak | Ya | Ya |

Batas paket **harus ditegakkan di server** (RLS, trigger, atau fungsi), bukan hanya disembunyikan di tampilan.

## 4. Roadmap bertahap

### Fase 0 — Fondasi multi-tenant ✅ selesai di kode (belum diuji di Supabase sungguhan)
Tujuan: dua akun berbeda bisa punya situs masing-masing di satu deployment, tanpa bisa saling melihat atau mengubah.

- [x] Skema `sites` + tabel `site_messages`, `site_visits`, `site_revisions` dengan `site_id` (`supabase/saas/schema.sql`)
- [x] RLS berbasis `auth.uid()` + **test otomatis isolasi tenant**: 46 pemeriksaan, termasuk Storage (`pnpm run test:db`)
- [x] RPC `get_public_site(key)`, `publish_site(site)`, dan `track_visit(site)`
- [x] Prefix Storage per situs + kebijakan Storage per pemilik
- [x] `VITE_EDITION` dan lapisan data yang memilih sumber situs; edisi self-host tidak berubah
- [x] Resolusi tenant dari hostname di aplikasi dan di `middleware.js` (`src/lib/tenant.js`)
- [x] Alur draf → terbitkan, dengan status terbit di dashboard
- [x] Daftar akun dan pilih alamat situs (versi minimal; onboarding lengkap di Fase 1)

Catatan yang dibawa ke Fase 1:
- ~~File Storage milik situs yang dihapus belum ikut terhapus~~ → hapus akun di Fase 1 menghapus file.
- Batas satu situs per akun masih untuk semua paket (`shortcut:` di schema).
- ~~Formulir kontak belum punya rate limit di server~~ → selesai di Fase 1.
- Langkah penyiapan operator: `docs/SAAS-SETUP.md`.

### Fase 1 — MVP publik, paket Gratis ✅ selesai di kode (belum diuji di Supabase/Vercel sungguhan)
Tujuan: orang asing bisa daftar dan punya situs online dalam 5 menit.

- [x] Halaman pemasaran di domain utama (fitur, cara kerja, harga, FAQ) — `src/components/Landing.jsx`. Belum ada galeri contoh situs (Fase 3)
- [x] Daftar/masuk: email + password dan magic link (login Google dihapus)
- [x] Onboarding 3 langkah: pilih alamat → pilih profesi/template → nama, foto, profesi, bio → terbit
- [x] ~~Wildcard subdomain~~ → situs pindah ke `kawancv.web.id/<slug>`; wildcard tidak diperlukan lagi
- [x] Daftar slug terlarang (layanan, merek, bank, judi/porno/kasar)
- [x] Rate limit formulir kontak di server (per IP dan per situs), juga untuk laporan
- [x] Halaman Syarat & Ketentuan dan Kebijakan Privasi (mengacu UU PDP) — **perlu ditinjau ahli hukum sebelum beta**
- [x] Hapus akun beserta semua data, file, dan domain (`api/account.js`)
- [x] Panel super-admin minimal (sekarang di `/admin`; dashboard pengguna di `/users`): daftar akun/situs, suspend, laporan penyalahgunaan

Catatan yang dibawa ke Fase 2:
- Batas satu situs per akun masih untuk semua paket (Bisnis/Agensi di Fase 4). ~~Domain sendiri dan semua template terbuka untuk semua paket~~ → dibatasi di Fase 2.
- IP untuk rate limit diambil dari header proxy (`cf-connecting-ip`, lalu `x-forwarded-for`), dan `x-forwarded-for` bisa dipalsukan. Batas per situs tetap membatasi banjir pesan.
- Pengiriman email Supabase bawaan sangat terbatas: pasang SMTP sendiri sebelum beta.

### Fase 2 — Monetisasi ✅ selesai di kode (belum diuji dengan Midtrans/Resend sungguhan)
Keputusan: Midtrans, Pro Rp29.000/bln atau Rp249.000/thn, batas Gratis sesuai tabel paket, email lewat Resend.

- [x] Midtrans Snap: checkout (`api/billing.js`), notifikasi bertanda tangan (`api/midtrans.js`), perpanjangan (prabayar, ditambahkan ke sisa masa), gagal/kedaluwarsa tercatat, riwayat pembayaran di dashboard
- [x] Penegakan batas paket di server (`publish_site`, `get_public_site`, kebijakan statistik, `api/domain.js`), dengan pesan upgrade di dashboard
- [x] Domain sendiri: input domain → instruksi DNS → verifikasi → SSL, sekarang khusus Pro
- [x] Sembunyikan "Dibuat dengan KawanCV" (Pro)
- [x] Notifikasi email untuk pesan masuk (Resend, lewat Supabase Database Webhook)
- [x] ~~Masa coba Pro 14 hari (sekali per situs)~~ → diganti masa coba 30 hari per akun di Fase 6

Catatan yang dibawa ke Fase 3:
- ~~Belum ada faktur PDF sendiri~~ → kuitansi cetak di Fase 5.
- ~~Belum ada email pengingat sebelum Pro berakhir~~ → Fase 5.
- ~~Kuota penyimpanan belum ditegakkan~~ → Fase 5.
- ~~Pemilik Pro belum bisa mematikan notifikasi email~~ → Fase 5.

### Fase 3 — Pertumbuhan & retensi (berkelanjutan)
Batch 1 dan 2 ✅ selesai di kode (belum diuji dengan Claude API/Supabase sungguhan):
- [x] **Asisten AI** (`src/lib/ai.js` + menu Asisten AI): memperbaiki bio dan deskripsi pengalaman, menerjemahkan isi ke Inggris sekali klik, cek kata kunci ATS terhadap lowongan. Kuota per paket diatur admin (v34, lihat bagian 3). Penyedia Claude (`claude-opus-5-5`) atau Gemini (`gemini-3.6-flash`) dipilih admin, dengan uji koneksi (v35–v36)
- [x] Impor dari PDF CV / profil LinkedIn (ekstraksi ke profil, kontak, keahlian, tools, pengalaman, pendidikan, sertifikat, bahasa; pratinjau sebelum diterapkan)
- [x] CV yang disesuaikan per lowongan (Batch 2): AI menyusun ulang urutan keahlian/pengalaman dan kalimat tugas untuk satu lowongan, dibuka di `/cv?preview` untuk diunduh PDF. Sejak skema v19 bisa disimpan (maksimal 20 per situs, tabel `site_cvs`, hanya pemilik dan editor) lalu dibuka dan diunduh lagi
- [x] Statistik lanjutan: klik Unduh CV dan klik email/WhatsApp (semua paket), sumber kunjungan (Pro)
- [x] Galeri "Contoh situs" (Batch 2): opt-in pemilik + persetujuan operator, tampil di halaman pemasaran
- [x] ~~Program referral~~ (Batch 2, saldo potongan di v17): dihapus di skema v18
- [x] Surat lamaran (skema v42, paket Starter ke atas): isi perusahaan, tujuan, tanggal, dan posisi; isi surat disusun dari profil atau ditulis AI (1 kuota), tetap bisa diedit, disimpan hingga 20 per situs, dicetak atau disimpan PDF
- [x] 4 templat resume ATS (skema v43): ATS Modern, ATS Harvard, ATS Profesional, ATS Satu Halaman; satu kolom tanpa foto/grafis, label "ATS-friendly" di pemilih; untuk Lite dan Pro (total 16 templat CV)
- [ ] Template baru setiap bulan (Desember 2026: Kecantikan/MUA, Konsultan/Freelancer, Teknisi/Otomotif, Perbankan/Customer Service. Januari 2027, skema v39: dua layout baru, **dock bawah** (Videografer & Editor, Pelatih Kebugaran) dan **panel profil terbagi** (Penulis & Copywriter, Agen Properti), dirilis lewat flag `templates-2027-01` di tab Fitur. Februari 2027, skema v44: **grid bento** (Musisi & Produser, Pengembang Game) dan **editorial koran** (Jurnalis & Reporter, Peneliti & Akademisi), flag `templates-2027-02`; total 34)

### Fase 4 — B2B & skala
Batch 1 dan 2 ✅ selesai di kode (belum diuji dengan Supabase/Midtrans sungguhan). Keputusan: Institusi Rp2.500.000/thn untuk 300 situs, situs siswa dimiliki institusi (siswa jadi editor). Agensi Rp149.000/bln atau Rp1.490.000/thn, 10 situs, klien diundang lewat tautan.
- [x] Paket Agensi: hingga 10 situs per akun (semuanya Pro), pemilih situs di dashboard, undang klien sebagai editor lewat tautan sekali pakai (menu Tim & Klien). Editor hanya mengubah dan menerbitkan; pembayaran, domain, dan hapus situs tetap di pemilik
- [x] Paket Institusi (Batch 2): Rp2.500.000/thn, 300 situs. Menu Klien & Siswa: ringkasan semua situs, impor CSV siswa (satu tautan undangan 30 hari per siswa, hasil bisa diunduh sebagai CSV), dan serahkan situs ke siswa (misalnya saat lulus)
- [x] White-label (Batch 2): nama dan tautan agensi/institusi menggantikan "Dibuat dengan KawanCV" di situs, dan tampil di dashboard klien. Belum ada domain dashboard sendiri
- [x] API publik (baca profil): `GET /api/v1/profile?site=<slug|domain>`, JSON, CORS terbuka, cache 5 menit. Belum ada API key dan versi Inggris

### Fase 5 — Siap beta ✅ selesai di kode (belum diuji dengan Supabase/Vercel/Resend sungguhan)
- [x] Email pengingat 7 hari dan 1 hari sebelum Pro, masa coba, atau Agensi/Institusi berakhir (Vercel Cron harian, sekali kirim per pengingat)
- [x] Pemilik bisa mematikan email notifikasi pesan masuk
- [x] Kuota penyimpanan per situs: Gratis 50 MB (awalnya 200 MB), Pro 2 GB, Agensi/Institusi 5 GB; bar pemakaian di menu Database, unggahan ditolak saat penuh
- [x] Kuitansi pembayaran yang bisa dicetak (bukti bayar, bukan faktur pajak)
- [x] Tab Ringkasan di panel operator: akun, situs, situs aktif, Pro, pendapatan 30 hari, kunjungan, klik CV, pemakaian AI
- [x] Video di portofolio khusus Pro (skema v11): paket Gratis tidak bisa mengunggah atau menerbitkan video; saat Pro berakhir, item video disembunyikan dari situs publik (tidak dihapus)

### Fase 6 — Peluncuran beta
- [x] CI GitHub Actions: unit test, test isolasi database, upgrade skema dari `main` (PR), build kedua edisi, dan pemindaian rahasia di bundle
- [x] Daftar periksa peluncuran beta di `docs/SAAS-SETUP.md` bagian 6
- [x] SEO (skema v12): `sitemap.xml` dan `robots.txt` per domain, tag canonical ke alamat utama situs, dashboard tidak diindeks
- [x] Paket Gratis diganti masa coba 30 hari per akun (skema v12): fitur dasar, penyimpanan 50 MB, AI 5 per bulan, riwayat revisi 5 versi; setelahnya situs tidak tampil publik sampai membayar Pro (isi tetap tersimpan, pengingat 7 dan 1 hari sebelumnya). Coba Pro 14 hari dihapus
- [x] Panel operator untuk bisnis: tab Pengguna, Pembayaran (pesanan, status, unduh CSV), penghasilan per bulan, dan Harga (nama paket, deskripsi, harga diatur tanpa ubah kode)
- [x] Paket diatur dari panel admin (skema v13): tambah paket turunan Pro/Agensi/Institusi dengan nama, harga, dan jumlah situs sendiri; sembunyikan paket lama tanpa memutus pembelinya. Tampilan panel admin diperbarui (sidebar, kartu ringkasan, tab diingat di alamat)
- [x] Pembayaran manual QRIS dan transfer bank (skema v14) di samping Midtrans: metode diatur admin (nama, bank, nomor rekening, pemilik, logo, gambar QRIS, biaya admin), pengguna mengunggah bukti, admin menyetujui atau menolak
- [x] Harga sekali bayar, paket aktif selamanya (skema v15); pembeli bulanan/tahunan lama tetap sampai masa aktifnya habis. Panel admin selebar layar
- [x] Paket dibedakan oleh fitur dan template, diatur admin per paket (skema v16); masa coba menjadi paket "Masa coba" yang bisa diatur; naik paket membayar selisih harga
- [x] Saklar aktif per metode pembayaran termasuk Midtrans (skema v20), dan audit keamanan pembayaran: batas checkout Midtrans, bucket media tanpa SVG/HTML, pratinjau portofolio hanya http(s), kuitansi menyebut cara bayar
- [x] Kelas akun admin/tester/pengguna dan rilis fitur bertahap lewat tab Fitur (skema v21): tester dapat paket tanpa bayar, tidak masuk statistik, galeri, dan sitemap
- [x] Perbaikan audit (v21): hapus akun ikut menghapus bukti bayar, header anti-clickjacking, maksimal 20 bukti bayar per situs dan bukti hanya terbaca selama pesanan menunggu, kuota AI dikembalikan bila AI gagal dan kuota uji coba dihitung per akun (hari WIB), hak admin dicek juga di database, dialog konfirmasi aplikasi menggantikan dialog browser
- [x] Skrip pemeriksaan produksi `npm run smoke` (hanya membaca) untuk bagian otomatis daftar periksa
- [ ] Centang daftar periksa itu (tugas pemilik produk), lalu undang pengguna beta pertama

### Fase 7 — Beta tertutup (sekarang)
Kode fitur sudah lengkap; tahap ini menguji semuanya di Supabase, Vercel, Midtrans, Resend, dan Claude/Gemini sungguhan dengan sedikit pengguna.
- [x] Kebijakan Privasi menyebut penyedia AI yang mungkin dipakai (Anthropic atau Google); teks Trial tidak lagi menyebut "fitur Starter" karena kuota AI-nya berbeda
- [x] Daftar periksa beta (`docs/SAAS-SETUP.md` bagian 6) memuat langkah v36: Asisten AI, uji koneksi, saklar Midtrans
- [ ] Pemilik produk menjalankan daftar periksa sampai semua tercentang (termasuk ganti kunci yang pernah tersalin dan reset kata sandi admin/tester)
- [x] Metrik bisnis di Ringkasan admin (v37)
- [x] Tombol "Kirim masukan" di dasbor dan catatan error browser pengguna yang masuk; keduanya dibaca di panel admin, menu Masukan (v41)
- [ ] Undang 10–20 pengguna beta (mis. dari kampus atau komunitas pencari kerja), pantau metrik bagian 5 selama 2–4 minggu
- [ ] Kumpulkan masukan, perbaiki bug yang ditemukan, putuskan harga final sebelum peluncuran publik

## 5. Metrik yang dipantau

Sejak skema v37 metrik ini tampil di panel admin, **Ringkasan → Metrik bisnis**, dengan penanda sesuai/di bawah target (akun tester tidak dihitung). Definisinya (v38): aktivasi = situs yang dibuat 1–30 hari lalu dan terbit ≤24 jam sejak dibuat; konversi = situs yang Trial-nya berakhir 7–90 hari lalu dan pernah membayar (7 hari memberi waktu bagi yang membayar setelah situsnya hilang dari publik); keduanya tanpa situs milik akun Agensi/Institusi. Churn = paket berbayar yang habis dalam 30 hari tanpa diperpanjang, dibagi (habis + aktif). Unduhan CV dan AI per situs dibagi jumlah situs yang tampil publik. Target baru dinilai setelah ada 10 data. Biaya AI per pengguna dihitung manual dari tagihan Claude/Google dibagi jumlah permintaan.

| Tahap | Metrik |
|---|---|
| Aktivasi | % pendaftar yang menerbitkan situs dalam 24 jam (target awal ≥40%) |
| Nilai | Situs aktif mingguan; jumlah unduhan CV per situs |
| Monetisasi | Konversi Gratis → Pro (target awal 2–4%); MRR |
| Retensi | Churn bulanan Pro (target <5%) |
| Biaya | Biaya Supabase + Vercel + AI per pengguna aktif |

## 6. Risiko utama

| Risiko | Mitigasi |
|---|---|
| Kebocoran data antar-tenant | RLS default deny, test isolasi otomatis di CI (GitHub Actions, setiap push dan PR), review setiap migrasi |
| Penyalahgunaan (phishing, spam, konten ilegal) di alamat gratis | Slug terlarang, verifikasi email sebelum terbit, tombol laporkan, suspend dari super-admin |
| Biaya Storage/bandwidth membengkak dari akun gratis | Kuota per paket, kompresi gambar (sudah ada), batas video di paket Gratis |
| Supabase/Vercel gratis tidak cukup | Rencanakan Supabase Pro dan Vercel Pro sejak peluncuran publik; hitung biaya per pengguna |
| Pembeli lisensi self-host merasa ditinggalkan | Edisi self-host tetap dipelihara dari codebase yang sama |
| Domain sendiri gagal verifikasi | Panduan DNS per registrar populer di Indonesia, status verifikasi yang jelas |

## 7. Keputusan yang perlu diambil pemilik produk

1. ~~Nama domain utama SaaS~~ — diputuskan: `kawancv.web.id`; fokus sekarang edisi SaaS. Nama merek (KawanCV vs KawanCV) belum diputuskan.
2. ~~Payment gateway~~ — diputuskan: Midtrans.
3. ~~Harga dan isi paket~~ — diputuskan: Trial 15 hari, Starter/Lite/Pro sekali bayar (bagian 3), diatur dari panel admin.
4. Apakah edisi self-host tetap dijual setelah SaaS diluncurkan.
5. Pakai lagi proyek Supabase/Vercel yang ada, atau buat proyek baru khusus SaaS (rekomendasi: baru, terpisah dari situs pribadi).

## 8. Langkah pertama yang disarankan

1. Putuskan poin 7.1, 7.4, dan 7.5.
2. Buat proyek Supabase baru untuk pengembangan SaaS.
3. Kerjakan Fase 0 dimulai dari skema `sites` dan test isolasi RLS, sebelum menyentuh tampilan.
