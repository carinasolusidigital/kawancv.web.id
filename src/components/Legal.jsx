import React, { useEffect, useState } from "react";
import { ROOT_DOMAIN } from "../lib/edition";
import { planCatalog } from "../lib/content";
import { catalogFrom, durationLabel, trialDays } from "../lib/plans";
import { LpFooter, LpNav, contactEmail } from "./Landing";

// SaaS: /syarat and /privasi. Plain text the operator should have reviewed before launch.
const UPDATED = "26 Desember 2026";
const root = ROOT_DOMAIN || "kawancv.web.id";

// v32: the trial length and package runs come from the catalog (admin panel), so the terms never disagree with the price page.
const terms = (catalog) => {
  const sold = catalog.filter((x) => x.active && x.kind !== "trial");
  const runs = sold.filter((x) => x.months || x.days).map((x) => `${x.name} ${durationLabel(x.months, x.days)}`).join(", ");
  return [
  ["Tentang layanan", [
    `KawanCV ("kami") menyediakan layanan untuk membuat situs CV dan portofolio di alamat ${root} dan domain yang Anda hubungkan. Dengan membuat akun, Anda menyetujui Syarat & Ketentuan ini dan Kebijakan Privasi kami.`,
  ]],
  ["Akun", [
    "Anda wajib memberikan alamat email yang benar dan menjaga kerahasiaan kata sandi Anda. Satu akun untuk satu orang.",
    "Anda harus berusia minimal 17 tahun, atau mendapat izin orang tua/wali.",
  ]],
  ["Konten Anda", [
    "Isi situs (teks, foto, berkas CV, dan lainnya) tetap milik Anda. Anda memberi kami izin terbatas untuk menyimpan dan menampilkannya agar layanan berjalan.",
    "Anda bertanggung jawab atas kebenaran isi situs Anda, dan memastikan Anda berhak memakai foto, logo, dan materi yang diunggah.",
  ]],
  ["Yang dilarang", [
    "Situs tidak boleh dipakai untuk: penipuan atau phishing (termasuk meminta kata sandi, data kartu, atau OTP); mengaku sebagai orang atau lembaga lain; perjudian; pornografi; ujaran kebencian; menyebarkan data pribadi orang lain tanpa izin; malware; spam; atau hal lain yang melanggar hukum Indonesia.",
    "Kami dapat menonaktifkan situs atau akun yang melanggar, dengan atau tanpa pemberitahuan lebih dulu. Siapa pun dapat melaporkan situs lewat tautan \"Laporkan\" di bagian bawah setiap situs.",
  ]],
  ["Alamat dan domain", [
    "Alamat situs dipilih saat mendaftar dan tidak dapat dipindahtangankan. Alamat tertentu (misalnya nama merek atau kata terlarang) tidak dapat dipakai.",
    "Domain sendiri yang dapat dihubungkan hanya domain .my.id. Domain sendiri tetap milik Anda dan menjadi tanggung jawab Anda di penyedia domain. Domain yang tidak pernah diverifikasi dapat kami lepaskan.",
  ]],
  ["Paket dan pembayaran", [
    `Setiap akun mendapat satu Trial ${trialDays(catalog)} hari: situs tampil publik dengan fitur dan kuota yang tercantum pada paket Trial di halaman Harga. Setelah Trial berakhir, akun tetap dapat dipakai tanpa batas waktu untuk menyusun situs dan melihat pratinjaunya, tetapi situs tidak dapat dibuka publik sebelum membeli paket. Paket (${sold.map((x) => x.name).join(", ")}) dibayar sekali lewat Midtrans atau transfer manual, tanpa tagihan otomatis.${runs ? ` Masa aktif sejak pembayaran: ${runs}; dapat diperpanjang dengan membayar lagi.` : ""} Paket tanpa masa aktif berlaku selama layanan KawanCV beroperasi. Masa coba dan paket yang dimulai sebelum perubahan ini tetap berlaku sampai masa aktifnya habis.`,
    "Saat masa aktif paket berakhir, situs tidak dapat dibuka publik sampai paket diperpanjang. Kami mengirim email pengingat 7 hari dan 1 hari sebelumnya. Isi Anda tidak dihapus, dasbor tetap bisa dipakai, dan situs langsung tampil lagi setelah pembayaran. Domain sendiri hanya tersedia pada paket yang menyertakannya (Pro, Agensi, Institusi) dan hanya menampilkan situs selama paket itu aktif.",
    "Paket Pro termasuk satu domain .my.id (misalnya namaanda.my.id) tanpa biaya tambahan selama Pro aktif. Kami mendaftarkannya atas nama pembeli sesuai ketentuan PANDI, sehingga pembeli perlu mengirim data yang diwajibkan (misalnya KTP). Nama domain mengikuti ketersediaan. Domain ikut diperpanjang selama Pro diperpanjang; bila Pro berakhir, domain tidak kami perpanjang dan dapat dilepas.",
    "Pembayaran yang sudah berhasil tidak dapat dikembalikan, kecuali terjadi kesalahan tagihan atau layanan tidak dapat kami sediakan. Hubungi kami untuk pengajuan.",
    "Perubahan harga diumumkan lebih dulu dan tidak berlaku untuk masa yang sudah dibayar. Layanan diberikan apa adanya, tanpa jaminan ketersediaan 100%.",
    "Paket Agensi: satu akun dapat mengelola hingga 10 situs dan mengundang klien sebagai editor. Pemilik akun bertanggung jawab atas isi semua situsnya dan atas izin dari orang yang datanya ditampilkan. Editor dapat mengubah dan menerbitkan situs yang diundangkan, dan aksesnya dapat dicabut pemilik kapan saja.",
    "Paket Institusi: institusi memiliki situs siswa yang dibuatnya dan bertanggung jawab memperoleh persetujuan siswa (atau orang tua/wali bagi yang belum dewasa) atas data yang diimpor. Situs dapat diserahkan ke siswa yang sudah menjadi editornya; setelah diserahkan, situs menjadi milik siswa sepenuhnya.",
  ]],
  ["Batas tanggung jawab", [
    "Sejauh diizinkan hukum, kami tidak bertanggung jawab atas kerugian tidak langsung akibat penggunaan layanan, termasuk hilangnya kesempatan kerja. Simpan salinan isi penting Anda (fitur unduh cadangan tersedia di dasbor).",
  ]],
  ["Mengakhiri layanan", [
    "Anda dapat menghapus akun kapan saja dari dasbor (Pengaturan → Akun). Situs, data, dan berkas Anda akan dihapus permanen.",
  ]],
  ["Hukum yang berlaku", [
    "Syarat ini tunduk pada hukum Republik Indonesia. Kami dapat memperbarui syarat ini; perubahan penting akan diberitahukan lewat email atau dasbor.",
  ]],
];
};

const privacy = [
  ["Ringkasan", [
    "Kami hanya mengumpulkan data yang perlu untuk menjalankan situs Anda, tidak menjual data pribadi, dan Anda bisa menghapus semuanya kapan saja. Kebijakan ini mengikuti Undang-Undang No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP).",
  ]],
  ["Data yang kami proses", [
    "Akun: alamat email, kata sandi (disimpan dalam bentuk hash), waktu daftar dan masuk terakhir.",
    "Isi situs: semua yang Anda isi di dasbor, termasuk foto dan berkas CV. Bagian yang Anda terbitkan dapat dilihat publik.",
    "Pesan dari pengunjung: nama, email, dan isi pesan yang dikirim lewat formulir kontak situs Anda. Hanya Anda yang dapat membacanya.",
    "Laporan penyalahgunaan: alasan, keterangan, dan (bila diisi) email pelapor. Hanya pengelola yang dapat membacanya.",
    "Statistik: jumlah kunjungan per hari, tanpa data pribadi pengunjung.",
    "Pencegahan spam: alamat IP pengirim pesan atau laporan, disimpan hanya dalam bentuk hash selama paling lama 1 hari.",
    "Pembayaran: nomor pesanan, paket, jumlah, status, dan data transaksi dari Midtrans. Data kartu, rekening, dan e-wallet Anda diproses oleh Midtrans dan tidak kami simpan.",
  ]],
  ["Tujuan dan dasar pemrosesan", [
    "Data diproses untuk menjalankan layanan sesuai perjanjian dengan Anda (membuat akun, menyimpan dan menampilkan situs), menjaga keamanan (mencegah spam dan penyalahgunaan), dan memenuhi kewajiban hukum. Kami tidak memakai data Anda untuk iklan.",
  ]],
  ["Pihak yang membantu kami", [
    "Data disimpan di Supabase (basis data, masuk, dan penyimpanan berkas) dan situs disajikan lewat Vercel. Pembayaran diproses Midtrans. Notifikasi email untuk pengguna Pro dikirim lewat Resend, berisi nama, email, dan isi pesan pengunjung. Saat Anda memakai Asisten AI, teks atau PDF CV yang Anda kirim dikirim ke penyedia AI yang sedang kami gunakan, yaitu Anthropic (Claude) atau Google (Gemini), untuk menghasilkan jawaban, dan disimpan penyedia itu sementara sesuai kebijakan datanya. KawanCV sendiri tidak menyimpan teks atau PDF tersebut; hanya hasil yang Anda pakai dan simpan yang masuk ke situs Anda. Nama, profesi, foto, dan alamat situs Anda hanya tampil di galeri halaman utama KawanCV bila Anda memilih ikut galeri, dan bisa dimatikan kapan saja. Pada paket Agensi, pemilik akun melihat email editor yang diundang ke situsnya. Isi situs yang sudah terbit juga tersedia lewat API publik KawanCV (tanpa nomor telepon), sama seperti yang tampil di situs. Sebagian penyedia ini dapat menyimpan data di server di luar Indonesia, dengan perlindungan keamanan yang setara. Kami tidak membagikan data kepada pihak lain kecuali diwajibkan hukum.",
  ]],
  ["Berapa lama disimpan", [
    "Data akun dan isi situs disimpan selama akun aktif. Saat akun dihapus, situs, pesan, statistik, riwayat revisi, dan berkas Anda dihapus permanen. Catatan transaksi pembayaran tetap disimpan tanpa tautan ke akun, sesuai kewajiban perpajakan. Salinan cadangan penyedia infrastruktur dapat bertahan sementara sebelum terhapus otomatis.",
  ]],
  ["Hak Anda", [
    "Sesuai UU PDP, Anda berhak mengakses, memperbaiki, mendapatkan salinan, dan menghapus data pribadi Anda, serta menarik persetujuan. Sebagian besar bisa dilakukan sendiri di dasbor: ubah isi kapan saja, unduh cadangan, atau hapus akun. Untuk permintaan lain, hubungi kami.",
  ]],
  ["Keamanan", [
    "Koneksi selalu terenkripsi (HTTPS). Akses data dibatasi per akun di tingkat basis data, sehingga satu pengguna tidak dapat membaca data pengguna lain. Bila terjadi kebocoran data, kami akan memberi tahu Anda sesuai ketentuan UU PDP.",
  ]],
  ["Kontak", [
    `Pertanyaan atau permintaan terkait data pribadi: ${contactEmail}.`,
  ]],
];

export default function Legal({ page }) {
  const privacyPage = page === "privasi";
  const [catalog, setCatalog] = useState(catalogFrom);
  const title = privacyPage ? "Kebijakan Privasi" : "Syarat & Ketentuan";
  useEffect(() => {
    document.title = `${title} — KawanCV`;
  }, [title]);
  useEffect(() => {
    if (!privacyPage) planCatalog().then(setCatalog);
  }, [privacyPage]);
  return (
    <div className="lp">
      <LpNav />
      <main className="lp-section">
        <article className="lp-wrap narrow lp-legal">
          <h1>{title}</h1>
          <p className="lp-muted">Terakhir diperbarui: {UPDATED}</p>
          {(privacyPage ? privacy : terms(catalog)).map(([h, ps], i) => (
            <section key={h}>
              <h2>{i + 1}. {h}</h2>
              {ps.map((p) => <p key={p}>{p}</p>)}
            </section>
          ))}
        </article>
      </main>
      <LpFooter />
    </div>
  );
}
