import { isSaas } from "../../lib/edition";
// Static dashboard config: field sets, theme presets, menu sections.

export const labelFields = [
  { key: "eyebrow", label: "Teks pengantar bagian pembuka" },
  { key: "cta", label: "Tombol utama bagian pembuka" },
  { key: "about", label: "Judul bagian Tentang" },
  { key: "skills", label: "Judul bagian Keahlian" },
  { key: "tools", label: "Subjudul Alat" },
  { key: "education", label: "Judul bagian Pendidikan" },
  { key: "experience", label: "Judul bagian Pengalaman" },
  { key: "portfolio", label: "Judul bagian Portofolio" },
  { key: "contact", label: "Judul bagian Kontak" },
  { key: "certificates", label: "Judul bagian Sertifikat" },
  { key: "awards", label: "Judul bagian Penghargaan" },
  { key: "languages", label: "Judul bagian Bahasa" },
  { key: "testimonials", label: "Judul bagian Testimoni" },
];
export const timelineFields = [
  { key: "title", label: "Judul / Jabatan", tr: true },
  { key: "period", label: "Periode", hint: "Contoh: Juli 2026 - November 2026", half: true, tr: true },
  { key: "place", label: "Instansi", half: true },
];
export const themePresets = [
  { name: "Samudra", group: "dingin", accent: "#2563eb", accent2: "#06b6d4", sidebar: "#0b1220" },
  { name: "Laut Dalam", group: "dingin", accent: "#0284c7", accent2: "#2dd4bf", sidebar: "#04121f" },
  { name: "Kobalt", group: "dingin", accent: "#4f46e5", accent2: "#38bdf8", sidebar: "#0c0f2e" },
  { name: "Aurora", group: "dingin", accent: "#14b8a6", accent2: "#a855f7", sidebar: "#0b1324" },
  { name: "Neon", group: "dingin", accent: "#0891b2", accent2: "#a3e635", sidebar: "#05070d" },
  { name: "Mint", group: "dingin", accent: "#10b981", accent2: "#5eead4", sidebar: "#071a17" },
  { name: "Hutan", group: "dingin", accent: "#059669", accent2: "#84cc16", sidebar: "#06140f" },
  { name: "Lavender", group: "hangat", accent: "#7c3aed", accent2: "#ec4899", sidebar: "#140b26" },
  { name: "Anggur", group: "hangat", accent: "#9333ea", accent2: "#f43f5e", sidebar: "#1a0b1f" },
  { name: "Sakura", group: "hangat", accent: "#db2777", accent2: "#f9a8d4", sidebar: "#1f0d17" },
  { name: "Mawar", group: "hangat", accent: "#e11d48", accent2: "#fb7185", sidebar: "#1a0a10" },
  { name: "Lava", group: "hangat", accent: "#dc2626", accent2: "#f97316", sidebar: "#170807" },
  { name: "Senja", group: "hangat", accent: "#ea580c", accent2: "#f59e0b", sidebar: "#1a0f08" },
  { name: "Emas", group: "hangat", accent: "#ca8a04", accent2: "#fde047", sidebar: "#12100a" },
  { name: "Kopi", group: "netral", accent: "#a16207", accent2: "#d6a35c", sidebar: "#1c140d" },
  { name: "Zaitun", group: "netral", accent: "#65a30d", accent2: "#bef264", sidebar: "#10140a" },
  { name: "Grafit", group: "netral", accent: "#475569", accent2: "#94a3b8", sidebar: "#0f172a" },
  { name: "Monokrom", group: "netral", accent: "#3f3f46", accent2: "#a1a1aa", sidebar: "#09090b" },
];
export const presetGroups = [
  { value: "all", label: "Semua" },
  { value: "dingin", label: "Dingin" },
  { value: "hangat", label: "Hangat" },
  { value: "netral", label: "Netral" },
];
// Sidebar menu, grouped. Order here = order in the sidebar.
export const navGroups = [
  { id: "main", label: "Utama" },
  { id: "content", label: "Isi Situs" },
  { id: "look", label: "Tampilan" },
  { id: "cv", label: "CV & Fitur" },
  { id: "system", label: "Pengaturan" },
];

export const sections = [
  { id: "overview", group: "main", label: "Ringkasan", icon: "bi-grid-1x2", color: "#2563eb", desc: "Gambaran singkat isi situs dan statistik kunjungan." },
  { id: "messages", group: "main", label: "Pesan", icon: "bi-inbox", color: "#ef4444", desc: "Pesan dari formulir kontak di situs Anda." },
  { id: "profile", group: "content", label: "Profil", icon: "bi-person-circle", color: "#2563eb", desc: "Foto, nama, bio, dan teks di halaman utama." },
  { id: "skills", group: "content", label: "Keahlian", icon: "bi-lightning-charge", color: "#8b5cf6", desc: "Kartu keahlian dan daftar alat." },
  { id: "timeline", group: "content", label: "Pendidikan & Karier", icon: "bi-mortarboard", color: "#f59e0b", desc: "Riwayat pendidikan dan pengalaman kerja." },
  { id: "portfolio", group: "content", label: "Portofolio", icon: "bi-collection", color: "#ec4899", desc: "Proyek berupa gambar, video, atau PDF." },
  { id: "extras", group: "content", label: "Sertifikat & Lainnya", icon: "bi-award", color: "#eab308", desc: "Sertifikat, penghargaan, bahasa, dan testimoni." },
  { id: "contact", group: "content", label: "Kontak", icon: "bi-chat-dots", color: "#10b981", desc: "Alamat, email, WhatsApp, blog, dan media sosial." },
  { id: "template", group: "look", label: "Templat", icon: "bi-layout-text-window", color: "#0ea5e9", desc: "Tampilan sesuai profesi, label, dan pengaturan bagian pembuka per templat." },
  { id: "theme", group: "look", label: "Warna & Huruf", icon: "bi-palette", color: "#f97316", desc: "Palet warna, warna utama dan kedua, serta jenis huruf templat yang Anda pakai." },
  { id: "layout", group: "look", label: "Susunan Bagian", icon: "bi-layers", color: "#22c55e", desc: "Urutan bagian di situs dan bagian yang disembunyikan." },
  { id: "cv", group: "cv", label: "CV (PDF)", icon: "bi-file-earmark-person", color: "#0891b2", desc: "CV bawaan atau PDF unggahan, templat CV, dan foto." },
  ...(isSaas ? [{ id: "letters", group: "cv", label: "Surat Lamaran", icon: "bi-envelope-paper", color: "#7c3aed", desc: "Surat lamaran kerja dari profil Anda: isi perusahaan dan posisi, edit isinya, lalu cetak atau simpan PDF." }] : []),
  { id: "features", group: "cv", label: "Fitur Situs", icon: "bi-toggles", color: "#a855f7", desc: "Tombol Unduh CV, formulir kontak, dan dua bahasa." },
  ...(isSaas ? [{ id: "ai", group: "content", label: "Asisten AI", icon: "bi-stars", color: "#d946ef", desc: "Impor CV dari PDF, perbaiki teks, terjemahkan, dan periksa kata kunci ATS." }] : []),
  // SaaS only: plan and payment, free address and own domain, team (Agency), the account (delete).
  ...(isSaas ? [{ id: "plan", group: "system", label: "Paket", icon: "bi-gem", color: "#ff6b4a", desc: "Starter, Lite, atau Pro, dan pembayaran." },
        { id: "domain", group: "system", label: "Domain", icon: "bi-globe2", color: "#0284c7", desc: "Alamat situs Anda dan domain sendiri." },
        { id: "team", group: "system", label: "Editor Situs", icon: "bi-people", color: "#0d9488", desc: "Undang klien atau siswa sebagai editor situs ini." },
        { id: "clients", group: "system", label: "Klien & Siswa", icon: "bi-buildings", color: "#4f46e5", desc: "Semua situs, impor CSV siswa, dan merek sendiri (Agensi/Institusi)." },
        { id: "account", group: "system", label: "Akun", icon: "bi-person-gear", color: "#64748b", desc: "Email masuk, keluar, dan hapus akun." }] : []),
  { id: "database", group: "system", label: "Basis data", icon: "bi-database", color: "#14b8a6", desc: "Status koneksi, cadangan & pemulihan, riwayat revisi, dan berkas." },
];

// Public-site sections the owner can reorder/hide (labels come from the active template).
export const sectionIds = ["about", "skills", "experience", "education", "portfolio", "certificates", "awards", "languages", "testimonials", "contact"];

export const languageLevels = [
  { value: "basic", label: "Dasar" },
  { value: "intermediate", label: "Menengah" },
  { value: "advanced", label: "Mahir" },
  { value: "fluent", label: "Fasih" },
  { value: "native", label: "Bahasa ibu" },
];
