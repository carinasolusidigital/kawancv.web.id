import React, { useEffect, useState } from "react";
import { Button, Spinner } from "react-bootstrap";
import { checkout, currentSite, getAgency, listPayments, myReferrals, startTrial } from "../../lib/content";
import { ROOT_DOMAIN } from "../../lib/edition";
import { receiptHtml } from "../../lib/receipt";
import { supabase } from "../../lib/supabase";
import { adminUrl } from "../../lib/tenant";
import { AGENCY_SITES, INSTITUTION_SITES, planName, AI_DAILY, STORAGE_MB, FREE_PORTFOLIO, FREE_STATS_DAYS, PERIOD_LABEL, PRICES, TRIAL_DAYS, isPro, rupiah } from "../../lib/plans";
import { CopyButton, Panel, fmtDate } from "./ui";

// SaaS: the site's plan, the one-time trial, paying for Pro (Midtrans) and the payment history.
const compare = [
  ["Template situs", "6 pilihan", "Semua (22)"],
  ["Template CV", "3 pilihan", "Semua (12) + unggah PDF"],
  ["Item portofolio", `${FREE_PORTFOLIO}`, "Tanpa batas"],
  ["Video di portofolio", "—", "Ya"],
  ["Domain sendiri", "—", "Ya"],
  ["Dua bahasa", "—", "Ya"],
  ["Statistik", `${FREE_STATS_DAYS} hari`, "365 hari"],
  ["Notifikasi email pesan masuk", "—", "Ya"],
  ["Penyimpanan foto & file", `${STORAGE_MB.free} MB`, `${STORAGE_MB.pro / 1024} GB`],
  ["Asisten AI (tulis, terjemahkan, cek ATS, impor PDF)", `${AI_DAILY.free} per hari`, `${AI_DAILY.pro} per hari`],
  ['Tulisan "Dibuat dengan KawanCV"', "Tampil", "Bisa disembunyikan"],
];
const statusLabel = { pending: "Menunggu pembayaran", paid: "Lunas", expired: "Kedaluwarsa", failed: "Gagal" };
const yearSaving = Math.round((1 - PRICES.year / (PRICES.month * 12)) * 100);

export default function BillingSettings({ notify, onChange }) {
  const site = currentSite();
  const pro = isPro(site);
  const [payments, setPayments] = useState(null);
  const [busy, setBusy] = useState("");

  const [refs, setRefs] = useState(null);
  const [agency, setAgency] = useState(null);
  useEffect(() => {
    getAgency().then(setAgency, () => {});
    listPayments().then(setPayments, () => setPayments([]));
    myReferrals().then(setRefs, () => {});
  }, []);
  const refLink = new URL(`${adminUrl(window.location.host, ROOT_DOMAIN)}?daftar&ref=${site.slug}`, window.location.origin).href;

  const openReceipt = async (p) => {
    const tab = window.open("", "_blank"); // opened before the await so popup blockers allow it
    const { data } = await supabase.auth.getUser();
    const url = URL.createObjectURL(new Blob([receiptHtml(p, { email: data.user?.email, site: `${ROOT_DOMAIN}/${site.slug}` })], { type: "text/html" }));
    if (tab) tab.location = url;
    else window.location.assign(url);
  };

  const run = async (key, fn) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      notify("danger", e.message);
      setBusy("");
    }
  };
  const trial = () =>
    run("trial", async () => {
      onChange(await startTrial());
      notify("success", `Pro aktif selama ${TRIAL_DAYS} hari. Selamat mencoba!`);
      setBusy("");
    });

  const trialing = pro && site.trial_used_at && site.pro_until && new Date(site.pro_until) - new Date(site.trial_used_at) <= (TRIAL_DAYS + 1) * 864e5;
  const daysLeft = site.pro_until ? Math.ceil((new Date(site.pro_until) - new Date()) / 864e5) : null;

  return (
    <>
      <Panel title="Paket Anda">
        <div className="domain-row">
          <span className={`plan-badge ${pro ? "pro" : ""}`}><i className={`bi ${pro ? "bi-gem" : "bi-person"}`}></i> {pro ? "Pro" : "Gratis"}</span>
          {pro && site.pro_until && (
            <span className="text-muted fw-normal">
              {trialing ? "Masa coba" : "Aktif"} sampai {fmtDate(site.pro_until)}
              {daysLeft <= 7 && <b className="text-danger"> · tinggal {daysLeft} hari</b>}
            </span>
          )}
          {pro && !site.pro_until && <span className="text-muted fw-normal">tanpa batas waktu</span>}
          {!pro && site.pro_until && <span className="text-muted fw-normal">Pro berakhir {fmtDate(site.pro_until)}. Isi situs tetap tersimpan.</span>}
        </div>
        {!pro && !site.trial_used_at && (
          <div className="trial-box">
            <div>
              <strong>Coba Pro gratis {TRIAL_DAYS} hari</strong>
              <small>Tanpa kartu atau pembayaran. Setelah selesai, situs kembali ke fitur Gratis; tidak ada yang dihapus.</small>
            </div>
            <Button className="btn-save" onClick={trial} disabled={!!busy}>
              {busy === "trial" ? <Spinner size="sm" /> : "Mulai masa coba"}
            </Button>
          </div>
        )}
      </Panel>

      {!(pro && !site.pro_until) && ( // open-ended Pro (set by the operator) has nothing to buy
        <Panel title={pro ? "Perpanjang Pro" : "Upgrade ke Pro"} desc="Bayar dengan QRIS, transfer bank (Virtual Account), atau e-wallet lewat Midtrans. Waktu ditambahkan ke sisa masa aktif Anda.">
          <div className="price-options">
            {["month", "year"].map((period) => (
              <button key={period} type="button" className="price-option" onClick={() => run(period, () => checkout(period))} disabled={!!busy}>
                <span>Pro {PERIOD_LABEL[period]}</span>
                <strong>{rupiah(PRICES[period])}</strong>
                {period === "year" && <em>Hemat {yearSaving}%</em>}
                {busy === period && <Spinner size="sm" />}
              </button>
            ))}
          </div>
          <p className="text-muted small mt-3 mb-0">Prabayar, tidak diperpanjang otomatis. Kami tidak menyimpan data kartu atau rekening Anda.</p>
        </Panel>
      )}

      <Panel title="Paket Agensi" desc={`Untuk agensi, freelancer, dan career center: kelola hingga ${AGENCY_SITES} situs dari satu akun, semuanya Pro, dan undang klien sebagai editor.`}>
        {agency && (
          <p className="mb-3">
            <span className="plan-badge pro"><i className="bi bi-people"></i> {agency.max_sites > AGENCY_SITES ? "Institusi" : "Agensi"}</span>{" "}
            <span className="text-muted">{agency.max_sites} situs, aktif sampai {fmtDate(agency.until)}</span>
          </p>
        )}
        <div className="price-options">
          {["agency-month", "agency-year"].map((period) => (
            <button key={period} type="button" className="price-option" onClick={() => run(period, () => checkout(period))} disabled={!!busy}>
              <span>Agensi {PERIOD_LABEL[period]}</span>
              <strong>{rupiah(PRICES[period])}</strong>
              {period === "agency-year" && <em>2 bulan gratis</em>}
              {busy === period && <Spinner size="sm" />}
            </button>
          ))}
        </div>
        <p className="text-muted small mt-3 mb-0">Setelah lunas, menu situs di kiri atas menampilkan "Tambah situs". Situs yang sudah ada otomatis ikut Pro.</p>
      </Panel>

      <Panel title="Paket Institusi" desc={`Untuk career center kampus dan SMK: ${INSTITUTION_SITES} situs siswa, semuanya Pro, impor daftar siswa dari CSV, dan merek institusi di setiap situs.`}>
        <div className="price-options">
          <button type="button" className="price-option" onClick={() => run("institution-year", () => checkout("institution-year"))} disabled={!!busy}>
            <span>Institusi {PERIOD_LABEL["institution-year"]}</span>
            <strong>{rupiah(PRICES["institution-year"])}</strong>
            <em>{rupiah(Math.round(PRICES["institution-year"] / INSTITUTION_SITES))}/siswa</em>
            {busy === "institution-year" && <Spinner size="sm" />}
          </button>
        </div>
        <p className="text-muted small mt-3 mb-0">Butuh faktur atau pembayaran lewat bendahara? Hubungi kami dari halaman utama.</p>
      </Panel>

      <Panel title="Perbandingan paket">
        <div className="table-responsive">
          <table className="table table-sm plan-table">
            <thead><tr><th></th><th>Gratis</th><th>Pro</th></tr></thead>
            <tbody>
              {compare.map(([k, free, p]) => <tr key={k}><td>{k}</td><td>{free}</td><td><b>{p}</b></td></tr>)}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Ajak teman, dapat Pro gratis" desc="Bagikan tautan ini. Setiap teman yang mendaftar lewat tautan Anda lalu membayar Pro pertama kali memberi Anda 1 bulan Pro gratis.">
        <div className="domain-row">
          <code className="text-break">{refLink}</code>
          <CopyButton text={refLink} label="Salin tautan" />
        </div>
        {refs && (
          <p className="text-muted small mt-2 mb-0">
            {refs.joined} teman mendaftar · {refs.rewarded} bulan Pro sudah Anda dapat
          </p>
        )}
      </Panel>

      <Panel title="Riwayat pembayaran">
        {!payments && <Spinner size="sm" />}
        {payments?.length === 0 && <p className="text-muted mb-0">Belum ada pembayaran.</p>}
        {payments?.length > 0 && (
          <div className="table-responsive">
            <table className="table table-sm">
              <thead><tr><th>Tanggal</th><th>Paket</th><th>Jumlah</th><th>Status</th><th>No. pesanan</th><th></th></tr></thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.order_id}>
                    <td>{fmtDate(p.paid_at || p.created_at)}</td>
                    <td>{planName(p.period)} {PERIOD_LABEL[p.period]}</td>
                    <td>{rupiah(p.amount)}</td>
                    <td>{statusLabel[p.status] || p.status}</td>
                    <td><code>{p.order_id}</code></td>
                    <td>{p.status === "paid" && <Button size="sm" variant="light" onClick={() => openReceipt(p)}><i className="bi bi-receipt"></i> Kuitansi</Button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
