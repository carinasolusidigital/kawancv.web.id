import React, { useEffect, useState } from "react";
import { ROOT_DOMAIN } from "../lib/edition";
import { listShowcase, planCatalog } from "../lib/content";
import { dashboardUrl, siteUrl } from "../lib/tenant";
import { getTemplate } from "../data/templates";
import { FREE_PORTFOLIO, TRIAL_DAYS, catalogFrom, rupiah } from "../lib/plans";

// SaaS: marketing page on the root domain (no site lives there).
const root = ROOT_DOMAIN || "kawancv.web.id";
export const appHref = () => dashboardUrl(window.location.host, ROOT_DOMAIN);
export const contactEmail = `halo@${root}`;

export function LpNav() {
  return (
    <header className="lp-nav">
      <div className="lp-wrap">
        <a href="/" className="lp-brand"><span><i className="bi bi-stars"></i></span> KawanCV</a>
        <nav>
          <a href="/#fitur">Fitur</a>
          <a href="/#harga">Harga</a>
          <a href="/#faq">FAQ</a>
          <a href={appHref()} className="lp-login">Masuk</a>
          <a href={`${appHref()}?daftar=1`} className="lp-btn sm">Coba gratis</a>
        </nav>
      </div>
    </header>
  );
}

export function LpFooter() {
  return (
    <footer className="lp-footer">
      <div className="lp-wrap">
        <span>© {new Date().getFullYear()} KawanCV</span>
        <nav>
          <a href="/syarat">Syarat & Ketentuan</a>
          <a href="/privasi">Kebijakan Privasi</a>
          <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
        </nav>
      </div>
    </footer>
  );
}

const features = [
  ["bi-window-stack", "22 template situs", "Untuk developer, guru, perawat, desainer, akuntan, dan banyak lagi. Ganti kapan saja."],
  ["bi-file-earmark-pdf", "CV PDF siap kirim", "12 template CV, termasuk format ramah ATS. Pengunjung bisa mengunduh langsung dari situs Anda."],
  ["bi-globe2", "Alamat sendiri", `Alamat ${root}/nama, atau hubungkan domain milik Anda (Pro).`],
  ["bi-envelope-paper", "Formulir kontak", "Perekrut bisa menghubungi Anda; pesan masuk ke dashboard."],
  ["bi-translate", "Dua bahasa", "Tampilkan isi dalam Bahasa Indonesia dan Inggris."],
  ["bi-graph-up", "Statistik kunjungan", "Lihat berapa orang yang membuka situs dan mengunduh CV Anda."],
  ["bi-stars", "Asisten AI", "Impor CV dari PDF atau LinkedIn, rapikan tulisan, terjemahkan ke Inggris, dan cek kata kunci ATS."],
];

const faqs = [
  ["Apakah gratis?", `Gratis ${TRIAL_DAYS} hari tanpa kartu, dengan fitur dasar. Setelah itu situs tampil publik selama Pro aktif. Isi Anda tidak pernah dihapus.`],
  ["Bagaimana cara bayar Pro?", "Lewat Midtrans: QRIS, transfer bank (Virtual Account), atau e-wallet. Prabayar per bulan atau per tahun, tidak diperpanjang otomatis. Kalau Pro berakhir, situs tidak bisa dibuka publik sampai diperpanjang, tetapi isinya tidak dihapus."],
  ["Apakah saya perlu bisa coding?", "Tidak. Semua diisi lewat formulir di dashboard, lalu klik Terbitkan."],
  ["Bisa pakai domain sendiri?", `Bisa, di paket Pro. Beli domain di penyedia mana pun, lalu hubungkan dari menu Domain. Tanpa domain pun situs Anda tetap online di ${root}/nama.`],
  ["Bagaimana dengan data saya?", "Isi situs adalah milik Anda. Anda bisa mengubah atau menghapus akun beserta semua datanya kapan saja dari dashboard. Lihat Kebijakan Privasi."],
  ["Apakah CV-nya lolos ATS?", "Template \"Klasik ATS\" dibuat satu kolom dengan teks asli (bukan gambar), sehingga mudah dibaca sistem ATS."],
];

// Owners who opted in and were approved by the operator; the section hides itself while empty.
function Showcase() {
  const [sites, setSites] = useState([]);
  useEffect(() => {
    listShowcase().then(setSites);
  }, []);
  if (!sites.length) return null;
  return (
    <section id="contoh" className="lp-section alt">
      <div className="lp-wrap">
        <h2>Contoh situs pengguna</h2>
        <div className="lp-showcase">
          {sites.map((x) => (
            <a key={x.slug} className="lp-card lp-site" href={siteUrl(x.slug, root, x.domain)} target="_blank" rel="noopener noreferrer">
              {/^https:\/\//.test(x.photo || "") ? <img src={x.photo} alt="" loading="lazy" /> : <span className="lp-site-initial">{(x.name || x.slug)[0].toUpperCase()}</span>}
              <b>{x.name || x.slug}</b>
              <span>{x.role}</span>
              <small>{getTemplate(x.template).name} · {x.domain || `${root}/${x.slug}`}</small>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function Landing() {
  const [catalog, setCatalog] = useState(catalogFrom);
  const offered = catalog.filter((x) => x.active);
  const price = (x) => (x.price_month ? <>{rupiah(x.price_month)}<small>/bulan</small></> : <>{rupiah(x.price_year)}<small>/tahun</small></>);
  useEffect(() => {
    document.title = "KawanCV — Situs CV dan portofolio online";
    planCatalog().then(setCatalog);
  }, []);
  return (
    <div className="lp">
      <LpNav />
      <main>
        <section className="lp-hero">
          <div className="lp-wrap">
            <span className="lp-pill"><i className="bi bi-lightning-charge-fill"></i> Coba gratis {TRIAL_DAYS} hari · tanpa kartu</span>
            <h1>Situs CV dan portofolio Anda, online dalam 5 menit</h1>
            <p>Pilih template sesuai profesi, isi profil, lalu bagikan satu tautan ke perekrut. CV PDF siap unduh sudah termasuk.</p>
            <div className="lp-actions">
              <a href={`${appHref()}?daftar=1`} className="lp-btn">Coba gratis {TRIAL_DAYS} hari <i className="bi bi-arrow-right"></i></a>
              <a href="#cara" className="lp-btn ghost">Lihat caranya</a>
            </div>
            <div className="lp-url" aria-hidden="true">
              <i className="bi bi-lock-fill"></i> <span>{root}/<b>nama-anda</b></span>
            </div>
          </div>
        </section>

        <section id="fitur" className="lp-section">
          <div className="lp-wrap">
            <h2>Semua yang dibutuhkan pencari kerja</h2>
            <div className="lp-grid">
              {features.map(([icon, title, text]) => (
                <div key={title} className="lp-card">
                  <i className={`bi ${icon}`}></i>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="cara" className="lp-section alt">
          <div className="lp-wrap">
            <h2>Tiga langkah</h2>
            <ol className="lp-steps">
              <li><b>Pilih alamat</b><span>Misalnya {root}/andi</span></li>
              <li><b>Pilih template</b><span>Sesuai profesi Anda</span></li>
              <li><b>Isi profil dan terbitkan</b><span>Nama, foto, dan bio singkat. Sisanya bisa dilengkapi nanti.</span></li>
            </ol>
          </div>
        </section>

        <Showcase />

        <section id="harga" className="lp-section">
          <div className="lp-wrap">
            <h2>Harga</h2>
            <div className="lp-plans">
              <div className="lp-plan">
                <h3>Masa coba</h3>
                <div className="lp-price">Rp0<small>/{TRIAL_DAYS} hari</small></div>
                <ul>
                  <li><i className="bi bi-check2"></i> Situs di {root}/nama</li>
                  <li><i className="bi bi-check2"></i> 6 template situs, 3 template CV</li>
                  <li><i className="bi bi-check2"></i> {FREE_PORTFOLIO} item portofolio (gambar & PDF)</li>
                  <li><i className="bi bi-check2"></i> Formulir kontak, statistik 7 hari</li>
                </ul>
                <a href={`${appHref()}?daftar=1`} className="lp-btn ghost w-100">Mulai coba gratis</a>
              </div>
              {offered.filter((x) => x.kind !== "institution").map((x, i) => (
                <div key={x.id} className={`lp-plan ${x.kind === "pro" && i === 0 ? "featured" : ""}`}>
                  <h3>{x.name}</h3>
                  <div className="lp-price">{price(x)}</div>
                  {x.price_month && <p className="lp-muted">atau {rupiah(x.price_year)}/tahun</p>}
                  {x.description && <p className="lp-muted">{x.description}</p>}
                  {x.kind === "pro" ? (
                    <ul>
                      <li><i className="bi bi-check2"></i> Semua 22 template situs dan 12 template CV</li>
                      <li><i className="bi bi-check2"></i> Domain sendiri</li>
                      <li><i className="bi bi-check2"></i> Portofolio tanpa batas dengan video, unggah CV PDF</li>
                      <li><i className="bi bi-check2"></i> Dua bahasa, statistik 1 tahun</li>
                      <li><i className="bi bi-check2"></i> Notifikasi email pesan masuk</li>
                      <li><i className="bi bi-check2"></i> Tanpa tulisan "Dibuat dengan KawanCV"</li>
                    </ul>
                  ) : (
                    <ul>
                      <li><i className="bi bi-check2"></i> Hingga {x.max_sites} situs, semuanya Pro</li>
                      <li><i className="bi bi-check2"></i> Undang klien sebagai editor situsnya</li>
                      <li><i className="bi bi-check2"></i> Untuk agensi, freelancer, dan career center</li>
                    </ul>
                  )}
                  <a href={`${appHref()}?daftar=1`} className={`lp-btn w-100 ${x.kind === "pro" && i === 0 ? "" : "ghost"}`}>
                    {x.kind === "pro" ? `Mulai, bayar setelah ${TRIAL_DAYS} hari` : "Mulai sebagai agensi"}
                  </a>
                </div>
              ))}
            </div>
            {offered.filter((x) => x.kind === "institution").map((x) => (
              <p key={x.id} className="lp-muted text-center mt-4 mb-0">
                Kampus atau SMK? Paket <b>{x.name}</b> {rupiah(x.price_year)}/tahun. {x.description}
              </p>
            ))}
          </div>
        </section>

        <section id="faq" className="lp-section alt">
          <div className="lp-wrap narrow">
            <h2>Pertanyaan umum</h2>
            {faqs.map(([q, a]) => (
              <details key={q} className="lp-faq">
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <LpFooter />
    </div>
  );
}
