import React, { useEffect, useState } from "react";
import { Button, Spinner } from "react-bootstrap";
import { checkout, currentSite, getAgency, listPayments, myReferrals, planCatalog } from "../../lib/content";
import { ROOT_DOMAIN } from "../../lib/edition";
import { receiptHtml } from "../../lib/receipt";
import { supabase } from "../../lib/supabase";
import { dashboardUrl } from "../../lib/tenant";
import { AGENCY_SITES, INSTITUTION_SITES, planName, AI_PER, AI_QUOTA, REVISIONS, STORAGE_MB, FREE_PORTFOLIO, FREE_STATS_DAYS, PERIOD_LABEL, TRIAL_DAYS, catalogFrom, isLive, isPro, rupiah } from "../../lib/plans";
import { CopyButton, Panel, fmtDate } from "./ui";

// SaaS: the site's plan, the 30-day trial, paying for Pro (Midtrans) and the payment history.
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
  ["Asisten AI (tulis, terjemahkan, cek ATS, impor PDF)", `${AI_QUOTA.free} per ${AI_PER.free}`, `${AI_QUOTA.pro} per ${AI_PER.pro}`],
  ["Riwayat revisi", `${REVISIONS.free} versi`, `${REVISIONS.pro} versi`],
  ["Situs tampil publik", `${TRIAL_DAYS} hari`, "Selama Pro aktif"],
  ['Tulisan "Dibuat dengan KawanCV"', "Tampil", "Bisa disembunyikan"],
];
const statusLabel = { pending: "Menunggu pembayaran", paid: "Lunas", expired: "Kedaluwarsa", failed: "Gagal" };

export default function BillingSettings({ notify, onChange }) {
  const site = currentSite();
  const pro = isPro(site);
  const [payments, setPayments] = useState(null);
  const [busy, setBusy] = useState("");

  const [{ plans, prices: PRICES }, setCatalog] = useState(catalogFrom);
  const yearSaving = Math.round((1 - PRICES.year / (PRICES.month * 12)) * 100);
  const [refs, setRefs] = useState(null);
  const [agency, setAgency] = useState(null);
  useEffect(() => {
    getAgency().then(setAgency, () => {});
    planCatalog().then(setCatalog);
    listPayments().then(setPayments, () => setPayments([]));
    myReferrals().then(setRefs, () => {});
  }, []);
  const refLink = new URL(`${dashboardUrl(window.location.host, ROOT_DOMAIN)}?daftar&ref=${site.slug}`, window.location.origin).href;

  const openReceipt = async (p) => {
    const tab = window.open("", "_blank"); // opened before the await so popup blockers allow it
    const { data } = await supabase.auth.getUser();
    const url = URL.createObjectURL(new Blob([receiptHtml(p, { email: data.user?.email, site: `${ROOT_DOMAIN}/${site.slug}`, plans })], { type: "text/html" }));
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
  const trialing = pro && site.trial_used_at && site.pro_until && new Date(site.pro_until) - new Date(site.trial_used_at) <= 15 * 864e5; // old 14-day Pro trials (before v12)
  const daysLeft = site.pro_until ? Math.ceil((new Date(site.pro_until) - new Date()) / 864e5) : null;
  const trialLeft = site.trial_until ? Math.ceil((new Date(site.trial_until) - new Date()) / 864e5) : 0;

  return (
    <>
      <Panel title="Paket Anda">
        <div className="domain-row">
          <span className={`plan-badge ${pro ? "pro" : ""}`}><i className={`bi ${pro ? "bi-gem" : "bi-person"}`}></i> {pro ? "Pro" : "Masa coba"}</span>
          {pro && site.pro_until && (
            <span className="text-muted fw-normal">
              {trialing ? "Masa coba" : "Aktif"} sampai {fmtDate(site.pro_until)}
              {daysLeft <= 7 && <b className="text-danger"> · tinggal {daysLeft} hari</b>}
            </span>
          )}
          {pro && !site.pro_until && <span className="text-muted fw-normal">tanpa batas waktu</span>}
          {!pro && isLive(site) && (
            <span className="text-muted fw-normal">
              Gratis sampai {fmtDate(site.trial_until)}
              {trialLeft <= 7 && <b className="text-danger"> · tinggal {trialLeft} hari</b>}
            </span>
          )}
        </div>
        {!isLive(site) && (
          <div className="trial-box">
            <div>
              <strong>{site.pro_until ? `Pro berakhir ${fmtDate(site.pro_until)}` : `Masa coba ${TRIAL_DAYS} hari sudah habis`}</strong>
              <small>Situs Anda tidak bisa dibuka publik. Semua isi tetap tersimpan dan langsung tampil lagi setelah Anda membayar Pro.</small>
            </div>
          </div>
        )}
      </Panel>

      {!(pro && !site.pro_until) && ( // open-ended Pro (set by the operator) has nothing to buy
        <Panel title={`${pro ? "Perpanjang" : "Upgrade ke"} ${plans.pro.name}`} desc={`${plans.pro.description} Bayar dengan QRIS, transfer bank (Virtual Account), atau e-wallet lewat Midtrans. Waktu ditambahkan ke sisa masa aktif Anda.`}>
          <div className="price-options">
            {["month", "year"].map((period) => (
              <button key={period} type="button" className="price-option" onClick={() => run(period, () => checkout(period))} disabled={!!busy}>
                <span>{plans.pro.name} {PERIOD_LABEL[period]}</span>
                <strong>{rupiah(PRICES[period])}</strong>
                {period === "year" && <em>Hemat {yearSaving}%</em>}
                {busy === period && <Spinner size="sm" />}
              </button>
            ))}
          </div>
          <p className="text-muted small mt-3 mb-0">Prabayar, tidak diperpanjang otomatis. Kami tidak menyimpan data kartu atau rekening Anda.</p>
        </Panel>
      )}

      <Panel title={`Paket ${plans.agency.name}`} desc={plans.agency.description}>
        {agency && (
          <p className="mb-3">
            <span className="plan-badge pro"><i className="bi bi-people"></i> {agency.max_sites > AGENCY_SITES ? "Institusi" : "Agensi"}</span>{" "}
            <span className="text-muted">{agency.max_sites} situs, aktif sampai {fmtDate(agency.until)}</span>
          </p>
        )}
        <div className="price-options">
          {["agency-month", "agency-year"].map((period) => (
            <button key={period} type="button" className="price-option" onClick={() => run(period, () => checkout(period))} disabled={!!busy}>
              <span>{plans.agency.name} {PERIOD_LABEL[period]}</span>
              <strong>{rupiah(PRICES[period])}</strong>
              {period === "agency-year" && <em>2 bulan gratis</em>}
              {busy === period && <Spinner size="sm" />}
            </button>
          ))}
        </div>
        <p className="text-muted small mt-3 mb-0">Setelah lunas, menu situs di kiri atas menampilkan "Tambah situs". Situs yang sudah ada otomatis ikut Pro.</p>
      </Panel>

      <Panel title={`Paket ${plans.institution.name}`} desc={plans.institution.description}>
        <div className="price-options">
          <button type="button" className="price-option" onClick={() => run("institution-year", () => checkout("institution-year"))} disabled={!!busy}>
            <span>{plans.institution.name} {PERIOD_LABEL["institution-year"]}</span>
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
            <thead><tr><th></th><th>Masa coba</th><th>Pro</th></tr></thead>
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
                    <td>{planName(p.period, plans)} {PERIOD_LABEL[p.period]}</td>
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
