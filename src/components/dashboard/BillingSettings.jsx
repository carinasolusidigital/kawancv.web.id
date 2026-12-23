import React, { useEffect, useState } from "react";
import { Button, Spinner } from "react-bootstrap";
import { checkout, currentSite, getAgency, listPayments, myReferrals, paymentMethods, planCatalog } from "../../lib/content";
import PayModal from "./ManualPay";
import { ROOT_DOMAIN } from "../../lib/edition";
import { receiptHtml } from "../../lib/receipt";
import { supabase } from "../../lib/supabase";
import { dashboardUrl } from "../../lib/tenant";
import { AGENCY_SITES, paymentLabel, AI_PER, AI_QUOTA, REVISIONS, STORAGE_MB, FREE_PORTFOLIO, FREE_STATS_DAYS, TRIAL_DAYS, catalogFrom, isLive, isPro, rupiah } from "../../lib/plans";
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

  const [plans, setCatalog] = useState(catalogFrom);
  const offered = plans.filter((x) => x.active);
  const [refs, setRefs] = useState(null);
  const [methods, setMethods] = useState([]);
  const [pay, setPay] = useState(null); // open payment dialog

  const [agency, setAgency] = useState(null);
  useEffect(() => {
    getAgency().then(setAgency, () => {});
    planCatalog().then(setCatalog);
    listPayments().then(setPayments, () => setPayments([]));
    paymentMethods().then(setMethods, () => {});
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

  // No manual methods set up: straight to Midtrans as before.
  const buy = (plan, dur, price, key) => {
    if (!methods.length) return run(key, () => checkout(plan.id, dur));
    setPay({ plan: plan.id, dur, price, label: `${plan.name} ${dur === "year" ? "1 tahun" : "1 bulan"}`, key });
  };
  const paid = (text) => {
    setPay(null);
    notify("success", text);
    listPayments().then(setPayments, () => {});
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

      {agency && (
        <Panel title="Paket akun Anda">
          <p className="mb-0">
            <span className="plan-badge pro"><i className="bi bi-people"></i> {(agency.kind || (agency.max_sites > AGENCY_SITES ? "institution" : "agency")) === "institution" ? "Institusi" : "Agensi"}</span>{" "}
            <span className="text-muted">{agency.max_sites} situs, aktif sampai {fmtDate(agency.until)}</span>
          </p>
        </Panel>
      )}

      {offered.map((plan) => {
        if (plan.kind === "pro" && pro && !site.pro_until) return null; // open-ended Pro (set by the operator) has nothing to buy
        const options = [["month", plan.price_month], ["year", plan.price_year]].filter(([, price]) => price > 0);
        const saving = plan.price_month ? Math.round((1 - plan.price_year / (plan.price_month * 12)) * 100) : 0;
        const title = plan.kind === "pro" ? `${pro ? "Perpanjang" : "Upgrade ke"} ${plan.name}` : `Paket ${plan.name}`;
        const desc = plan.kind === "pro"
          ? `${plan.description} Bayar dengan QRIS, transfer bank (Virtual Account), atau e-wallet lewat Midtrans. Waktu ditambahkan ke sisa masa aktif Anda.`
          : `${plan.description} ${plan.max_sites} situs, semuanya Pro.`;
        return (
          <Panel key={plan.id} title={title} desc={desc}>
            <div className="price-options">
              {options.map(([dur, price]) => {
                const key = `${plan.id}-${dur}`;
                return (
                  <button key={dur} type="button" className="price-option" onClick={() => buy(plan, dur, price, key)} disabled={!!busy}>
                    <span>{plan.name} {dur === "year" ? "1 tahun" : "1 bulan"}</span>
                    <strong>{rupiah(price)}</strong>
                    {dur === "year" && saving > 0 && <em>Hemat {saving}%</em>}
                    {dur === "year" && plan.kind === "institution" && <em>{rupiah(Math.round(price / plan.max_sites))}/siswa</em>}
                    {busy === key && <Spinner size="sm" />}
                  </button>
                );
              })}
            </div>
            <p className="text-muted small mt-3 mb-0">
              {plan.kind === "pro" && "Prabayar, tidak diperpanjang otomatis. Kami tidak menyimpan data kartu atau rekening Anda."}
              {plan.kind === "agency" && 'Setelah lunas, menu situs di kiri atas menampilkan "Tambah situs". Situs yang sudah ada otomatis ikut Pro.'}
              {plan.kind === "institution" && "Butuh faktur atau pembayaran lewat bendahara? Hubungi kami dari halaman utama."}
            </p>
          </Panel>
        );
      })}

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
                    <td>{paymentLabel(p, plans)}</td>
                    <td>{rupiah(p.amount)}</td>
                    <td>
                      {p.method === "manual" && p.status === "pending" ? (p.proof_at ? "Menunggu konfirmasi admin" : "Menunggu bukti bayar") : statusLabel[p.status] || p.status}
                      {p.method === "manual" && p.status === "failed" && p.note && <div className="small text-danger">{p.note}</div>}
                    </td>
                    <td><code>{p.order_id}</code></td>
                    <td>
                      {p.status === "paid" && <Button size="sm" variant="light" onClick={() => openReceipt(p)}><i className="bi bi-receipt"></i> Kuitansi</Button>}
                      {p.method === "manual" && p.status === "pending" && !p.proof_at && (
                        <Button size="sm" className="btn-save" onClick={() => setPay({ order: p })}><i className="bi bi-upload"></i> Bayar & kirim bukti</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {pay && (
        <PayModal
          pay={pay}
          methods={methods}
          onClose={() => { setPay(null); listPayments().then(setPayments, () => {}); }}
          onDone={paid}
          onMidtrans={() => { const p = pay; setPay(null); run(p.key, () => checkout(p.plan, p.dur)); }}
        />
      )}
    </>
  );
}
