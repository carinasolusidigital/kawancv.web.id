import React, { useEffect, useState } from "react";
import { Button, Spinner } from "react-bootstrap";
import { checkout, currentSite, getAgency, listPayments, myReferrals, paymentMethods, planCatalog } from "../../lib/content";
import PayModal from "./ManualPay";
import templates from "../../data/templates";
import { cvTemplates } from "../CvPage";
import { ROOT_DOMAIN } from "../../lib/edition";
import { receiptHtml } from "../../lib/receipt";
import { supabase } from "../../lib/supabase";
import { dashboardUrl } from "../../lib/tenant";
import { AGENCY_SITES, FEATURE_FIELDS, isForever, featureLines, paymentLabel, TRIAL_DAYS, catalogFrom, isLive, isPro, rupiah } from "../../lib/plans";
import { CopyButton, Panel, fmtDate } from "./ui";

// SaaS: the site's package, the 30-day trial, buying or upgrading a package (paid once; an upgrade pays the
// difference, the SQL cvcms_quote has the final word) and the payment history.
const counts = { templates: templates.length, cvTemplates: cvTemplates.length };
// One comparison cell: a template count, a limit, a yes/no or a number.
function cell(f, key, type) {
  if (key === "templates") return Array.isArray(f.templates) ? f.templates.length : `Semua (${counts.templates})`;
  if (key === "cv_templates") return Array.isArray(f.cv_templates) ? f.cv_templates.length : `Semua (${counts.cvTemplates})`;
  if (type === "limit") return f[key] == null ? "Tanpa batas" : f[key];
  if (type === "bool") return f[key] ? <i className="bi bi-check-lg text-success" aria-label="Ya"></i> : "—";
  if (key === "ai_quota") return `${f.ai_quota} per ${f.ai_per === "day" ? "hari" : "bulan"}`;
  return f[key];
}
const COMPARE = [["templates", "Template situs"], ["cv_templates", "Template CV"], ...FEATURE_FIELDS.map(([k, l, t]) => [k, l, t])];
const statusLabel = { pending: "Menunggu pembayaran", paid: "Lunas", expired: "Kedaluwarsa", failed: "Gagal" };

export default function BillingSettings({ notify, onChange }) {
  const site = currentSite();
  const pro = isPro(site);
  const [payments, setPayments] = useState(null);
  const [busy, setBusy] = useState("");

  const [plans, setCatalog] = useState(catalogFrom);
  const credit = site.credit || 0; // what the package bought for good counts toward a higher one
  const current = plans.find((x) => x.id === site.package);
  const trial = plans.find((x) => x.kind === "trial");
  const offered = plans.filter((x) => x.active && x.kind !== "trial" && x.id !== site.package && (!credit || x.price > credit));
  const [refs, setRefs] = useState(null);
  const balance = refs?.balance || 0; // v17: referral balance, taken off like cvcms_quote does
  const toPay = (x) => {
    const p = Math.max(x.price - credit, 1000);
    return p - Math.min(balance, p - 1000);
  };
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
  const buy = (plan) => {
    if (!methods.length) return run(plan.id, () => checkout(plan.id));
    setPay({ plan: plan.id, price: toPay(plan), label: plan.name, key: plan.id });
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
  const forever = pro && isForever(site.pro_until);
  const daysLeft = site.pro_until ? Math.ceil((new Date(site.pro_until) - new Date()) / 864e5) : null;
  const trialLeft = site.trial_until ? Math.ceil((new Date(site.trial_until) - new Date()) / 864e5) : 0;
  const columns = [trial, current && current.kind !== "trial" ? current : null, ...offered].filter(Boolean);

  return (
    <>
      <Panel title="Paket Anda">
        <div className="domain-row">
          <span className={`plan-badge ${pro ? "pro" : ""}`}><i className={`bi ${pro ? "bi-gem" : "bi-person"}`}></i> {pro ? current?.name || "Pro" : trial?.name || "Masa coba"}</span>
          {pro && !forever && (
            <span className="text-muted fw-normal">
              {trialing ? "Masa coba" : "Aktif"} sampai {fmtDate(site.pro_until)}
              {daysLeft <= 7 && <b className="text-danger"> · tinggal {daysLeft} hari</b>}
            </span>
          )}
          {forever && <span className="text-muted fw-normal">aktif selamanya</span>}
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
              <strong>{site.pro_until ? `Paket berakhir ${fmtDate(site.pro_until)}` : `Masa coba ${TRIAL_DAYS} hari sudah habis`}</strong>
              <small>Situs Anda tidak bisa dibuka publik. Semua isi tetap tersimpan dan langsung tampil lagi setelah Anda membeli paket.</small>
            </div>
          </div>
        )}
        {agency && (
          <p className="mb-0 mt-3">
            <span className="plan-badge pro"><i className="bi bi-people"></i> {(agency.kind || (agency.max_sites > AGENCY_SITES ? "institution" : "agency")) === "institution" ? "Institusi" : "Agensi"}</span>{" "}
            <span className="text-muted">{agency.max_sites} situs, {isForever(agency.until) ? "aktif selamanya" : `aktif sampai ${fmtDate(agency.until)}`}</span>
          </p>
        )}
      </Panel>

      {offered.length > 0 && (
        <Panel
          title={credit ? "Naik paket" : "Pilih paket"}
          desc={(credit
            ? `Bayar selisihnya saja: harga paket dikurangi ${rupiah(credit)} (paket ${current?.name || "Anda"}). Sekali bayar, aktif selamanya.`
            : "Sekali bayar, aktif selamanya, tanpa langganan. QRIS, transfer bank (Virtual Account), atau e-wallet.") + (balance > 0 ? ` Saldo referral ${rupiah(balance)} ikut dipotong.` : "")}
        >
          <div className="pkg-grid">
            {offered.map((plan) => (
              <div key={plan.id} className="pkg-card">
                <strong className="pkg-name">{plan.name}</strong>
                {plan.description && <p className="text-muted small mb-2">{plan.description}</p>}
                <div className="pkg-price">
                  {toPay(plan) < plan.price && <s className="text-muted small me-2">{rupiah(plan.price)}</s>}
                  {rupiah(toPay(plan))}
                </div>
                <small className="text-muted d-block mb-2">
                  {plan.kind === "institution" ? `${rupiah(Math.round(plan.price / plan.max_sites))}/siswa · ` : ""}sekali bayar, aktif selamanya
                </small>
                <ul className="pkg-features">
                  {featureLines(plan.features, { sites: plan.max_sites, ...counts }).map((l) => <li key={l}><i className="bi bi-check2"></i> {l}</li>)}
                </ul>
                <Button className="btn-save w-100 mt-auto" onClick={() => buy(plan)} disabled={!!busy}>
                  {busy === plan.id ? <Spinner size="sm" /> : credit ? "Naik ke paket ini" : "Beli paket ini"}
                </Button>
              </div>
            ))}
          </div>
          <p className="text-muted small mt-3 mb-0">Tanpa langganan dan tanpa perpanjangan. Kami tidak menyimpan data kartu atau rekening Anda.</p>
        </Panel>
      )}
      {offered.length === 0 && pro && (
        <Panel title="Paket tertinggi"><p className="mb-0 text-muted">Anda sudah memakai paket terlengkap yang kami jual. Terima kasih!</p></Panel>
      )}

      {columns.length > 1 && (
        <Panel title="Perbandingan paket">
          <div className="table-responsive">
            <table className="table table-sm plan-table">
              <thead><tr><th></th>{columns.map((c) => <th key={c.id}>{c.name}{c.id === site.package && pro ? " (Anda)" : ""}</th>)}</tr></thead>
              <tbody>
                {COMPARE.map(([k, label, type]) => (
                  <tr key={k}><td>{label}</td>{columns.map((c) => <td key={c.id}>{cell(c.features, k, type)}</td>)}</tr>
                ))}
                <tr><td>Situs tampil publik</td>{columns.map((c) => <td key={c.id}>{c.kind === "trial" ? `${TRIAL_DAYS} hari` : "Selamanya"}</td>)}</tr>
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <Panel title="Ajak teman, dapat potongan" desc={`Bagikan tautan ini. Setiap teman yang mendaftar lewat tautan Anda lalu membayar paket pertama kali memberi Anda saldo${refs?.reward ? ` ${rupiah(refs.reward)}` : ""}, dipotong otomatis dari pembelian atau naik paket berikutnya.`}>
        <div className="domain-row">
          <code className="text-break">{refLink}</code>
          <CopyButton text={refLink} label="Salin tautan" />
        </div>
        {refs && (
          <p className="text-muted small mt-2 mb-0">
            {refs.joined} teman mendaftar · {refs.rewarded} sudah membayar · saldo Anda {rupiah(balance)}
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
          onMidtrans={() => { const p = pay; setPay(null); run(p.key, () => checkout(p.plan)); }}
        />
      )}
    </>
  );
}
