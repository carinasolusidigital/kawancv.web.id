# KawanCV

Situs CV / portofolio dengan dashboard admin. Semua konten (profil, foto, pengalaman, portofolio, kontak, template, dan warna) dikelola dari `/admin` dan disimpan di akun Supabase milik Anda sendiri.

## Fitur

- 13 template per profesi, 18 preset warna, pratinjau sebelum menyimpan
- Portofolio berupa gambar, video, atau PDF; gambar besar dikompres otomatis sebelum diunggah
- Sertifikat, penghargaan, bahasa, dan testimoni; urutan dan visibilitas tiap bagian bisa diatur
- **CV siap cetak / PDF** di `/cv` (satu kolom, ramah ATS), dengan tombol "Unduh CV" di situs
- Dua bahasa (Indonesia / English) dengan tombol ID/EN di situs dan di dashboard
- Formulir kontak; pesan masuk ke menu **Pesan** di dashboard
- Statistik kunjungan 30 hari (tanpa cookie, tanpa data pribadi)
- Riwayat revisi (30 versi terakhir), backup/restore JSON, pengelola file Storage
- Pratinjau link (judul, deskripsi, foto) saat situs dibagikan di WhatsApp, LinkedIn, dan lainnya
- Situs tetap tampil dari cache saat Supabase sedang tidak bisa dihubungi

## Yang dibutuhkan

- Akun [Supabase](https://supabase.com) (paket gratis cukup)
- Akun [Vercel](https://vercel.com) (paket gratis cukup)
- Salinan source code ini di GitHub/GitLab milik Anda

## Instalasi (±10 menit)

### 1. Buat proyek Supabase
1. Masuk ke Supabase → **New project**. Isi nama dan password database, pilih region terdekat (mis. Singapore).
2. Setelah proyek siap, buka **Project Settings → API** (atau **API Keys**) dan salin:
   - **Project URL** (contoh: `https://abcd1234.supabase.co`)
   - **anon public key**

> Jangan pernah memakai `service_role` key di sini. Key itu rahasia dan tidak dibutuhkan.

### 2. Deploy ke Vercel
1. Di Vercel → **Add New → Project**, impor repository ini.
2. Di bagian **Environment Variables**, tambahkan:

   | Nama | Nilai |
   |---|---|
   | `REACT_APP_SUPABASE_URL` | Project URL dari langkah 1 |
   | `REACT_APP_SUPABASE_ANON_KEY` | anon public key dari langkah 1 |

3. Klik **Deploy**.

> Mengubah environment variables setelah deploy? Jalankan **Deployments → Redeploy** agar nilainya terpakai.

### 3. Jalankan wizard instalasi
1. Buka `https://domain-anda/admin`.
2. Masukkan **email admin**. Wizard membuat SQL yang sudah berisi email tersebut.
3. Klik **Salin SQL** → **Buka SQL Editor** → tempel → **Run**.
4. Kembali ke wizard, klik **Periksa instalasi**.
5. Buat password akun admin. Jika Supabase meminta konfirmasi email, klik tautan di email (atau **Authentication → Users → Confirm user** di Supabase).
6. Masuk, ubah konten, lalu klik **Simpan**. Situs langsung berubah.

Disarankan setelah itu: Supabase → **Authentication → Sign In / Providers** → matikan **Allow new users to sign up**.

## Memperbarui ke versi baru

1. Tarik/salin source code terbaru ke repository Anda; Vercel akan deploy ulang otomatis.
2. Buka `/admin`. Jika versi database perlu diperbarui, wizard menampilkan **Perbarui database**: salin SQL, jalankan di SQL Editor, lalu klik **Periksa instalasi**. SQL aman dijalankan berulang dan tidak menghapus konten.

## Keamanan

- Pengunjung hanya bisa **membaca** konten.
- Hanya akun dengan email admin (yang dimasukkan saat instalasi) yang bisa menyimpan konten dan mengelola file. Aturan ini ditegakkan oleh Row Level Security di database, bukan hanya di tampilan.
- Mengganti email admin: jalankan ulang `public/setup.sql` dengan email baru (aman dijalankan berulang).

## Menjalankan secara lokal

```bash
cp .env.example .env.local   # isi URL dan anon key
pnpm install
pnpm start                   # http://localhost:3000, dashboard di /admin
pnpm test
pnpm run build               # hasil di folder build/
```

Dibangun dengan Vite. Di Vercel, preset **Create React App** atau **Vite** sama-sama bisa dipakai (output: `build`).

## Struktur singkat

| Path | Isi |
|---|---|
| `src/components/Home.jsx`, `Header.jsx` | Situs publik |
| `src/components/Dashboard.jsx`, `dashboard/` | Dashboard `/admin` dan wizard instalasi |
| `src/components/CvPage.jsx` | Halaman CV siap cetak `/cv` |
| `src/data/i18n.js` | Teks antarmuka Indonesia / English |
| `middleware.js`, `src/lib/seo.js` | Tag pratinjau link untuk bot media sosial |
| `src/data/templates.js` | Template per profesi |
| `src/data/defaultContent.js` | Konten contoh sebelum admin menyimpan |
| `src/lib/content.js` | Baca/simpan ke Supabase, upload, backup |
| `public/setup.sql` | Skema database + aturan akses |

## Lisensi

Lihat [LICENSE.md](LICENSE.md).
