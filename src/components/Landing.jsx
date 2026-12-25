import React, { useEffect, useState } from "react";
import { ROOT_DOMAIN } from "../lib/edition";
import { listShowcase, loadAccess, planCatalog, shownTemplateCount } from "../lib/content";
import { dashboardUrl, siteUrl } from "../lib/tenant";
import templates, { getTemplate } from "../data/templates";
import { cvTemplates } from "./CvPage";
import { catalogFrom, durationLabel, featuredId, planCard, priceTerm, rupiah, trialDays } from "../lib/plans";

// SaaS: marketing page on the root domain (no site lives there).
const root = ROOT_DOMAIN || "kawancv.web.id";
export const appHref = () => dashboardUrl(window.location.host, ROOT_DOMAIN);
export const contactEmail = `halo@${root}`;

export function LpNav() {
  return (
    <header className="lp-nav">
      <div className="lp-wrap">
        <a href="/" className="lp-brand"><img src="/logo-mark.png" alt="" /> <span>Kawan<b>CV</b></span></a>
        <nav>
          <a href="/#fitur">Fitur</a>
          <a href="/#harga">Harga</a>
          <a href="/#faq">FAQ</a>
          <a href={appHref()} className="lp-login">Masuk</a>
          <a href={`${appHref()}?daftar=1`} className="lp-btn sm">Daftar</a>
        </nav>
      </div>
    </header>
  );
}

export function LpFooter() {
  return (
    <footer className="lp-footer">
      <div className="lp-wrap">
        <span>© {new Date().getFullYear()} KawanCV · Sahabat Karier Digitalmu</span>
        <nav>
          <a href="/syarat">Syarat & Ketentuan</a>
          <a href="/privasi">Kebijakan Privasi</a>
          <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
        </nav>
      </div>
    </footer>
  );
}

const featureList = (nTpl) => [
  ["bi-window-stack", `${nTpl} templat situs`, "Untuk developer, guru, perawat, desainer, akuntan, teknisi, MUA, dan banyak lagi. Ganti kapan saja."],
  ["bi-file-earmark-pdf", "CV PDF siap kirim", "12 templat CV, termasuk format ramah ATS. Pengunjung bisa mengunduh langsung dari situs Anda."],
  ["bi-globe2", "Alamat sendiri", `Alamat ${root}/nama, atau domain namaanda.my.id (Pro).`],
  ["bi-envelope-paper", "Formulir kontak", "Perekrut bisa menghubungi Anda; pesan masuk ke dasbor."],
  ["bi-translate", "Dua bahasa", "Tampilkan isi dalam Bahasa Indonesia dan Inggris."],
  ["bi-graph-up", "Statistik kunjungan", "Lihat berapa orang yang membuka situs dan mengunduh CV Anda."],
  ["bi-stars", "Asisten AI", "Impor CV dari PDF atau LinkedIn, rapikan tulisan, terjemahkan ke Inggris, dan periksa kata kunci ATS."],
];

// v32: trial length and package runs come from the catalog, so the answers follow the admin panel.
const faqs = (days, terms) => [
  ["Berapa biayanya?", `Setiap akun baru mendapat Trial ${days} hari: situs tampil publik dengan fitur yang tercantum di kartu Trial, tanpa kartu. Setelah itu, agar situs tetap tampil, pilih paket: ${terms}. Menyusun dan melihat pratinjau tetap tanpa biaya, dan isi Anda tidak pernah dihapus.`],
  ["Apa beda Lite dan Pro?", "Keduanya membuat situs tampil publik dengan fitur lengkap. Lite berisi 20 templat situs dan semua templat CV; Pro membuka semua templat situs dan CV, ditambah domain .my.id, misalnya namaanda.my.id, yang kami daftarkan gratis untuk Anda selama Pro aktif. Domain selain .my.id (seperti .com) tidak tersedia. Anda bisa naik dari Lite ke Pro kapan saja dan hanya membayar selisihnya."],
  ["Bagaimana cara bayar?", `Sekali bayar untuk masa aktif paket (${terms}), tanpa tagihan otomatis; perpanjang sendiri bila ingin lanjut. Bayar lewat Midtrans (QRIS, Virtual Account, e-wallet) atau transfer manual. Setelah masa aktif habis, situs tidak bisa dibuka publik sampai Anda memperpanjang, tetapi isinya tidak dihapus.`],
  ["Apakah saya perlu bisa coding?", "Tidak. Semua diisi lewat formulir di dasbor, lalu klik Terbitkan."],
  ["Bisa pakai domain sendiri?", `Bisa, khusus domain .my.id di paket Pro: kami daftarkan namaanda.my.id gratis, atau hubungkan .my.id milik Anda dari menu Domain. Domain lain seperti .com tidak tersedia. Tanpa domain pun situs Anda tetap daring di ${root}/nama.`],
  ["Bagaimana dengan data saya?", "Isi situs adalah milik Anda. Anda bisa mengubah atau menghapus akun beserta semua datanya kapan saja dari dasbor. Lihat Kebijakan Privasi."],
  ["Apakah CV-nya lolos ATS?", "Templat \"Klasik ATS\" dibuat satu kolom dengan teks asli (bukan gambar), sehingga mudah dibaca sistem ATS."],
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
  const [nTpl, setNTpl] = useState(templates.length); // v21: released templates only, once the flags are read
  // v28: cards for one person (Trial, Starter, Lite, Pro); Agency and Institution as a line under them.
  const cards = catalog.filter((x) => x.active && (x.kind === "trial" || x.kind === "pro"));
  const teams = catalog.filter((x) => x.active && (x.kind === "agency" || x.kind === "institution"));
  const counts = { templates: nTpl, cvTemplates: cvTemplates.length, root };
  const days = trialDays(catalog);
  const top = featuredId(cards);
  const terms = cards.filter((x) => x.kind !== "trial").map((x) => `${x.name} ${durationLabel(x.months, x.days)}`).join(", ");
  const price = (x) => <>{rupiah(x.price)}<small>{x.months === 12 && !x.days ? " per tahun" : x.months || x.days ? ` / ${durationLabel(x.months, x.days)}` : " sekali bayar"}</small></>;
  useEffect(() => {
    document.title = "KawanCV — Situs CV dan portofolio daring";
    planCatalog().then(setCatalog);
    loadAccess().then(() => setNTpl(shownTemplateCount()));
  }, []);
  return (
    <div className="lp">
      <LpNav />
      <main>
        <section className="lp-hero">
          <div className="lp-wrap">
            <span className="lp-pill"><i className="bi bi-lightning-charge-fill"></i> Coba gratis {days} hari · tanpa kartu</span>
            <h1>Situs CV dan portofolio Anda, siap tayang dalam 5 menit</h1>
            <p>Pilih templat sesuai profesi, isi profil, lalu bagikan satu tautan ke perekrut. CV PDF siap unduh sudah termasuk.</p>
            <div className="lp-actions">
              <a href={`${appHref()}?daftar=1`} className="lp-btn">Coba gratis {days} hari <i className="bi bi-arrow-right"></i></a>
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
              {featureList(nTpl).map(([icon, title, text]) => (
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
              <li><b>Pilih templat</b><span>Sesuai profesi Anda</span></li>
              <li><b>Isi profil dan terbitkan</b><span>Nama, foto, dan bio singkat. Sisanya bisa dilengkapi nanti.</span></li>
            </ol>
          </div>
        </section>

        <Showcase />

        <section id="harga" className="lp-section">
          <div className="lp-wrap">
            <h2>Harga</h2>
            <div className="lp-plans">
              {cards.map((x) => {
                const { base, lines } = planCard(catalog, x, counts);
                const featured = x.id === top;
                return (
                  <div key={x.id} className={`lp-plan ${featured ? "featured" : ""}`}>
                    {featured && <span className="lp-plan-badge">Rekomendasi</span>}
                    <h3>{x.name}</h3>
                    {x.subtitle && <p className="lp-plan-sub">{x.subtitle}</p>}
                    <div className="lp-price">{x.kind === "trial" ? <>Rp0<small> / {days} hari</small></> : price(x)}</div>
                    <p className="lp-muted">{x.kind === "trial" ? "Sekali per akun, tanpa kartu" : x.months || x.days ? `Aktif ${durationLabel(x.months, x.days)}, tanpa tagihan otomatis` : "Aktif selamanya, tanpa langganan"}</p>
                    {x.description && <p className="lp-muted">{x.description}</p>}
                    {base && <p className="lp-plus">Semua di {base.name}, plus:</p>}
                    <ul>
                      {lines.map((l) => <li key={l}><i className="bi bi-check2"></i> {l}</li>)}
                    </ul>
                    <a href={`${appHref()}?daftar=1`} className={`lp-btn w-100 ${featured ? "" : "ghost"}`}>
                      {x.kind === "trial" ? `Coba gratis ${days} hari` : `Mulai dengan ${x.name}`}
                    </a>
                  </div>
                );
              })}
            </div>
            {teams.map((x) => (
              <p key={x.id} className="lp-muted text-center mt-4 mb-0">
                {x.kind === "institution" ? "Kampus atau SMK?" : "Agensi atau tim?"} Paket <b>{x.name}</b> {rupiah(x.price)}, {priceTerm(x.months, x.days)}. {x.description}
              </p>
            ))}
          </div>
        </section>

        <section id="faq" className="lp-section alt">
          <div className="lp-wrap narrow">
            <h2>Pertanyaan umum</h2>
            {faqs(days, terms).map(([q, a]) => (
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
