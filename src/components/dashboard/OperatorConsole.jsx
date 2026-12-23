import React, { useEffect, useState } from "react";
import { Button, Form, Spinner } from "react-bootstrap";
import { proofUrl, referralReward, resetPlanCatalog, uploadPaymentImage } from "../../lib/content";
import { MethodLogo } from "./ManualPay";
import { toCsv } from "../../lib/csv";
import { DEFAULT_PLANS, FEATURE_FIELDS, PLAN_KINDS, catalogFrom, featuresOf, isForever, paymentLabel, rupiah } from "../../lib/plans";
import templates from "../../data/templates";
import { cvTemplates } from "../CvPage";
import { fmtDate } from "./ui";

// Operator panel tabs for the business side: users, orders/payments, income, and the plan catalog.
// Every RPC behind them refuses non-operators server-side (schema.sql, admin_*).

const statusLabel = { pending: "Menunggu", paid: "Lunas", expired: "Kedaluwarsa", failed: "Gagal" };
const statusClass = { paid: "ok", pending: "wait" };
const month = (d) => new Date(d).toLocaleDateString("id-ID", { month: "long", year: "numeric" });

export const Empty = ({ icon, text }) => (
  <div className="op-empty"><i className={`bi ${icon}`}></i><p>{text}</p></div>
);

export function RevenueTable({ rows }) {
  if (!rows?.length) return <Empty icon="bi-graph-up" text="Belum ada pembayaran dalam 12 bulan terakhir." />;
  const total = rows.reduce((a, r) => a + Number(r.revenue), 0);
  return (
    <div className="operator-report">
      <div className="d-flex justify-content-between align-items-baseline mb-2">
        <strong>Penghasilan per bulan</strong>
        <span className="text-muted small">12 bulan: <b>{rupiah(total)}</b></span>
      </div>
      <div className="table-responsive">
        <table className="table table-sm mb-0">
          <thead><tr><th>Bulan</th><th>Pembayaran lunas</th><th>Penghasilan</th><th>Pesanan menunggu</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.month}><td>{month(r.month)}</td><td>{r.paid}</td><td><b>{rupiah(r.revenue)}</b></td><td>{r.pending}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function UsersTab({ rows, onSearch }) {
  const [q, setQ] = useState("");
  return (
    <section className="operator-body">
      <Form onSubmit={(e) => { e.preventDefault(); onSearch(q); }} className="d-flex gap-2 mb-3">
        <Form.Control placeholder="Cari email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari pengguna" />
        <Button type="submit" variant="light" aria-label="Cari"><i className="bi bi-search"></i></Button>
      </Form>
      <div className="table-responsive">
        <table className="table align-middle">
          <thead><tr><th>Email</th><th>Daftar</th><th>Terakhir masuk</th><th>Situs</th><th>Situs Pro</th><th>Total bayar</th><th>Agensi/Institusi</th></tr></thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.user_id}>
                <td><span className="op-avatar" aria-hidden="true">{(u.email || "?")[0].toUpperCase()}</span>{u.email}</td>
                <td className="small">{fmtDate(u.signed_up_at)}</td>
                <td className="small">{u.last_sign_in_at ? fmtDate(u.last_sign_in_at) : "—"}</td>
                <td>{u.sites}</td>
                <td>{u.paid_sites}</td>
                <td>{Number(u.paid_total) > 0 ? rupiah(u.paid_total) : "—"}</td>
                <td className="small">{!u.agency_until ? "—" : isForever(u.agency_until) ? "selamanya" : `s.d. ${fmtDate(u.agency_until)}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && <Empty icon="bi-search" text="Tidak ada pengguna yang cocok." />}
      {rows.length === 500 && <p className="small text-muted">Menampilkan 500 terbaru. Persempit dengan pencarian.</p>}
    </section>
  );
}

const needsReview = (p) => p.method === "manual" && p.status === "pending" && !!p.proof_at;

export function PaymentsTab({ rows, plans = catalogFrom(), rpc, onChanged }) {
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const review = async (p, ok) => {
    const note = ok ? "" : window.prompt(`Tolak pembayaran ${p.order_id}? Tulis alasannya (dilihat pengguna):`, "Bukti tidak sesuai atau dana belum masuk.");
    if (!ok && note === null) return;
    if (ok && !window.confirm(`Setujui ${p.order_id} sebesar ${rupiah(p.amount)}? Paket langsung aktif.`)) return;
    setBusy(p.order_id);
    setErr("");
    try {
      await rpc("admin_review_payment", { p_order: p.order_id, p_ok: ok, p_note: note });
      await onChanged();
    } catch (e) {
      setErr(e.message);
    }
    setBusy("");
  };
  const openProof = async (p) => {
    const tab = window.open("", "_blank"); // before the await so popup blockers allow it
    try {
      const url = await proofUrl(p.proof_path);
      if (tab) tab.location = url;
      else window.location.assign(url);
    } catch (e) {
      tab?.close();
      setErr(e.message);
    }
  };
  const [filter, setFilter] = useState("");
  const shown = rows.filter((p) => !filter || (filter === "review" ? needsReview(p) : filter === "closed" ? ["expired", "failed"].includes(p.status) : p.status === filter));
  const paid = rows.filter((p) => p.status === "paid");
  const download = () => {
    const csv = toCsv([
      ["Tanggal pesan", "Tanggal bayar", "No. pesanan", "Email", "Situs", "Paket", "Jumlah", "Status", "Metode"],
      ...shown.map((p) => [p.created_at, p.paid_at || "", p.order_id, p.email || "", p.slug || "", paymentLabel(p, plans), p.amount, statusLabel[p.status] || p.status, p.method === "manual" ? p.method_name || "Manual" : "Midtrans"]),
    ]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `pembayaran-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <section className="operator-body">
      <div className="d-flex flex-wrap gap-3 align-items-center mb-3">
        <div className="segmented" role="group" aria-label="Status pesanan">
          {[["", `Semua (${rows.length})`], ["review", `Perlu dicek (${rows.filter(needsReview).length})`], ["paid", `Lunas (${paid.length})`], ["pending", "Menunggu"], ["closed", "Gagal/kedaluwarsa"]].map(([v, label]) => (
            <button key={v} type="button" className={filter === v ? "active" : ""} aria-pressed={filter === v} onClick={() => setFilter(v)}>{label}</button>
          ))}
        </div>
        <span className="text-muted small">Total lunas di daftar ini: <b>{rupiah(paid.reduce((a, p) => a + p.amount, 0))}</b></span>
        <Button size="sm" variant="light" className="ms-auto" onClick={download} disabled={!shown.length}><i className="bi bi-download"></i> Unduh CSV</Button>
      </div>
      <div className="table-responsive">
        <table className="table align-middle">
          <thead><tr><th>Tanggal</th><th>No. pesanan</th><th>Akun</th><th>Situs</th><th>Paket</th><th>Jumlah</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.order_id}>
                <td className="small">{fmtDate(p.paid_at || p.created_at)}</td>
                <td><code>{p.order_id}</code></td>
                <td>{p.email || <span className="text-muted">akun dihapus</span>}</td>
                <td>{p.slug || "—"}</td>
                <td>{paymentLabel(p, plans)}</td>
                <td>{rupiah(p.amount)}</td>
                <td>
                  <span className={`domain-badge ${statusClass[p.status] || ""}`}>{needsReview(p) ? "Perlu dicek" : statusLabel[p.status] || p.status}</span>
                  <div className="small text-muted">{p.method === "manual" ? p.method_name : "Midtrans"}</div>
                  {p.note && <div className="small text-danger">{p.note}</div>}
                </td>
                <td className="text-end text-nowrap">
                  {p.proof_path && <Button size="sm" variant="light" onClick={() => openProof(p)}><i className="bi bi-image"></i> Bukti</Button>}{" "}
                  {p.method === "manual" && p.status === "pending" && (
                    <>
                      <Button size="sm" variant="outline-success" disabled={!!busy} onClick={() => review(p, true)}>{busy === p.order_id ? <Spinner size="sm" /> : "Setujui"}</Button>{" "}
                      <Button size="sm" variant="outline-danger" disabled={!!busy} onClick={() => review(p, false)}>Tolak</Button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {err && <div className="text-danger small mt-2" role="alert">{err}</div>}
      {shown.length === 0 && <Empty icon="bi-receipt" text="Tidak ada pesanan dengan status ini." />}
      {rows.length === 500 && <p className="small text-muted">Menampilkan 500 pesanan terbaru.</p>}
    </section>
  );
}

const KIND_LABEL = { trial: "Masa coba", pro: "Perorangan", agency: "Agensi", institution: "Institusi" };

// Which templates a package may use: all (null) or a picked list.
function TemplatePick({ label, all, value, onChange, id }) {
  const picked = Array.isArray(value);
  const toggle = (tid) => onChange(value.includes(tid) ? value.filter((x) => x !== tid) : [...value, tid]);
  return (
    <fieldset className="col-12">
      <legend className="form-label mb-1">{label}</legend>
      <div className="d-flex gap-3 mb-2">
        <Form.Check type="radio" id={`${id}-all`} name={id} label={`Semua (${all.length})`} checked={!picked} onChange={() => onChange(null)} />
        <Form.Check type="radio" id={`${id}-some`} name={id} label={picked ? `Pilih sendiri (${value.length})` : "Pilih sendiri"} checked={picked} onChange={() => onChange(all.slice(0, 3).map((t) => t.id))} />
      </div>
      {picked && (
        <div className="op-tpl-list">
          {all.map((t) => <Form.Check key={t.id} id={`${id}-${t.id}`} label={t.name} checked={value.includes(t.id)} onChange={() => toggle(t.id)} />)}
        </div>
      )}
    </fieldset>
  );
}

// v16: what a package allows. Missing keys mean the trial's value.
function FeaturesEditor({ kind, value, onChange, pid }) {
  const f = featuresOf(value);
  const set = (k, v) => onChange({ ...f, [k]: v });
  return (
    <>
      <TemplatePick id={`plan-${pid}-tpl`} label="Template situs" all={templates} value={f.templates} onChange={(v) => set("templates", v)} />
      <TemplatePick id={`plan-${pid}-cvtpl`} label="Template CV" all={cvTemplates} value={f.cv_templates} onChange={(v) => set("cv_templates", v)} />
      <div className="col-12">
        <div className="op-feature-grid">
          {FEATURE_FIELDS.filter(([k]) => k !== "csv_import" || kind === "agency" || kind === "institution").map(([k, label, type]) => (
            type === "bool" ? (
              <Form.Check key={k} type="switch" id={`plan-${pid}-${k}`} label={label} checked={!!f[k]} onChange={(e) => set(k, e.target.checked)} />
            ) : (
              <Form.Group key={k} controlId={`plan-${pid}-${k}`}>
                <Form.Label className="small">{label}</Form.Label>
                <div className="d-flex gap-2">
                  <Form.Control size="sm" type="number" min={type === "limit" ? 1 : 0} max={102400} value={f[k] ?? ""} placeholder={type === "limit" ? "kosong = tanpa batas" : ""}
                    required={type !== "limit"} onChange={(e) => set(k, e.target.value === "" ? (type === "limit" ? null : 0) : Number(e.target.value))} />
                  {k === "ai_quota" && (
                    <Form.Select size="sm" aria-label="Kuota AI per" value={f.ai_per} onChange={(e) => set("ai_per", e.target.value)} style={{ maxWidth: 110 }}>
                      <option value="day">per hari</option>
                      <option value="month">per bulan</option>
                    </Form.Select>
                  )}
                </div>
              </Form.Group>
            )
          ))}
        </div>
      </div>
    </>
  );
}
const slugify = (t) => t.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/^(\d)/, "p-$1").slice(0, 30);

// Add (row null) or edit one package. The kind of an existing package is fixed; empty monthly price = yearly only.
function PlanForm({ row, taken, rpc, onDone, onCancel }) {
  const isNew = !row;
  const [f, setF] = useState({
    kind: row?.kind || "pro", name: row?.name || "", description: row?.description || "",
    price: row?.price ?? "", sites: row?.max_sites ?? 10, sort: row?.sort ?? 0,
    features: row?.features || DEFAULT_PLANS.pro.features,
  });
  const trial = f.kind === "trial";
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const id = row?.id || slugify(f.name);
  const dup = isNew && taken.includes(id);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await rpc("admin_save_plan", {
        p_id: id, p_kind: f.kind, p_name: f.name, p_description: f.description,
        p_price: trial ? 0 : Number(f.price),
        p_sites: f.kind === "pro" || trial ? null : Number(f.sites), p_active: row ? row.active : true, p_sort: Number(f.sort) || 0,
        p_features: f.features,
      });
      resetPlanCatalog();
      onDone(isNew ? `Paket ${f.name} ditambahkan.` : "Tersimpan. Harga baru berlaku untuk pesanan berikutnya.");
    } catch (er) {
      setErr(er.message);
      setBusy(false);
    }
  };
  const pid = row?.id || "new";
  return (
    <Form onSubmit={save} className="op-plan-form">
      <div className="row g-3">
        <Form.Group className="col-md-6" controlId={`plan-${pid}-name`}>
          <Form.Label>Nama paket</Form.Label>
          <Form.Control required maxLength={40} value={f.name} onChange={set("name")} isInvalid={dup || (isNew && f.name && id.length < 2)} autoFocus={isNew} />
          <Form.Control.Feedback type="invalid">{dup ? "Sudah ada paket dengan nama ini." : "Pakai huruf atau angka."}</Form.Control.Feedback>
        </Form.Group>
        {!trial && (
          <Form.Group className="col-md-6" controlId={`plan-${pid}-kind`}>
            <Form.Label>Jenis</Form.Label>
            <Form.Select value={f.kind} onChange={set("kind")} disabled={!isNew}>
              {Object.entries(PLAN_KINDS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </Form.Select>
            <Form.Text muted>{isNew ? "Jumlah situs per akun. Fitur diatur di bawah." : "Jenis tidak bisa diubah. Buat paket baru bila perlu."}</Form.Text>
          </Form.Group>
        )}
        {!trial && (
          <Form.Group className="col-6 col-md-3" controlId={`plan-${pid}-price`}>
            <Form.Label>Harga sekali bayar (Rp)</Form.Label>
            <Form.Control required type="number" min={1000} step={1000} value={f.price} onChange={set("price")} />
            <Form.Text muted>Paket aktif selamanya.</Form.Text>
          </Form.Group>
        )}
        {(f.kind === "agency" || f.kind === "institution") && (
          <Form.Group className="col-6 col-md-3" controlId={`plan-${pid}-sites`}>
            <Form.Label>Jumlah situs</Form.Label>
            <Form.Control required type="number" min={2} max={1000} value={f.sites} onChange={set("sites")} />
          </Form.Group>
        )}
        <Form.Group className="col-6 col-md-3" controlId={`plan-${pid}-sort`}>
          <Form.Label>Urutan tampil</Form.Label>
          <Form.Control type="number" min={0} max={99} value={f.sort} onChange={set("sort")} />
        </Form.Group>
        <Form.Group className="col-12" controlId={`plan-${pid}-desc`}>
          <Form.Label>Deskripsi</Form.Label>
          <Form.Control as="textarea" rows={2} maxLength={300} value={f.description} onChange={set("description")} />
          <Form.Text muted>Tampil di halaman depan dan menu Paket. Maksimal 300 karakter.</Form.Text>
        </Form.Group>
        <div className="col-12"><strong className="d-block mt-2">Fitur paket{trial ? " (selama masa coba 30 hari)" : ""}</strong></div>
        <FeaturesEditor kind={f.kind} pid={pid} value={f.features} onChange={(v) => setF((x) => ({ ...x, features: v }))} />
      </div>
      {err && <div className="text-danger small mt-2">{err}</div>}
      <div className="d-flex gap-2 mt-3">
        <Button type="submit" size="sm" className="btn-save" disabled={busy || dup}>{busy ? <Spinner size="sm" /> : isNew ? "Tambah paket" : "Simpan"}</Button>
        <Button type="button" size="sm" variant="light" onClick={onCancel} disabled={busy}>Batal</Button>
      </div>
    </Form>
  );
}

const featureSummary = (features) => {
  const f = featuresOf(features);
  const n = (list, all) => (Array.isArray(list) ? `${list.length}/${all}` : "semua");
  return [`Template ${n(f.templates, templates.length)}`, `CV ${n(f.cv_templates, cvTemplates.length)}`, f.portfolio == null ? "portofolio tanpa batas" : `${f.portfolio} portofolio`,
    `${f.storage_mb} MB`, `AI ${f.ai_quota}/${f.ai_per === "day" ? "hari" : "bulan"}`, ...FEATURE_FIELDS.filter(([k, , t]) => t === "bool" && f[k]).map(([, l]) => l)].join(" · ");
};

export function PricesTab({ rows, rpc, onSaved }) {
  const plans = catalogFrom(rows);
  const [editing, setEditing] = useState(null); // plan id, "new" or null
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null);
  const done = (text) => {
    setEditing(null);
    setMsg({ ok: true, text });
    onSaved();
  };
  const toggle = async (p) => {
    if (p.active && !window.confirm(`Sembunyikan paket ${p.name}? Paket tidak bisa dibeli lagi. Pembeli lama tetap aktif sampai masa berlakunya habis.`)) return;
    setBusy(p.id);
    setMsg(null);
    try {
      await rpc("admin_save_plan", {
        p_id: p.id, p_kind: p.kind, p_name: p.name, p_description: p.description,
        p_price: p.price, p_sites: p.max_sites, p_active: !p.active, p_sort: p.sort ?? 0, p_features: p.features,
      });
      resetPlanCatalog();
      done(p.active ? `Paket ${p.name} disembunyikan.` : `Paket ${p.name} tampil lagi.`);
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    }
    setBusy("");
  };
  return (
    <section className="operator-body">
      <div className="d-flex flex-wrap gap-3 align-items-center mb-3">
        <p className="text-muted mb-0 flex-grow-1">
          Perubahan langsung tampil di halaman depan dan menu Paket, dan dipakai untuk pesanan baru. Pesanan yang sudah dibuat tetap dengan harga lamanya.
        </p>
        <Button size="sm" className="btn-save" onClick={() => { setEditing("new"); setMsg(null); }} disabled={editing === "new"}>
          <i className="bi bi-plus-lg"></i> Tambah paket
        </Button>
      </div>
      {msg && <div className={`small mb-3 ${msg.ok ? "text-success" : "text-danger"}`} role="status">{msg.text}</div>}
      {editing === "new" && (
        <div className="operator-report"><strong className="d-block mb-3">Paket baru</strong>
          <PlanForm row={null} taken={plans.map((p) => p.id)} rpc={rpc} onDone={done} onCancel={() => setEditing(null)} />
        </div>
      )}
      {plans.map((p) => (
        <div key={`${p.id}-${p.updated_at}`} className={`operator-report op-plan ${p.active ? "" : "is-hidden"}`}>
          <div className="d-flex flex-wrap gap-2 align-items-center">
            <strong className="fs-6">{p.name}</strong>
            <span className="domain-badge">{KIND_LABEL[p.kind]}{p.max_sites ? ` · ${p.max_sites} situs` : ""}</span>
            {!p.active && <span className="domain-badge wait">Disembunyikan</span>}
            <span className="ms-auto text-muted small">{p.kind === "trial" ? "Gratis 30 hari" : `${rupiah(p.price)} sekali bayar`}</span>
          </div>
          {editing === p.id ? (
            <div className="mt-3"><PlanForm row={p} taken={[]} rpc={rpc} onDone={done} onCancel={() => setEditing(null)} /></div>
          ) : (
            <>
              {p.description && <p className="text-muted small mb-2 mt-1">{p.description}</p>}
              <p className="small text-muted mb-2">{featureSummary(p.features)}</p>
              <div className="d-flex gap-2 mt-2">
                <Button size="sm" variant="light" onClick={() => { setEditing(p.id); setMsg(null); }}><i className="bi bi-pencil"></i> {p.kind === "trial" ? "Atur fitur" : "Ubah"}</Button>
                {p.kind !== "trial" && (
                  <Button size="sm" variant={p.active ? "outline-danger" : "outline-success"} disabled={busy === p.id} onClick={() => toggle(p)}>
                    {busy === p.id ? <Spinner size="sm" /> : p.active ? <><i className="bi bi-eye-slash"></i> Sembunyikan</> : <><i className="bi bi-eye"></i> Tampilkan</>}
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      ))}
      <ReferralReward rpc={rpc} />
    </section>
  );
}

// v17: what a referrer earns (balance off their next purchase) when someone they referred first pays.
function ReferralReward({ rpc }) {
  const [v, setV] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    referralReward().then((n) => n != null && setV(String(n)), () => {});
  }, []);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await rpc("admin_set_referral_reward", { p_amount: Number(v) });
      setMsg({ ok: true, text: "Hadiah referral tersimpan." });
    } catch (er) {
      setMsg({ ok: false, text: er.message });
    }
    setBusy(false);
  };
  return (
    <form className="operator-report" onSubmit={save}>
      <strong className="d-block mb-1">Hadiah referral</strong>
      <p className="text-muted small mb-2">Saldo yang didapat perujuk saat teman yang dirujuk membayar pertama kali. Dipotong otomatis dari pembelian atau naik paket berikutnya (minimal tetap bayar Rp1.000). 0 = tanpa hadiah.</p>
      <div className="d-flex gap-2 align-items-end flex-wrap">
        <Form.Group controlId="op-ref-reward">
          <Form.Label className="small">Hadiah per rujukan (Rp)</Form.Label>
          <Form.Control size="sm" type="number" min={0} max={10000000} step={1000} required value={v} onChange={(e) => setV(e.target.value)} />
        </Form.Group>
        <Button size="sm" type="submit" className="btn-save" disabled={busy}>{busy ? <Spinner size="sm" /> : "Simpan"}</Button>
      </div>
      {msg && <div className={`small mt-2 ${msg.ok ? "text-success" : "text-danger"}`} role="status">{msg.text}</div>}
    </form>
  );
}

// ---------- Payment methods (QRIS / bank transfer) ----------
const blankMethod = { kind: "bank", name: "", bank_name: "", account_name: "", account_number: "", logo_url: null, qris_url: null, fee: 0, active: true, sort: 0 };

function ImagePick({ label, value, onChange, id }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const pick = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setBusy(true);
    setErr("");
    try {
      onChange(await uploadPaymentImage(file));
    } catch (er) {
      setErr(er.message);
    }
    setBusy(false);
  };
  return (
    <Form.Group controlId={id}>
      <Form.Label>{label}</Form.Label>
      <div className="d-flex align-items-center gap-2">
        {value ? <img src={value} alt="" className="pay-thumb" /> : <span className="pay-thumb pay-logo-icon"><i className="bi bi-image"></i></span>}
        <Form.Control type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={pick} disabled={busy} />
        {busy && <Spinner size="sm" />}
        {value && !busy && <Button size="sm" variant="light" onClick={() => onChange(null)} aria-label={`Hapus ${label.toLowerCase()}`}><i className="bi bi-x-lg"></i></Button>}
      </div>
      {err && <div className="text-danger small">{err}</div>}
    </Form.Group>
  );
}

function MethodForm({ row, onSave, onCancel }) {
  const [f, setF] = useState({ ...blankMethod, ...row });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const bank = f.kind === "bank";
  const pid = row?.id || "new";
  const submit = async (e) => {
    e.preventDefault();
    if (!bank && !f.qris_url) return setErr("Unggah gambar QRIS dulu.");
    setBusy(true);
    setErr("");
    try {
      await onSave({ ...f, fee: Number(f.fee) || 0, sort: Number(f.sort) || 0, name: f.name.trim(), account_number: f.account_number.trim() });
    } catch (er) {
      setErr(er.message);
      setBusy(false);
    }
  };
  return (
    <Form onSubmit={submit} className="op-plan-form">
      <div className="row g-3">
        <Form.Group className="col-md-4" controlId={`pm-${pid}-kind`}>
          <Form.Label>Jenis</Form.Label>
          <Form.Select value={f.kind} onChange={set("kind")}>
            <option value="bank">Transfer bank</option>
            <option value="qris">QRIS</option>
          </Form.Select>
        </Form.Group>
        <Form.Group className="col-md-8" controlId={`pm-${pid}-name`}>
          <Form.Label>Nama metode</Form.Label>
          <Form.Control required maxLength={60} value={f.name} onChange={set("name")} placeholder={bank ? "Transfer BCA" : "QRIS KawanCV"} />
        </Form.Group>
        {bank && (
          <>
            <Form.Group className="col-md-4" controlId={`pm-${pid}-bank`}>
              <Form.Label>Nama bank</Form.Label>
              <Form.Control required maxLength={60} value={f.bank_name} onChange={set("bank_name")} placeholder="BCA" />
            </Form.Group>
            <Form.Group className="col-md-4" controlId={`pm-${pid}-number`}>
              <Form.Label>Nomor rekening</Form.Label>
              <Form.Control required maxLength={40} pattern="[0-9 .\-]*[0-9][0-9 .\-]*" inputMode="numeric" value={f.account_number} onChange={set("account_number")} />
            </Form.Group>
            <Form.Group className="col-md-4" controlId={`pm-${pid}-holder`}>
              <Form.Label>Nama pemilik rekening</Form.Label>
              <Form.Control required maxLength={80} value={f.account_name} onChange={set("account_name")} placeholder="PT Carina Solusi Digital" />
            </Form.Group>
          </>
        )}
        <div className="col-md-6"><ImagePick id={`pm-${pid}-logo`} label="Logo bank" value={f.logo_url} onChange={(v) => setF((x) => ({ ...x, logo_url: v }))} /></div>
        {!bank && <div className="col-md-6"><ImagePick id={`pm-${pid}-qris`} label="Gambar QRIS" value={f.qris_url} onChange={(v) => setF((x) => ({ ...x, qris_url: v }))} /></div>}
        <Form.Group className="col-6 col-md-3" controlId={`pm-${pid}-fee`}>
          <Form.Label>Biaya admin (Rp)</Form.Label>
          <Form.Control type="number" min={0} max={1000000} step={100} value={f.fee} onChange={set("fee")} />
          <Form.Text muted>Ditambahkan ke harga paket. 0 = gratis.</Form.Text>
        </Form.Group>
        <Form.Group className="col-6 col-md-3" controlId={`pm-${pid}-sort`}>
          <Form.Label>Urutan tampil</Form.Label>
          <Form.Control type="number" min={0} max={99} value={f.sort} onChange={set("sort")} />
        </Form.Group>
        <Form.Group className="col-md-6 d-flex align-items-end" controlId={`pm-${pid}-active`}>
          <Form.Check type="switch" label="Tampilkan ke pengguna" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />
        </Form.Group>
      </div>
      {err && <div className="text-danger small mt-2" role="alert">{err}</div>}
      <div className="d-flex gap-2 mt-3">
        <Button type="submit" size="sm" className="btn-save" disabled={busy}>{busy ? <Spinner size="sm" /> : row?.id ? "Simpan" : "Tambah metode"}</Button>
        <Button type="button" size="sm" variant="light" onClick={onCancel} disabled={busy}>Batal</Button>
      </div>
    </Form>
  );
}

// save(row) inserts (no id) or updates; remove(id) deletes. Orders keep the method's name (payments.method_name).
export function MethodsTab({ rows, save, remove }) {
  const [editing, setEditing] = useState(null); // id, "new" or null
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState("");
  const done = async (row) => {
    await save(row);
    setEditing(null);
    setMsg({ ok: true, text: row.id ? "Tersimpan." : `Metode ${row.name} ditambahkan.` });
  };
  const del = async (m) => {
    if (!window.confirm(`Hapus metode ${m.name}? Pesanan yang sudah dibuat tetap menyimpan nama metodenya.`)) return;
    setBusy(m.id);
    try {
      await remove(m.id);
      setMsg({ ok: true, text: `Metode ${m.name} dihapus.` });
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    }
    setBusy("");
  };
  return (
    <section className="operator-body">
      <div className="d-flex flex-wrap gap-3 align-items-center mb-3">
        <p className="text-muted mb-0 flex-grow-1">
          Tampil di menu Paket pengguna di samping pembayaran otomatis Midtrans. Pengguna mengunggah bukti, lalu Anda setujui di tab Pembayaran.
        </p>
        <Button size="sm" className="btn-save" onClick={() => { setEditing("new"); setMsg(null); }} disabled={editing === "new"}>
          <i className="bi bi-plus-lg"></i> Tambah metode
        </Button>
      </div>
      {msg && <div className={`small mb-3 ${msg.ok ? "text-success" : "text-danger"}`} role="status">{msg.text}</div>}
      {editing === "new" && (
        <div className="operator-report"><strong className="d-block mb-3">Metode baru</strong>
          <MethodForm row={null} onSave={done} onCancel={() => setEditing(null)} />
        </div>
      )}
      {rows.length === 0 && editing !== "new" && <Empty icon="bi-wallet2" text="Belum ada metode manual. Pengguna hanya bisa membayar lewat Midtrans." />}
      {rows.map((m) => (
        <div key={m.id} className={`operator-report op-plan ${m.active ? "" : "is-hidden"}`}>
          <div className="d-flex flex-wrap gap-3 align-items-center">
            <MethodLogo m={m} />
            <div className="flex-grow-1">
              <strong>{m.name}</strong> {!m.active && <span className="domain-badge wait ms-1">Disembunyikan</span>}
              <div className="small text-muted">
                {m.kind === "qris" ? "QRIS" : `${m.bank_name} · ${m.account_number} · a.n. ${m.account_name}`}
                {m.fee > 0 ? ` · biaya ${rupiah(m.fee)}` : " · tanpa biaya"}
              </div>
            </div>
            {m.kind === "qris" && m.qris_url && <img src={m.qris_url} alt="QRIS" className="pay-thumb" />}
          </div>
          {editing === m.id ? (
            <div className="mt-3"><MethodForm row={m} onSave={done} onCancel={() => setEditing(null)} /></div>
          ) : (
            <div className="d-flex gap-2 mt-2">
              <Button size="sm" variant="light" onClick={() => { setEditing(m.id); setMsg(null); }}><i className="bi bi-pencil"></i> Ubah</Button>
              <Button size="sm" variant="outline-danger" disabled={busy === m.id} onClick={() => del(m)}>
                {busy === m.id ? <Spinner size="sm" /> : <><i className="bi bi-trash"></i> Hapus</>}
              </Button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
