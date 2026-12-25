# Menyiapkan edisi SaaS (untuk operator)

Edisi SaaS menjalankan banyak situs pengguna dari **satu** deployment Vercel dan **satu** proyek Supabase.
Edisi self-host (yang dijual sebagai lisensi) tetap bekerja seperti biasa selama `VITE_EDITION` tidak diisi.

## 1. Supabase
1. Buat proyek Supabase **baru**, terpisah dari situs pribadi atau instalasi self-host mana pun.
2. SQL Editor → tempel isi `supabase/saas/schema.sql` → **Run**. Aman dijalankan ulang.
3. Authentication → URL Configuration: isi **Site URL** dengan `https://app.kawancv.web.id` dan tambahkan `https://app.kawancv.web.id/users` dan `https://app.kawancv.web.id/admin` di Redirect URLs.
4. Authentication → Sign In / Providers: biarkan pendaftaran email **aktif** dan konfirmasi email **wajib**. Tautan masuk lewat email (magic link) ikut aktif bersama provider Email.
5. Login hanya email + password dan magic link. Biarkan provider Google (dan OAuth lain) nonaktif di Authentication → Sign In / Providers.
6. Email: pengiriman email bawaan Supabase dibatasi beberapa email per jam. Sebelum beta, pasang SMTP sendiri (Authentication → Emails → SMTP), misalnya Resend atau Brevo.
7. Siapkan kotak surat `halo@kawancv.web.id`. Alamat ini tercantum di halaman Syarat, Privasi, dan footer pemasaran.

## 2. Vercel
Environment variables:

| Nama | Nilai |
|---|---|
| `REACT_APP_SUPABASE_URL` | URL proyek SaaS |
| `REACT_APP_SUPABASE_ANON_KEY` | anon key proyek SaaS |
| `VITE_EDITION` | `saas` |
| `VITE_SAAS_ROOT_DOMAIN` | `kawancv.web.id` |
| `SUPABASE_SERVICE_ROLE_KEY` | service role key proyek SaaS (**rahasia**, hanya server) |
| `SAAS_VERCEL_TOKEN` | token Vercel (Account Settings → Tokens) dengan akses ke proyek ini (**rahasia**) |
| `SAAS_VERCEL_PROJECT_ID` | Project Settings → General → Project ID |
| `SAAS_VERCEL_TEAM_ID` | hanya jika proyek milik tim (Team Settings → Team ID) |

| `MIDTRANS_SERVER_KEY` | Midtrans → Settings → Access Keys → Server Key (**rahasia**) |
| `MIDTRANS_PRODUCTION` | `true` untuk transaksi sungguhan; kosong/`false` = sandbox |
| `RESEND_API_KEY` | Resend → API Keys (**rahasia**) |
| `NOTIFY_FROM` | mis. `KawanCV <notifikasi@kawancv.web.id>` (domainnya harus terverifikasi di Resend) |
| `NOTIFY_WEBHOOK_SECRET` | string acak panjang (**rahasia**), sama dengan header webhook di Supabase |
| `ANTHROPIC_API_KEY` | Claude Console → API Keys (**rahasia**), untuk Asisten AI bila memakai Claude |
| `GEMINI_API_KEY` | Google AI Studio → Get API key (**rahasia**), untuk Asisten AI bila memakai Gemini |
| `CRON_SECRET` | string acak panjang (**rahasia**), untuk email pengingat paket berakhir (lihat 2c) |

Variabel server dipakai fungsi di `api/` (domain sendiri, hapus akun, pembayaran, notifikasi, asisten AI). Jangan beri awalan `VITE_`/`REACT_APP_`, nanti ikut terkirim ke browser.

Domains: tambahkan `kawancv.web.id` dan `app.kawancv.web.id`. Situs pengguna ada di `kawancv.web.id/<slug>`, jadi wildcard `*.kawancv.web.id` tidak diperlukan. Pasang wildcard hanya jika alamat lama `<slug>.kawancv.web.id` pernah dibagikan: aplikasi mengalihkannya ke `kawancv.web.id/<slug>`.

## 2b. Pembayaran Pro (Midtrans)
1. Daftar di Midtrans dan selesaikan verifikasi bisnis untuk mode produksi. Mulai dengan sandbox (kunci berawalan `SB-`).
2. Settings → Configuration:
   - **Payment Notification URL**: `https://app.kawancv.web.id/api/midtrans`
   - **Finish Redirect URL**: `https://app.kawancv.web.id/users?bayar=selesai` (dikirim juga per transaksi)
3. Isi `MIDTRANS_SERVER_KEY` (dan `MIDTRANS_PRODUCTION=true` saat siap), lalu redeploy.
4. Coba di sandbox: menu **Paket** → bayar → pakai simulator pembayaran Midtrans. Status di Riwayat pembayaran berubah menjadi Lunas, dan masa Pro bertambah.

Cara kerja (skema v15): sekali bayar. Setiap paket punya satu harga, dan pesanan yang lunas membuat paket aktif selamanya: Pro tanpa tanggal akhir, Agensi/Institusi sampai 31-12-9999. Pesanan bulanan/tahunan dari sebelum v15 tetap berlaku sampai masa aktifnya habis. Notifikasi Midtrans hanya dipercaya kalau tanda tangannya cocok dengan server key, dan setiap pesanan hanya diterapkan sekali. Harga diatur dari panel admin, tab Harga (tabel `plan_catalog`).

Masa aktif per paket (skema v22): kolom `plan_catalog.months` (kosong = selamanya) diatur di tab Harga dan disalin ke `payments.months` saat pesanan dibuat. Pro dan Lite diset 12 bulan; Agensi/Institusi tetap selamanya. Pembelian ulang paket yang sama menambah masa aktif dari tanggal berakhir. Saat v22 dijalankan, pembeli Pro/Lite selamanya diubah menjadi 12 bulan sejak tanggal bayar (`cvcms_annualize_lifetime`, sekali jalan, tercatat di `cvcms_migrations`); situs yang tanggal bayarnya lebih dari 12 bulan lalu langsung tidak tayang. Situs tanpa tanggal akhir yang diatur operator tanpa pembayaran tidak diubah.

Masa tenggang dan pemberitahuan (skema v23): situs yang diubah oleh v22 mendapat masa aktif minimal 30 hari sejak skema dijalankan (`cvcms_grace_lifetime`, sekali jalan), sehingga tidak ada situs yang langsung mati. Pemiliknya menerima satu email pemberitahuan perubahan lewat cron harian (`plan_change_notices`, jenis pengingat `change`), lalu pengingat biasa 7 hari dan 1 hari sebelum berakhir. Email hanya terkirim bila `RESEND_API_KEY`, `NOTIFY_FROM`, dan `CRON_SECRET` sudah diatur di Vercel.

Kredit paket berjangka (skema v24): saat pindah ke paket lain, sisa masa aktif paket berjangka menjadi potongan harga (harga paket saat ini × sisa hari / masa aktif paket, `cvcms_site_credit`), dan paket baru aktif mulai hari pembayaran. Perpanjangan paket yang sama membayar harga penuh dan menambah masa aktif dari tanggal berakhir.

Paket Gratis, Lite, Pro (skema v25): Gratis tanpa batas waktu untuk menyusun situs dan pratinjau, tetapi situs tidak tampil publik. Lite Rp50.000 per tahun membuat situs tampil publik dengan fitur Pro tanpa domain sendiri; Pro Rp100.000 per tahun menambah domain sendiri. Saat v25 dijalankan (sekali, `cvcms_migrations` "v25-free"): harga dan fitur diatur, paket bernama Lite yang sudah ada dipakai ulang, dan akun baru tidak lagi mendapat masa tayang 30 hari. Akun yang sudah ada tetap tayang sampai masa cobanya habis. Harga dan fitur selanjutnya diatur dari tab Harga.

Paket Starter (skema v27, `cvcms_migrations` "v27-starter"): tidak ada lagi paket gratis yang dijual. Baris `trial` tetap ada sebagai dasar sebelum membeli paket ("Tanpa paket": menyusun dan pratinjau, tidak tampil publik) dan tidak ditampilkan sebagai kartu harga. Starter Rp25.000 untuk 6 bulan memakai fitur dasar yang sama dan membuat situs tampil publik. Urutan kartu: Starter, Lite, Pro.

Trial 30 hari (skema v28, `cvcms_migrations` "v28-trial"): baris `trial` menjadi "Trial". Setiap akun mendapat satu kali tayang publik 30 hari sejak situs pertamanya, dengan fitur yang sama dengan Starter. Setelah itu situs hanya bisa disusun dan dipratinjau sampai membeli paket. Saat v28 dijalankan, akun yang mendaftar sejak v25 dan belum pernah punya paket (`cvcms_grant_trial`) mendapat 30 hari mulai saat itu. Kartu harga: Trial, Starter, Lite, Pro.

Domain .my.id saja (skema v29, `cvcms_migrations` "v29-myid"): domain sendiri yang baru dihubungkan atau diganti harus berakhiran .my.id (`myId` di `src/lib/domains.js`, dan `cvcms_touch_draft` menolak yang lain di database). Domain selain .my.id yang terhubung sebelum v29 tetap melayani. Deskripsi paket Pro diperbarui.

Templat Lite (skema v30, `cvcms_migrations` "v30-lite"): Lite berisi 20 templat situs (`LITE_TEMPLATES`, termasuk semua templat Starter) dan 12 templat CV yang ada sekarang (`LITE_CV_TEMPLATES`); Pro membuka semua templat. Situs Lite yang sudah terbit dengan templat khusus Pro tetap tampil dengan templat itu (`sites.kept_template`) sampai diterbitkan ulang. Templat CV baru tidak otomatis masuk Lite: centang di tab Harga bila Lite perlu mendapatkannya (sampai 20).

Masa berlaku (skema v31, `cvcms_migrations` "v31-terms"): Trial 15 hari (`TRIAL_DAYS`, `cvcms_trial_site`), Starter 3 bulan, Lite 6 bulan, Pro 1 tahun. Paket yang sudah dibeli dan trial yang sedang berjalan tetap memakai tanggal berakhirnya; masa baru berlaku untuk pembelian dan perpanjangan berikutnya.

Fitur per paket (skema v16): yang membedakan paket adalah fiturnya, diatur per paket di tab Harga (kolom `plan_catalog.features`): template situs dan CV yang boleh dipakai, batas item portofolio, video, unggah CV PDF, domain sendiri, dua bahasa, notifikasi email, sembunyikan lencana, penyimpanan (MB), kuota AI (per hari/bulan), riwayat revisi, lama statistik, dan impor CSV (Agensi/Institusi). Kunci yang tidak diisi memakai nilai masa coba. Database yang menegakkan semuanya (`cvcms_site_features`): terbit, halaman publik, kuota unggah, revisi, statistik, domain, AI, dan notifikasi. Naik paket (hanya dari paket selamanya ke paket yang lebih mahal) membayar selisih: harga paket baru dikurangi harga paket yang dimiliki saat ini menurut katalog (`cvcms_quote`, minimal Rp1.000). Paket yang dibeli tercatat di `sites.package` / `agencies.package`; pembeli dari sebelum v16 dianggap memiliki paket sesuai jenisnya.

## 2b-2. Pembayaran manual: QRIS dan transfer bank (skema v14)
Tidak perlu kunci apa pun. Di panel admin, tab **Metode bayar**, tambahkan metode:
- jenis (Transfer bank atau QRIS) dan nama metode;
- untuk bank: nama bank, nomor rekening, dan nama pemilik rekening;
- untuk QRIS: gambar QRIS;
- logo bank (opsional), biaya admin dalam rupiah (ditambahkan ke harga paket), dan urutan tampil.

Metode bisa disembunyikan sementara atau dihapus. Pesanan yang sudah ada tetap menyimpan nama dan nomor rekening metodenya.

Begitu ada satu metode aktif, tombol harga di menu **Paket** membuka pilihan cara bayar: otomatis lewat Midtrans, atau salah satu metode manual. Pengguna lalu melihat nomor rekening atau QRIS dan jumlah yang harus ditransfer, lalu mengunggah bukti (JPG/PNG/WebP/PDF, maksimal 5 MB). Bukti disimpan di bucket privat `payment-proofs`: hanya pemilik situs dan operator yang bisa membukanya. Di tab **Pembayaran**, filter **Perlu dicek** menampilkan pesanan yang sudah ada buktinya. Klik **Bukti** untuk melihatnya, lalu **Setujui** (paket langsung aktif, sama seperti lewat Midtrans) atau **Tolak** dengan alasan yang dilihat pengguna. Setiap situs paling banyak punya 3 pesanan manual yang menunggu.

Metode yang aktif (skema v20): di panel admin, tab **Metode bayar**, setiap metode punya saklar **Aktif**, termasuk Midtrans. Metode yang dimatikan tidak tampil di menu Paket dan pesanan baru lewat metode itu ditolak server; pesanan yang sudah dibuat tetap diproses. Bila semua metode mati, panel memberi peringatan dan pengguna tidak bisa membeli paket. Checkout Midtrans dibatasi 5 pesanan belum dibayar per situs per jam.

Kelas akun (skema v21): **Admin** (operator, hanya lewat `scripts/create-accounts.mjs`), **Tester**, dan **Pengguna**. Di tab **Pengguna**, admin menjadikan akun tester atau mengembalikannya jadi pengguna biasa, dan memberi tester paket apa pun tanpa bayar. Tester mendapat semua fitur pengguna, ditambah fitur yang masih diuji. Situs tester tidak tampil di galeri dan sitemap, dan tidak dihitung di statistik bisnis. Di tab **Fitur**, setiap fitur punya status Mati, Tester saja, atau Semua pengguna. Fitur baru didaftarkan di `feature_flags` lewat `schema.sql`, lalu dicek di kode dengan `featureOn(key)`.

## 2c. Notifikasi email pesan masuk (Pro, Resend)
1. Resend → Domains: tambahkan dan verifikasi `kawancv.web.id`, dengan catatan DNS dari Resend. Buat API key.
2. Isi `RESEND_API_KEY`, `NOTIFY_FROM`, `NOTIFY_WEBHOOK_SECRET` di Vercel, lalu redeploy.
3. Supabase → Database → Webhooks → **Create a new hook**:
   - Table `site_messages`, event **Insert**
   - Type **HTTP Request**, method POST, URL `https://app.kawancv.web.id/api/notify`
   - HTTP Headers: `Authorization` = `Bearer <NOTIFY_WEBHOOK_SECRET>`
4. Email hanya dikirim untuk situs Pro. Reply-To diisi email pengunjung, jadi pemilik situs bisa langsung membalas. Pemilik bisa mematikannya di menu Fitur → Notifikasi email.
5. Pengingat paket berakhir: isi `CRON_SECRET` di Vercel. Vercel Cron (`vercel.json` → `crons`) memanggil `/api/cron` setiap hari pukul 08.00 WIB dan mengirim email 7 hari dan 1 hari sebelum Pro, masa coba, atau paket Agensi/Institusi berakhir. Setiap pengingat hanya dikirim sekali (tabel `reminders_sent`); yang gagal dicoba lagi besoknya. Cron yang sama mengingatkan 7 hari dan 1 hari sebelum masa coba gratis 30 hari berakhir.

Masa coba (skema v12): tidak ada paket gratis selamanya. Setiap akun mendapat 30 hari (`sites.trial_until`, dihitung per akun lewat tabel `trial_starts`) dengan fitur dasar. Setelah itu situs tanpa Pro tidak tampil publik (`get_public_site`, sitemap, galeri, formulir kontak), tetapi isi dan dashboard tetap ada. Situs yang sudah ada saat v12 dijalankan mendapat 30 hari sejak saat itu. Coba Pro 14 hari dihapus. Sejak v16 isi masa coba adalah paket "Masa coba" (id `trial`, harga 0, selalu aktif) yang fiturnya bisa diatur di tab Harga.

## 2d. Asisten AI (Claude atau Gemini)
1. Pilih penyedia di panel admin: **Asisten AI** (skema v35, tabel `ai_settings`). Bawaan: Claude.
   - Claude: buat API key di Claude Console (console.anthropic.com → API Keys), isi `ANTHROPIC_API_KEY` di Vercel.
   - Gemini: buat API key di Google AI Studio (aistudio.google.com → Get API key), isi `GEMINI_API_KEY` di Vercel.
   - Redeploy setelah mengisi key. API key tidak pernah disimpan di database; panel admin hanya menyimpan penyedia dan nama model.
   - Klik **Uji koneksi** sebelum Simpan: satu permintaan kecil dengan pilihan yang sedang tampil (tanpa memakai kuota pengguna). Bila gagal, pesan menyertakan detail dari Claude/Gemini (mis. key salah, model tidak ada). Kegagalan saat dipakai pengguna juga tercatat di log Vercel (`ai gemini/<model> <tugas>: …`, tanpa isi teks pengguna).
   - Key Gemini yang salah, region yang tidak didukung, atau billing yang belum aktif membuat pengguna melihat "Asisten AI belum dikonfigurasi dengan benar". Setiap permintaan AI dihentikan setelah 50 detik (batas fungsi 60 detik) dan kuotanya dikembalikan.
   - Kolom Model boleh dikosongkan: Claude memakai `claude-opus-5-5`, Gemini memakai `gemini-3.6-flash` (`src/lib/aiModels.js`). Isi nama model lain (mis. `gemini-4-neon`) bila ingin; nama yang salah membuat AI menjawab "Model AI tidak ditemukan".
2. Jalankan ulang `supabase/saas/schema.sql` versi terbaru (pencatat kuota: `cvcms_ai_take` / `cvcms_ai_refund`).
3. Kuota per situs diatur per paket di panel admin: **Harga paket → Ubah → Kuota Asisten AI** (angka, per hari atau per bulan kalender; 0 = AI mati). Sejak v34: Trial 1, Starter 3, Lite 6, Pro 10 per bulan; Agensi dan Institusi 30 per hari. Permintaan yang gagal dijawab AI dikembalikan ke kuota. Untuk Claude ada fallback sisi server bila permintaan ditolak filter keamanan; untuk Gemini permintaan yang diblokir filter keamanan dijawab "AI tidak dapat memproses teks ini".
4. Pasang batas pengeluaran bulanan di Claude Console (Limits) atau di Google Cloud Billing (budget) sebagai pengaman biaya.

## 2e. Paket Agensi dan API publik
- Tidak ada pengaturan tambahan: Agensi memakai Midtrans yang sama. Jalankan ulang `supabase/saas/schema.sql` (versi 7).
- Setelah pembayaran Agensi lunas, masa Agensi akun bertambah (tabel `agencies`) dan semua situs milik akun itu menjadi plan `business` sampai tanggal tersebut. Situs baru yang dibuat selama Agensi aktif langsung Pro. Batas: 10 situs (`cvcms_site_limit`, `AGENCY_SITES`). Kalau Agensi berakhir, situs tetap ada tetapi kembali ke fitur Gratis dan tidak bisa menambah situs.
- Undangan klien: pemilik membuat tautan `app.kawancv.web.id/users?undangan=<token>` (sekali pakai, 7 hari). Editor bisa mengubah draf, mengunggah file, membaca pesan dan statistik, menerbitkan, dan memakai Asisten AI. Pembayaran, domain, tim, dan hapus situs hanya untuk pemilik.
- Institusi (v9): pembayaran `institution-year` menaikkan batas akun menjadi 300 situs (`agencies.max_sites`). Impor CSV memakai `bulk_create_sites` (maks. 300 baris sekali impor) dan membuat tautan undangan yang berlaku 30 hari. "Serahkan situs" (`transfer_site`) memindahkan kepemilikan ke salah satu editor situs itu; domain sendiri harus dilepas dulu.
- White-label: nama/tautan di `agencies.brand_name`/`brand_url` (pemilik bisa mengubahnya, tautan wajib https). `get_public_site` menyertakannya sebagai `_brand` selama paket aktif.
- API publik: `GET https://app.kawancv.web.id/api/v1/profile?site=andi` (atau `?site=cv.andi.com`) mengembalikan nama, profesi, ringkasan, keahlian, tools, pengalaman, pendidikan, sertifikat, bahasa, email, media sosial, dan tautan situs/CV. Hanya situs yang terbit dan aktif; nomor telepon tidak disertakan.

## 3. Alamat
| Alamat | Isi |
|---|---|
| `app.kawancv.web.id/users` | Daftar, masuk, dan dashboard pengguna |
| `kawancv.web.id/<slug>` | Situs publik pengguna (versi yang sudah diterbitkan) |
| `kawancv.web.id/<slug>/cv` | CV pengguna |
| `kawancv.web.id` | Halaman pemasaran (juga tampil di `app.kawancv.web.id/`) |
| `/syarat`, `/privasi` | Syarat & Ketentuan dan Kebijakan Privasi (di domain mana pun) |
| `app.kawancv.web.id/admin` | Panel admin KawanCV (khusus akun operator). Tautan lama `/admin?undangan=…`, `?daftar`, `?ref=`, `?bayar=` dialihkan ke `/users`, dan `/admin/operator` ke `/admin` |

Domain sendiri: pengguna membuka menu **Domain** di dashboard, mengetik domainnya, lalu menambahkan catatan DNS yang ditampilkan (A `@` → IP Vercel dan CNAME `www` untuk domain utama; CNAME ke Vercel untuk subdomain; TXT bila Vercel meminta verifikasi). Tombol "Periksa lagi" menandai domain aktif setelah DNS benar; baru saat itu domain melayani situs. SSL dipasang otomatis oleh Vercel.

SEO: `/robots.txt` dan `/sitemap.xml` dibuat per domain oleh `api/seo.js`. Sitemap `kawancv.web.id` memuat semua situs terbit (`/<slug>` dan `/<slug>/cv`); situs dengan domain sendiri aktif masuk sitemap domainnya sendiri. Setiap halaman situs memasang tag canonical ke alamat utamanya (domain sendiri bila aktif), dan `app.kawancv.web.id` tidak diindeks.

Untuk mencoba tanpa domain: `http://localhost:3000/<slug>` atau `http://localhost:3000/?site=<slug>`.

## 4. Operator
Cara cepat: akun admin (operator) dan akun tester sekaligus, dengan password acak yang dicetak sekali:
```sh
SUPABASE_URL=https://xxxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=<service role key> \
  node scripts/create-accounts.mjs admin@domain-anda.com tester@domain-anda.com
```
Tester mendapat situs `uji-coba` (slug bisa diganti lewat argumen ketiga) dengan paket Agensi 1 tahun, jadi semua fitur Pro, tambah situs, dan undang klien bisa dicoba tanpa membayar. Menjalankan skrip lagi mengganti password keduanya. Jalankan dari komputer Anda sendiri; jangan simpan service key di file.

Atau manual, jadikan akun Anda operator (sekali saja, lalu keluar dan masuk lagi agar berlaku):
```sql
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"operator"}' where email = 'email-anda@contoh.com';
```
Panel admin di `/admin` berisi daftar akun dan situs (cari email, alamat, atau domain), tombol Nonaktifkan/Aktifkan situs, dan laporan penyalahgunaan dari tombol "Laporkan situs ini" di footer setiap situs. Situs yang dinonaktifkan langsung hilang dari publik, dan pemiliknya tidak bisa menerbitkan.

Tab lain di panel operator:
- **Ringkasan**: angka utama (akun, situs, Pro, pendapatan 30 hari, kunjungan, AI) dan tabel penghasilan per bulan 12 bulan terakhir.
- **Pengguna**: semua akun dengan tanggal daftar, terakhir masuk, jumlah situs, situs Pro, total bayar, dan masa Agensi/Institusi.
- **Pembayaran**: semua pesanan (menunggu, lunas, gagal, kedaluwarsa) dengan akun dan situsnya, total lunas, dan tombol Unduh CSV untuk pembukuan.
- **Harga** (skema v13): tambah, ubah, sembunyikan, dan tampilkan lagi paket (tabel `plan_catalog`). Paket baru memilih jenis Perorangan, Agensi, atau Institusi (jumlah situs per akun). Yang diatur adalah nama, deskripsi, harga sekali bayar (v15), jumlah situs (Agensi/Institusi), urutan tampil, serta template dan fitur (v16). Paket "Masa coba" hanya bisa diubah nama, deskripsi, dan fiturnya. Jenis paket yang sudah ada tidak bisa diubah. Paket tidak bisa dihapus permanen: yang disembunyikan tidak tampil dan tidak bisa dibeli, tetapi pembeli lama tetap aktif dan riwayat pembayaran tetap menyebut namanya. Setiap pesanan menyimpan paket dan jumlah situsnya saat checkout, jadi perubahan harga tidak mengubah pesanan yang sudah dibuat. `DEFAULT_PLANS` di `src/lib/plans.js` hanya cadangan bila tabel tidak terbaca.

Tab **Galeri**: situs yang pemiliknya memilih "Ikut galeri" (menu Fitur Situs) menunggu persetujuan di sini, dan baru tampil di bagian "Contoh situs pengguna" di halaman pemasaran setelah Anda klik Setujui. Bagian itu tersembunyi selama galeri kosong.

Referral dihapus di skema v18. Database lama tetap menyimpan kolomnya (tidak dipakai lagi), jadi tidak ada data yang hilang.

Tindakan lain masih lewat SQL Editor:
```sql
-- Beri Pro tanpa batas waktu (mis. untuk mitra); pro_until null = tanpa akhir
update public.sites set plan = 'pro', pro_until = null where slug = 'nama';
-- Beri Pro sampai tanggal tertentu
update public.sites set plan = 'pro', pro_until = '2027-12-31' where slug = 'nama';
-- Lepas domain sendiri yang diklaim tapi tak pernah diverifikasi (mencegah "parkir" domain orang lain)
update public.sites set custom_domain = null where custom_domain = 'nama.com' and domain_verified_at is null;
-- lalu hapus juga domainnya dari proyek di Vercel → Settings → Domains
```

Paket (ditegakkan di database, lihat `cvcms_pro_violations` dan `cvcms_free_content`):
- Gratis tidak bisa **menerbitkan** template Pro, template CV Pro, CV PDF unggahan, lebih dari 6 item portofolio, atau dua bahasa. Pesan error menyebutkan fitur mana yang perlu diganti.
- Saat Pro berakhir, situs publik otomatis tampil dengan fitur Gratis dan domain sendiri berhenti melayani. Isi situs tidak dihapus.
- Statistik: Gratis 7 hari, Pro 365 hari.

Perlindungan bawaan:
- Formulir kontak: paling banyak 5 pesan per IP per 10 menit dan 20 pesan per situs per jam. Laporan: 3 per IP per 10 menit, 30 per situs per jam. IP hanya disimpan sebagai hash selama 1 hari (`cvcms_hits`).
- Alamat terlarang: nama layanan, merek dan bank, serta kata judi/porno/kasar (`cvcms_slug_reserved`). Mengubah daftar ini tidak memengaruhi situs yang sudah ada.
- Hapus akun (menu Pengaturan → Akun) lewat `api/account.js`: file Storage, domain di Vercel, lalu user Supabase. Data lain ikut terhapus berantai. Butuh `SUPABASE_SERVICE_ROLE_KEY`.

## 5. Test
- `pnpm test` — unit test, termasuk lapisan data mode SaaS dengan Supabase tiruan.
- `pnpm run test:db` — test isolasi antar-tenant di Postgres lokal sementara (butuh `initdb`, `pg_ctl`, dan `psql`).
  Wajib lolos setiap kali `supabase/saas/schema.sql` diubah.
- CI (`.github/workflows/ci.yml`) menjalankan keduanya, ditambah build kedua edisi dan pemindaian rahasia di bundle, di setiap push ke `main` dan setiap pull request. Pull request juga diuji upgrade skema dari versi di `main`.
  Aktifkan di GitHub → Settings → Branches → aturan untuk `main` → **Require status checks to pass** → centang `test`, supaya perubahan yang gagal tidak bisa digabung.

## 6. Daftar periksa peluncuran beta
Centang semuanya sebelum mengundang pengguna pertama.

Pemeriksaan otomatis (hanya membaca; memakai URL dan anon key publik, tanpa kunci rahasia):

```sh
REACT_APP_SUPABASE_URL=https://xxxx.supabase.co REACT_APP_SUPABASE_ANON_KEY=... npm run smoke -- <slug-tester>
```

Skrip ini memeriksa versi skema, wajib verifikasi email, tabel privat tertutup untuk publik, katalog paket, halaman utama, `/users`, `/admin`, `robots.txt`, `sitemap.xml`, situs dan API profil tester, variabel Vercel untuk pembayaran, AI, dan domain (HTTP 503 berarti belum diisi), serta tidak ada kunci rahasia di JavaScript browser. Pembayaran sungguhan, email, domain sendiri, cron, SMTP, dan kunci Midtrans Production tetap dicek manual di bawah.

**Akun dan biaya**
- [ ] Vercel **Pro**: paket Hobby hanya untuk penggunaan non-komersial, sedangkan KawanCV menerima pembayaran.
- [ ] Supabase **Pro** (backup harian, tanpa jeda proyek saat sepi). Proyek terpisah dari situs pribadi.
- [ ] Ganti semua kunci yang pernah tersalin ke tempat lain (chat, catatan, tangkapan layar): Supabase secret key, lalu perbarui di Vercel.

**Supabase**
- [ ] Jalankan `supabase/saas/schema.sql` terbaru; dashboard tidak mau jalan bila versinya kurang.
- [ ] Auth → URL Configuration sesuai bagian 1. Auth → SMTP: pakai SMTP sendiri (mis. Resend), karena email bawaan Supabase dibatasi beberapa per jam.
- [ ] Storage bucket `media`: batas ukuran file 50 MB.
- [ ] Database Webhook pesan masuk (bagian 2c).
- [ ] Buat akun operator dengan `scripts/create-accounts.mjs` (bagian 4).

**Vercel**
- [ ] Semua variabel di bagian 2 terisi untuk Production, termasuk `CRON_SECRET`. Redeploy setelah mengubahnya.
- [ ] Domain `kawancv.web.id` dan `app.kawancv.web.id` aktif dengan SSL.
- [ ] Settings → Cron Jobs: `/api/cron` terdaftar. Jalankan sekali dengan tombol **Run** dan pastikan hasilnya `{"sent":…,"failed":0}`.

**Pembayaran dan email**
- [ ] Midtrans: kunci **Production** (bukan Sandbox), `MIDTRANS_PRODUCTION=true`, Notification URL dan Finish URL sesuai bagian 2b.
- [ ] Resend: domain `kawancv.web.id` terverifikasi (SPF dan DKIM hijau).

**Hukum**
- [ ] Syarat & Ketentuan dan Kebijakan Privasi ditinjau ahli hukum (UU PDP), termasuk bagian AI, pembayaran, dan Agensi/Institusi.
- [ ] Kotak surat `halo@kawancv.web.id` aktif dan dipantau.

**Mesin pencari**
- [ ] Google Search Console: tambahkan properti domain `kawancv.web.id`, lalu kirim `https://kawancv.web.id/sitemap.xml`.
- [ ] Buka `https://kawancv.web.id/robots.txt` dan `https://app.kawancv.web.id/robots.txt` (yang kedua harus `Disallow: /`).

**Asisten AI dan pengaturan admin (v36)**
- [ ] Jalankan ulang `schema.sql` versi 36; di panel admin, tombol Midtrans on/off dan **Simpan** di menu Asisten AI berhasil tanpa error.
- [ ] Menu **Asisten AI** → pilih penyedia → **Uji koneksi** berhasil. Untuk Gemini, pakai key dari proyek Google yang billing-nya aktif (tingkat gratis boleh memakai data untuk melatih model).
- [ ] Teks paket Trial di **Harga paket** tidak lagi menyebut "fitur Starter" (database lama masih menyimpan teks itu; ubah lewat Ubah).
- [ ] Coba keempat fitur AI dengan akun tester (perbaiki bio, terjemah, cek ATS, impor PDF); kuota berkurang dan kembali bila AI gagal.

**Uji alur nyata (di produksi, dengan akun tester)**
- [ ] Daftar → verifikasi email → pilih alamat → terbit → buka `kawancv.web.id/<slug>` dan `/<slug>/cv`.
- [ ] Kirim pesan dari formulir kontak; email notifikasi masuk (situs Pro).
- [ ] Bayar paket Starter dengan nominal asli (Midtrans dan transfer manual); status menjadi Lunas, kuitansi bisa dicetak.
- [ ] Hubungkan domain sendiri, tombol "Periksa lagi" menandainya aktif.
- [ ] Bagikan tautan situs di WhatsApp: pratinjau menampilkan nama dan foto.
- [ ] Akun Trial: unggah video ditolak, unggahan melebihi kuota penyimpanan paket ditolak.
- [ ] Panel operator: tab Ringkasan terisi, suspend dan aktifkan kembali situs tester.
