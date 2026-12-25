import React, { useEffect, useState } from "react";
import { Button, Spinner } from "react-bootstrap";
import { cancelManualOrder, checkout, currentSite, getAgency, listPayments, midtransEnabled, paymentMethods, planCatalog, shownTemplateCount } from "../../lib/content";
import PayModal from "./ManualPay";
import { cvTemplates } from "../CvPage";
import { ROOT_DOMAIN } from "../../lib/edition";
import { receiptHtml } from "../../lib/receipt";
import { supabase } from "../../lib/supabase";
import { AGENCY_SITES, FEATURE_FIELDS, isForever, planCard, paymentLabel, priceTerm, durationLabel, catalogFrom, isLive, isPro, rupiah, storageLabel, trialDays } from "../../lib/plans";
import { Panel, fmtDate } from "./ui";
import { ask } from "./dialog";

// SaaS: the site's package, the trial, buying or upgrading a package (paid once; an upgrade pays the
// difference, the SQL cvcms_quote has the final word) and the payment history.
// v21: templates still in testing are not counted for ordinary users.
const counts = () => ({ templates: shownTemplateCount(), cvTemplates: cvTemplates.length });
// One comparison cell: a template count, a limit, a yes/no or a number.
function cell(f, key, type) {
  if (key === "templates") return Array.isArray(f.templates) ? f.templates.length : `Semua (${counts().templates})`;
  if (key === "cv_templates") return Array.isArray(f.cv_templates) ? f.cv_templates.length : `Semua (${counts().cvTemplates})`;
  if (key === "storage_mb") return storageLabel(f.storage_mb);
  if (type === "limit") return f[key] == null ? "Tanpa batas" : f[key];
  if (type === "bool") return f[key] ? <i className="bi bi-check-lg text-success" aria-label="Ya"></i> : "—";
  if (key === "ai_quota") return `${f.ai_quota} per ${f.ai_per === "day" ? "hari" : "bulan"}`;
  return f[key];
}
const COMPARE = [["templates", "Templat situs"], ["cv_templates", "Templat CV"], ...FEATURE_FIELDS.map(([k, l, t]) => [k, l.replace(" (MB)", ""), t])];
const statusLabel = { pending: "Menunggu pembayaran", paid: "Lunas", expired: "Kedaluwarsa", failed: "Gagal" };

export default function BillingSettings({ notify, onChange }) {
  const site = currentSite();
  const pro = isPro(site);
  const [payments, setPayments] = useState(null);
  const [busy, setBusy] = useState("");

  const [plans, setCatalog] = useState(catalogFrom);
  const credit = site.credit || 0; // v24: a package bought for good, or the unused part of a timed one, counts toward another
  const creditFor = (x) => (x.id === site.package ? 0 : credit); // a renewal pays in full
  const current = plans.find((x) => x.id === site.package);
  const trial = plans.find((x) => x.kind === "trial");
  const offered = plans.filter((x) => x.active && x.kind !== "trial" && (x.id !== site.package || ((x.months || x.days) && !isForever(site.pro_until))) && (x.id === site.package || !credit || x.price > credit));
  // Each card lists only what it adds to the package before it ("Semua di Lite, plus:").
  const cardOf = (x) => planCard(plans, x, { ...counts(), root: ROOT_DOMAIN });
  const toPay = (x) => Math.max(x.price - creditFor(x), 1000);
  const [methods, setMethods] = useState([]);
  const [midtrans, setMidtrans] = useState(true);
  const [pay, setPay] = useState(null); // open payment dialog

  const [agency, setAgency] = useState(null);
  useEffect(() => {
    getAgency().then(setAgency, () => {});
    planCatalog().then(setCatalog);
    listPayments().then(setPayments, () => setPayments([]));
    paymentMethods().then(setMethods, () => {});
    midtransEnabled().then(setMidtrans, () => {});
  }, []);

  const openReceipt = async (p) => {
    const tab = window.open("", "_blank"); // opened before the await so popup blockers allow it
    const { data } = await supabase.auth.getUser();
    const url = URL.createObjectURL(new Blob([receiptHtml(p, { email: data.user?.email, site: `${ROOT_DOMAIN}/${site.slug}`, plans })], { type: "text/html" }));
    if (tab) tab.location = url;
    else window.location.assign(url);
  };

  // Only Midtrans on: straight to it. Manual methods on: choose in the dialog. Nothing on: say so.
  const buy = (plan) => {
    if (!methods.length && !midtrans) return notify("danger", "Pembayaran sedang tidak tersedia. Silakan coba lagi nanti atau hubungi kami.");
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
  const cancel = async (p) => {
    if (!(await ask(`Batalkan pesanan ${p.order_id}? Jangan batalkan bila Anda sudah mentransfer; unggah buktinya saja.`, { ok: "Batalkan pesanan" }))) return;
    setBusy(p.order_id);
    try {
      await cancelManualOrder(p.order_id);
      notify("success", "Pesanan dibatalkan.");
      setPayments(await listPayments());
    } catch (e) {
      notify("danger", e.message);
    }
    setBusy("");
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
          <span className={`plan-badge ${pro ? "pro" : ""}`}><i className={`bi ${pro ? "bi-gem" : "bi-person"}`}></i> {pro ? current?.name || "Pro" : trial?.name || "Trial"}</span>
          {pro && !forever && (
            <span className="text-muted fw-normal">
              {trialing ? "Masa coba" : "Aktif"} sampai {fmtDate(site.pro_until)}
              {daysLeft <= 7 && <b className="text-danger"> · tinggal {daysLeft} hari</b>}
            </span>
          )}
          {forever && <span className="text-muted fw-normal">aktif selamanya</span>}
          {!pro && isLive(site) && (
            <span className="text-muted fw-normal">
              Trial tampil publik sampai {fmtDate(site.trial_until)}
              {trialLeft <= 7 && <b className="text-danger"> · tinggal {trialLeft} hari</b>}
            </span>
          )}
        </div>
        {!isLive(site) && (
          <div className="trial-box">
            <div>
              <strong>{site.pro_until ? `Paket berakhir ${fmtDate(site.pro_until)}` : site.trial_until ? `Trial berakhir ${fmtDate(site.trial_until)}` : "Situs belum tampil publik"}</strong>
              <small>
                {site.pro_until ? "Situs Anda tidak bisa dibuka publik sampai paket diperpanjang." : "Anda bisa menyusun situs dan melihat pratinjau."}{" "}
                Pilih paket di bawah agar situs tampil di {ROOT_DOMAIN}/{site.slug}. Semua isi tetap tersimpan.
              </small>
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
          desc={credit
            ? `Bayar selisihnya saja: harga paket dikurangi ${rupiah(credit)} (${site.lifetime ? "paket" : "sisa masa aktif paket"} ${current?.name || "Anda"}).${site.lifetime ? "" : " Paket baru aktif mulai hari pembayaran."}`
            : "Sekali bayar untuk masa aktif paket, tanpa tagihan otomatis. QRIS, transfer bank (Virtual Account), atau e-wallet."}
        >
          <div className="pkg-grid">
            {offered.map((plan) => (
              <div key={plan.id} className={`pkg-card ${plan.featured ? "featured" : ""}`}>
                {plan.featured && <span className="pkg-badge">Rekomendasi</span>}
                <strong className="pkg-name">{plan.name}</strong>
                {plan.subtitle && <span className="pkg-sub">{plan.subtitle}</span>}
                {plan.description && <p className="text-muted small mb-2">{plan.description}</p>}
                <div className="pkg-price">
                  {creditFor(plan) > 0 && <s className="text-muted">{rupiah(plan.price)}</s>}
                  {rupiah(toPay(plan))}
                </div>
                <small className="text-muted d-block mb-2">
                  {plan.kind === "institution" ? `${rupiah(Math.round(plan.price / plan.max_sites))}/siswa · ` : ""}{priceTerm(plan.months, plan.days)}
                </small>
                {cardOf(plan).base && <p className="small fw-semibold mb-1">Semua di {cardOf(plan).base.name}, plus:</p>}
                <ul className="pkg-features">
                  {cardOf(plan).lines.map((l) => <li key={l}><i className="bi bi-check2"></i> {l}</li>)}
                </ul>
                <Button className="btn-save w-100 mt-auto" onClick={() => buy(plan)} disabled={!!busy}>
                  {busy === plan.id ? <Spinner size="sm" /> : plan.id === site.package ? "Perpanjang paket ini" : credit ? "Naik ke paket ini" : "Beli paket ini"}
                </Button>
              </div>
            ))}
          </div>
          <p className="text-muted small mt-3 mb-0">Tidak ada tagihan otomatis: perpanjangan dilakukan sendiri dan menambah masa aktif dari tanggal berakhir. Kami tidak menyimpan data kartu atau rekening Anda.</p>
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
                <tr><td>Situs tampil publik</td>{columns.map((c) => <td key={c.id}>{c.kind === "trial" ? `${trialDays(plans)} hari` : durationLabel(c.months, c.days).replace(/^./, (x) => x.toUpperCase())}</td>)}</tr>
              </tbody>
            </table>
          </div>
        </Panel>
      )}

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
                      <span className={`domain-badge ${p.held ? "wait" : p.status === "paid" ? "ok" : p.status === "pending" ? "wait" : "bad"}`}>
                        {p.held ? "Dibayar, ditinjau admin" : p.method === "manual" && p.status === "pending" ? (p.proof_at ? "Menunggu konfirmasi admin" : "Menunggu bukti bayar") : statusLabel[p.status] || p.status}
                      </span>
                      {p.note && <div className={`small mt-1 ${p.status === "failed" ? "text-danger" : "text-muted"}`}>{p.note}</div>}
                    </td>
                    <td><code>{p.order_id}</code></td>
                    <td>
                      <div className="d-flex flex-wrap gap-1 justify-content-end">
                        {p.status === "paid" && <Button size="sm" variant="light" onClick={() => openReceipt(p)}><i className="bi bi-receipt"></i> Kuitansi</Button>}
                        {p.method === "manual" && p.status === "pending" && !p.proof_at && (
                          <>
                            <Button size="sm" variant="light" onClick={() => setPay({ order: p })}><i className="bi bi-info-circle"></i> Cara bayar</Button>
                            <Button size="sm" className="btn-save" onClick={() => setPay({ order: p, upload: true })}><i className="bi bi-upload"></i> Unggah bukti</Button>
                            <Button size="sm" variant="outline-danger" disabled={busy === p.order_id} onClick={() => cancel(p)}>
                              {busy === p.order_id ? <Spinner size="sm" /> : <><i className="bi bi-x-lg"></i> Batalkan</>}
                            </Button>
                          </>
                        )}
                      </div>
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
          midtrans={midtrans}
          onClose={() => { setPay(null); listPayments().then(setPayments, () => {}); }}
          onDone={paid}
          onMidtrans={() => { const p = pay; setPay(null); run(p.key, () => checkout(p.plan)); }}
        />
      )}
    </>
  );
}
