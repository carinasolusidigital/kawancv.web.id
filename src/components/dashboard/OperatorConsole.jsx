import React, { useState } from "react";
import { Button, Form, InputGroup, Modal, Spinner } from "react-bootstrap";
import { aiAssist, proofUrl, resetPlanCatalog, uploadPaymentImage } from "../../lib/content";
import { MethodLogo } from "./ManualPay";
import { toCsv } from "../../lib/csv";
import { AI_PROVIDERS, MODEL_RE } from "../../lib/aiModels";
import { DEFAULT_PLANS, FEATURE_FIELDS, PLAN_KINDS, catalogFrom, durationLabel, featuresOf, isForever, paymentLabel, rupiah, TRIAL_DAYS } from "../../lib/plans";
import templates from "../../data/templates";
import { cvTemplates } from "../CvPage";
import { fmtDate } from "./ui";
import { ask } from "./dialog";

// Operator panel tabs for the business side: users, orders/payments, income, and the plan catalog.
// Every RPC behind them refuses non-operators server-side (schema.sql, admin_*).

const statusLabel = { pending: "Menunggu", paid: "Lunas", expired: "Kedaluwarsa", failed: "Gagal" };
const statusClass = { paid: "ok", pending: "wait" };
const month = (d) => new Date(d).toLocaleDateString("id-ID", { month: "long", year: "numeric" });

export const Empty = ({ icon, text }) => (
  <div className="op-empty"><i className={`bi ${icon}`}></i><p>{text}</p></div>
);

// v37: the roadmap's business metrics (docs/SAAS-ROADMAP.md section 5), each against its starting target.
const pct = (n, d) => (d ? (100 * n) / d : null);
const fmtPct = (v) => `${v.toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`;
const fmtNum = (v) => v.toLocaleString("id-ID", { maximumFractionDigits: 1 });
export const MIN_SAMPLE = 10; // below this a rate swings too much to judge against a target
const BADGE = {
  ok: ["text-bg-success", "Sesuai target"],
  high: ["text-bg-success", "Di atas target"],
  low: ["text-bg-warning", "Di bawah target"],
  few: ["text-bg-light border", "Data masih sedikit"],
  none: ["text-bg-light border", "Belum ada data"],
};
export function BusinessMetrics({ m }) {
  const n = (k) => m[k] ?? 0;
  const paid = n("churned_30d") + n("pro");
  const live = n("live_sites");
  const rows = [
    // label, value (null = no data), format, detail, target text, judge(value) -> ok/high/low, sample size, icon, colour
    { label: "Aktivasi", v: pct(n("activated_30d"), n("new_sites_30d")), show: fmtPct, icon: "bi-rocket-takeoff", color: "#2563eb",
      detail: `${n("activated_30d")} dari ${n("new_sites_30d")} situs baru terbit dalam 24 jam pertama (dibuat 1–30 hari lalu)`,
      target: "target ≥ 40%", judge: (v) => (v >= 40 ? "ok" : "low"), sample: n("new_sites_30d") },
    { label: "Konversi Trial", v: pct(n("converted_90d"), n("trial_ended_90d")), show: fmtPct, icon: "bi-graph-up-arrow", color: "#10b981",
      detail: `${n("converted_90d")} dari ${n("trial_ended_90d")} situs yang Trial-nya berakhir 7–90 hari lalu sudah membayar`,
      target: "target 2–4%", judge: (v) => (v > 4 ? "high" : v >= 2 ? "ok" : "low"), sample: n("trial_ended_90d") },
    { label: "Churn bulanan", v: pct(n("churned_30d"), paid), show: fmtPct, icon: "bi-box-arrow-right", color: "#ef4444",
      detail: `${n("churned_30d")} dari ${paid} paket berbayar habis tanpa diperpanjang (30 hari)`,
      target: "target < 5%", judge: (v) => (v < 5 ? "ok" : "low"), sample: paid },
    { label: "Rata-rata pembayaran", v: n("paid_orders_30d") ? Math.round(n("revenue_30d") / n("paid_orders_30d")) : null, show: rupiah, icon: "bi-receipt", color: "#0d9488",
      detail: `${n("paid_orders_30d")} pembayaran lunas (30 hari)` },
    { label: "Unduhan CV per situs", v: live ? n("cv_clicks_30d") / live : null, show: fmtNum, icon: "bi-file-earmark-arrow-down", color: "#f59e0b",
      detail: `${n("cv_clicks_30d")} klik unduh CV (30 hari) dari ${live} situs yang tampil publik` },
    { label: "AI per situs", v: live ? n("ai_requests_30d") / live : null, show: fmtNum, icon: "bi-stars", color: "#d946ef",
      detail: `${n("ai_requests_30d")} permintaan AI (30 hari) dibagi ${live} situs yang tampil publik; biaya dipantau di Claude Console / Google Cloud` },
  ];
  return (
    <section className="mb-4" aria-labelledby="biz-metrics">
      <h2 id="biz-metrics" className="h6 fw-bold mb-1">Metrik bisnis</h2>
      <p className="small text-muted mb-2">Patokan dari roadmap. Akun tester tidak dihitung; akun Agensi/Institusi tidak masuk aktivasi dan konversi. Penilaian target muncul setelah ada {MIN_SAMPLE} data.</p>
      <div className="stat-grid biz-metrics">
        {rows.map(({ label, v, show, detail, target, judge, sample, icon, color }) => {
          const state = !target ? null : v == null ? "none" : sample < MIN_SAMPLE ? "few" : judge(v);
          return (
            <div key={label} className="stat-tile" style={{ "--c": color }}>
              <span className="stat-icon"><i className={`bi ${icon}`} aria-hidden="true"></i></span>
              <strong>{v == null ? "–" : show(v)}</strong>
              <span>{label}</span>
              <small className="text-muted">{detail}</small>
              {target && <span className={`badge mt-1 ${BADGE[state][0]}`}>{BADGE[state][1]} · {target}</span>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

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

const ROLE_LABEL = { operator: "Admin", tester: "Penguji" };

// v21: admin makes an account a tester (tests features before release, gets packages without paying,
// stays out of the figures and the gallery) or an ordinary user again. The admin role itself is script-only.
export function UsersTab({ rows, onSearch, rpc, plans = [], onChanged }) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const run = async (id, name, args) => {
    setBusy(id);
    setErr("");
    try {
      await rpc(name, args);
      await onChanged();
    } catch (e) {
      setErr(e.message);
    }
    setBusy("");
  };
  const setRole = async (u, role) => {
    const msg = role === "tester"
      ? `Jadikan ${u.email} penguji? Akun ini melihat fitur yang sedang diuji, dan situsnya keluar dari statistik, galeri, dan sitemap.`
      : `Jadikan ${u.email} pengguna biasa? Paket gratis dari masa uji ikut dicabut, kecuali akun ini pernah membayar.`;
    if (await ask(msg)) run(u.user_id, "admin_set_role", { p_user: u.user_id, p_role: role });
  };
  return (
    <section className="operator-body">
      <Form onSubmit={(e) => { e.preventDefault(); onSearch(q); }} className="d-flex gap-2 mb-3">
        <Form.Control placeholder="Cari email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari pengguna" />
        <Button type="submit" variant="light" aria-label="Cari"><i className="bi bi-search"></i></Button>
      </Form>
      {err && <p className="text-danger small" role="alert">{err}</p>}
      <div className="table-responsive">
        <table className="table align-middle">
          <thead><tr><th>Email</th><th>Peran</th><th>Daftar</th><th>Terakhir masuk</th><th>Situs</th><th>Situs Pro</th><th>Total bayar</th><th>Agensi/Institusi</th></tr></thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.user_id}>
                <td><span className="op-avatar" aria-hidden="true">{(u.email || "?")[0].toUpperCase()}</span>{u.email}</td>
                <td className="small">
                  <span className={`domain-badge ${u.role === "tester" ? "wait" : u.role === "operator" ? "ok" : ""}`}>{ROLE_LABEL[u.role] || "Pengguna"}</span>
                  {u.role !== "operator" && (
                    <Button size="sm" variant="link" disabled={busy === u.user_id} onClick={() => setRole(u, u.role === "tester" ? "user" : "tester")}>
                      {u.role === "tester" ? "Jadikan pengguna" : "Jadikan penguji"}
                    </Button>
                  )}
                  {u.role === "tester" && (
                    <Form.Select size="sm" aria-label={`Paket penguji ${u.email}`} value={u.package && u.package !== "trial" ? u.package : ""} disabled={busy === u.user_id}
                      onChange={(e) => run(u.user_id, "admin_grant_package", { p_user: u.user_id, p_plan: e.target.value || null })}>
                      <option value="">Uji coba (tanpa paket)</option>
                      {plans.filter((p) => p.kind !== "trial").map((p) => <option key={p.id} value={p.id}>{p.name}, gratis</option>)}
                    </Form.Select>
                  )}
                </td>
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

const FLAG_STATES = [["off", "Mati"], ["testers", "Penguji saja"], ["all", "Semua pengguna"]];

// v21: features released step by step. A feature shows to testers (and admins) first, then to everyone.
export function FlagsTab({ rows, rpc, onChanged }) {
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const set = async (f, status) => {
    if (status === "all" && !(await ask(`Rilis "${f.name}" ke semua pengguna?`))) return;
    setBusy(f.key);
    setErr("");
    try {
      await rpc("admin_set_flag", { p_key: f.key, p_status: status });
      await onChanged();
    } catch (e) {
      setErr(e.message);
    }
    setBusy("");
  };
  return (
    <section className="operator-body">
      {err && <p className="text-danger small" role="alert">{err}</p>}
      {rows.map((f) => (
        <div key={f.key} className="d-flex flex-wrap align-items-center justify-content-between gap-2 py-2 border-bottom">
          <div>
            <strong>{f.name}</strong>
            {f.description && <div className="small text-muted">{f.description}</div>}
          </div>
          <div className="segmented" role="group" aria-label={`Status ${f.name}`}>
            {FLAG_STATES.map(([v, label]) => (
              <button key={v} type="button" className={f.status === v ? "active" : ""} aria-pressed={f.status === v} disabled={busy === f.key} onClick={() => f.status !== v && set(f, v)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      ))}
      {rows.length === 0 && <Empty icon="bi-toggles" text="Belum ada fitur yang bisa diatur." />}
    </section>
  );
}

// v41: beta feedback and browser errors. Copies of one error are grouped, newest first, and closed together.
export function FeedbackTab({ rows, rpc, onChanged }) {
  const [kind, setKind] = useState("feedback");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const groups = [];
  for (const r of rows.filter((x) => x.kind === kind)) {
    const g = kind === "error" && groups.find((x) => x.message === r.message);
    if (g) g.ids.push(r.id), g.users.add(r.email);
    else groups.push({ ...r, ids: [r.id], users: new Set([r.email]) });
  }
  const count = (k) => rows.filter((x) => x.kind === k).length;
  const resolve = async (g) => {
    setBusy(g.id);
    setErr("");
    try {
      await rpc("admin_resolve_feedback", { p_ids: g.ids });
      await onChanged();
    } catch (e) {
      setErr(e.message);
    }
    setBusy("");
  };
  return (
    <section className="operator-body">
      <div className="segmented mb-3" role="group" aria-label="Jenis">
        {[["feedback", "Masukan"], ["error", "Error browser"]].map(([k, label]) => (
          <button key={k} type="button" className={kind === k ? "active" : ""} aria-pressed={kind === k} onClick={() => setKind(k)}>
            {label} ({count(k)})
          </button>
        ))}
      </div>
      {err && <p className="text-danger small" role="alert">{err}</p>}
      {groups.length === 0 && <Empty icon="bi-check2-circle" text={kind === "error" ? "Tidak ada error terbuka." : "Tidak ada masukan terbuka."} />}
      {groups.map((g) => (
        <div key={g.id} className="operator-report">
          <div className="d-flex flex-wrap gap-2 align-items-center small text-muted">
            <b className="text-body">{g.email}</b>
            {g.slug && <span>situs {g.slug}</span>}
            {g.page && <span className="domain-badge wait">{g.page}</span>}
            {g.ids.length > 1 && <span className="badge bg-danger">{g.ids.length}× · {g.users.size} pengguna</span>}
            <span className="ms-auto">{fmtDate(g.created_at)}</span>
          </div>
          <p className={`mb-1 mt-2 ${kind === "error" ? "font-monospace small" : ""}`} style={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{g.message}</p>
          {g.detail && (
            <details className="small text-muted">
              <summary>{kind === "error" ? "Jejak error dan browser" : "Browser"}</summary>
              <pre className="mb-0 mt-1" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{g.detail}</pre>
            </details>
          )}
          <div className="d-flex flex-wrap gap-2 mt-2">
            {kind === "feedback" && (
              <a className="btn btn-sm btn-outline-primary" href={`mailto:${g.email}?subject=${encodeURIComponent("Masukan Anda untuk KawanCV")}&body=${encodeURIComponent(`\n\n> ${g.message.replace(/\n/g, "\n> ")}`)}`}>
                <i className="bi bi-reply"></i> Balas lewat email
              </a>
            )}
            <Button size="sm" variant="light" disabled={busy === g.id} onClick={() => resolve(g)}>
              <i className="bi bi-check2"></i> Tandai selesai{g.ids.length > 1 ? ` (${g.ids.length})` : ""}
            </Button>
          </div>
        </div>
      ))}
      {rows.length === 300 && <p className="small text-muted">Menampilkan 300 terbaru. Tandai yang sudah ditangani agar yang lama muncul.</p>}
    </section>
  );
}

// v35: which AI the assistant uses. Keys live in Vercel env, never here.
export function AiTab({ value, save }) {
  const [provider, setProvider] = useState(value?.provider || "claude");
  const [model, setModel] = useState(value?.model || "");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null);
  const p = AI_PROVIDERS[provider];
  const savedProvider = AI_PROVIDERS[value?.provider] ? value.provider : "claude";
  const clean = model.trim().toLowerCase();
  const dirty = provider !== savedProvider || clean !== (value?.model || "");
  const run = async (key, fn) => {
    setBusy(key);
    setMsg(null);
    try {
      setMsg(["success", await fn()]);
    } catch (err) {
      setMsg(["danger", err.message]);
    }
    setBusy("");
  };
  const submit = (e) => {
    e.preventDefault();
    run("save", async () => (await save(provider, clean), "Pengaturan AI disimpan. Berlaku untuk permintaan berikutnya."));
  };
  // Tries the choice on screen, saved or not: one tiny request, no quota.
  const test = () =>
    run("test", async () => {
      const r = await aiAssist("test", { provider, model: clean });
      return `Berhasil: ${AI_PROVIDERS[r.provider].label} (${r.model}) menjawab dalam ${(r.ms / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} detik.${dirty ? " Klik Simpan untuk memakainya." : ""}`;
    });
  return (
    <section className="operator-body">
      <p className="small mb-3">
        Sedang dipakai: <strong>{AI_PROVIDERS[savedProvider].label}</strong> · <code>{value?.model || AI_PROVIDERS[savedProvider].model}</code>
      </p>
      <Form onSubmit={submit} className="op-ai-quota" style={{ maxWidth: 560 }}>
        <fieldset className="mb-3">
          <legend className="form-label fw-semibold fs-6"><i className="bi bi-stars me-1" aria-hidden="true" />Penyedia AI</legend>
          {Object.entries(AI_PROVIDERS).map(([id, x]) => (
            <Form.Check key={id} type="radio" id={`ai-${id}`} name="ai-provider" label={x.label} checked={provider === id} onChange={() => { setProvider(id); setModel(""); setMsg(null); }} />
          ))}
        </fieldset>
        <Form.Group className="mb-3" controlId="ai-model">
          <Form.Label className="fw-semibold">Model</Form.Label>
          <Form.Control value={model} onChange={(e) => setModel(e.target.value)} placeholder={p.model} pattern={MODEL_RE.source} maxLength={80} list="ai-models" autoComplete="off" spellCheck={false} />
          <datalist id="ai-models">{p.models.map((m) => <option key={m} value={m} />)}</datalist>
          <Form.Text>Kosongkan untuk model bawaan ({p.model}). Hanya huruf kecil, angka, titik, dan tanda hubung, tanpa awalan &ldquo;models/&rdquo;.</Form.Text>
        </Form.Group>
        <p className="small text-muted mb-3">
          Isi API key {p.label.split(" ")[0]} di environment variable Vercel (nama variabelnya ada di docs/SAAS-SETUP.md bagian 2d), lalu redeploy.
          Klik <strong>Uji koneksi</strong> untuk memastikan key dan model bekerja sebelum menyimpan; uji ini tidak memakai kuota pengguna.
        </p>
        <div className="d-flex flex-wrap gap-2">
          <Button type="submit" disabled={!!busy || !dirty}>{busy === "save" ? <Spinner size="sm" /> : "Simpan"}</Button>
          <Button type="button" variant="outline-secondary" disabled={!!busy} onClick={test}>
            {busy === "test" ? <><Spinner size="sm" className="me-1" />Menguji…</> : <><i className="bi bi-plug me-1" aria-hidden="true" />Uji koneksi</>}
          </Button>
          {dirty && !busy && <span className="small text-muted align-self-center">Belum disimpan</span>}
        </div>
        {msg && <p className={`small mt-2 mb-0 text-${msg[0]}`} role={msg[0] === "danger" ? "alert" : "status"} style={{ overflowWrap: "anywhere" }}>{msg[1]}</p>}
      </Form>
    </section>
  );
}

// v33: held = paid through Midtrans after the site's package changed; the operator refunds or extends by hand.
const needsReview = (p) => (p.method === "manual" && p.status === "pending" && !!p.proof_at) || !!p.held;

export function PaymentsTab({ rows, plans = catalogFrom(), rpc, onChanged, getProofUrl = proofUrl }) {
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const review = async (p, ok) => {
    const note = ok ? "" : await ask(`Tolak pembayaran ${p.order_id}? Tulis alasannya (dilihat pengguna):`, { input: "Bukti tidak sesuai atau dana belum masuk.", ok: "Tolak" });
    if (!ok && note === null) return;
    if (ok && !(await ask(`Setujui ${p.order_id} sebesar ${rupiah(p.amount)}? Paket langsung aktif.`, { ok: "Setujui" }))) return;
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
  // Proof opens in a dialog on this page: { p, url } once its 10-minute link is ready, url "" while loading.
  const [proof, setProof] = useState(null);
  const openProof = async (p) => {
    setProof({ p, url: "", err: "" });
    try {
      const url = await getProofUrl(p.proof_path);
      setProof((cur) => (cur?.p === p ? { p, url, err: "" } : cur));
    } catch (e) {
      setProof((cur) => (cur?.p === p ? { p, url: "", err: e.message } : cur));
    }
  };
  // Close the proof first: the confirm dialog must not open on top of another dialog.
  const decide = (p, ok) => {
    setProof(null);
    review(p, ok);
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
          {[["", `Semua (${rows.length})`], ["review", `Perlu diperiksa (${rows.filter(needsReview).length})`], ["paid", `Lunas (${paid.length})`], ["pending", "Menunggu"], ["closed", "Gagal/kedaluwarsa"]].map(([v, label]) => (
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
                  <span className={`domain-badge ${statusClass[p.status] || ""}`}>{needsReview(p) ? "Perlu diperiksa" : statusLabel[p.status] || p.status}</span>
                  <div className="small text-muted">{p.method === "manual" ? p.method_name : "Midtrans"}</div>
                  {p.note && <div className="small text-danger">{p.note}</div>}
                </td>
                <td className="text-end text-nowrap">
                  {p.proof_path && <Button size="sm" variant="light" onClick={() => openProof(p)}><i className="bi bi-image" aria-hidden="true"></i> Lihat bukti</Button>}{" "}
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
      {proof && <ProofDialog {...proof} plans={plans} onClose={() => setProof(null)} onDecide={decide} />}
      {rows.length === 500 && <p className="small text-muted">Menampilkan 500 pesanan terbaru.</p>}
    </section>
  );
}

// A payment proof with the order it belongs to, so the operator can check the amount and decide in one place.
function ProofDialog({ p, url, err, plans, onClose, onDecide }) {
  const pdf = /\.pdf$/i.test(p.proof_path);
  const canDecide = p.method === "manual" && p.status === "pending";
  return (
    <Modal show onHide={onClose} size="lg" centered scrollable>
      <Modal.Header closeButton closeLabel="Tutup">
        <Modal.Title as="h2" className="h5">Bukti pembayaran <code>{p.order_id}</code></Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <dl className="proof-facts">
          <div><dt>Jumlah</dt><dd><b>{rupiah(p.amount)}</b></dd></div>
          <div><dt>Metode</dt><dd>{p.method_name || "Manual"}</dd></div>
          <div><dt>Paket</dt><dd>{paymentLabel(p, plans)}</dd></div>
          <div><dt>Akun</dt><dd>{p.email || "akun dihapus"}</dd></div>
          <div><dt>Situs</dt><dd>{p.slug || "—"}</dd></div>
          <div><dt>Bukti dikirim</dt><dd>{p.proof_at ? fmtDate(p.proof_at) : "—"}</dd></div>
        </dl>
        <div className="proof-view">
          {err ? (
            <p className="text-danger small mb-0" role="alert">Bukti tidak dapat dimuat: {err}</p>
          ) : !url ? (
            <Spinner animation="border" role="status"><span className="visually-hidden">Memuat bukti…</span></Spinner>
          ) : pdf ? (
            <iframe src={url} title={`Bukti pembayaran ${p.order_id} (PDF)`}></iframe>
          ) : (
            <img src={url} alt={`Bukti pembayaran ${p.order_id}`} />
          )}
        </div>
        {url && <a className="small" href={url} target="_blank" rel="noopener noreferrer">Buka di tab baru <i className="bi bi-box-arrow-up-right" aria-hidden="true"></i></a>}
      </Modal.Body>
      <Modal.Footer>
        {canDecide ? (
          <>
            <Button variant="outline-danger" onClick={() => onDecide(p, false)}>Tolak</Button>
            <Button variant="success" onClick={() => onDecide(p, true)}>Setujui</Button>
          </>
        ) : (
          <Button variant="light" onClick={onClose}>Tutup</Button>
        )}
      </Modal.Footer>
    </Modal>
  );
}

const KIND_LABEL = { trial: "Trial", pro: "Perorangan", agency: "Agensi", institution: "Institusi" };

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
      <TemplatePick id={`plan-${pid}-tpl`} label="Templat situs" all={templates} value={f.templates} onChange={(v) => set("templates", v)} />
      <TemplatePick id={`plan-${pid}-cvtpl`} label="Templat CV" all={cvTemplates} value={f.cv_templates} onChange={(v) => set("cv_templates", v)} />
      <div className="col-12">
        <div className="op-ai-quota">
          <Form.Label htmlFor={`plan-${pid}-ai_quota`} className="fw-semibold mb-1"><i className="bi bi-stars"></i> Kuota Asisten AI</Form.Label>
          <div className="d-flex gap-2 align-items-center flex-wrap">
            <Form.Control id={`plan-${pid}-ai_quota`} type="number" min={0} max={1000} required value={f.ai_quota ?? ""} style={{ maxWidth: 120 }}
              onChange={(e) => set("ai_quota", e.target.value === "" ? 0 : Number(e.target.value))} />
            <span>kali</span>
            <Form.Select aria-label="Kuota AI per" value={f.ai_per} onChange={(e) => set("ai_per", e.target.value)} style={{ maxWidth: 140 }}>
              <option value="day">per hari</option>
              <option value="month">per bulan</option>
            </Form.Select>
          </div>
          <Form.Text muted>Per situs. "Per bulan" dihitung per bulan kalender dan direset tanggal 1. Permintaan yang gagal dijawab AI tidak dihitung. Isi 0 untuk mematikan AI di paket ini.</Form.Text>
        </div>
        <div className="op-feature-grid">
          {FEATURE_FIELDS.filter(([k]) => k !== "ai_quota" && (k !== "csv_import" || kind === "agency" || kind === "institution")).map(([k, label, type]) => (
            type === "bool" ? (
              <Form.Check key={k} type="switch" id={`plan-${pid}-${k}`} label={label} checked={!!f[k]} onChange={(e) => set(k, e.target.checked)} />
            ) : (
              <Form.Group key={k} controlId={`plan-${pid}-${k}`}>
                <Form.Label className="small">{label}</Form.Label>
                <div className="d-flex gap-2">
                  <Form.Control size="sm" type="number" min={type === "limit" ? 1 : 0} max={102400} value={f[k] ?? ""} placeholder={type === "limit" ? "kosong = tanpa batas" : ""}
                    required={type !== "limit"} onChange={(e) => set(k, e.target.value === "" ? (type === "limit" ? null : 0) : Number(e.target.value))} />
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

// v32: a run is kept as days or months (a year = 12 months); "forever" = neither. The trial runs in days only.
const UNITS = { day: "hari", month: "bulan", year: "tahun", forever: "selamanya" };
const MAX_RUN = { day: 3650, month: 120, year: 10 };
const runOf = (row) =>
  row?.kind === "trial" ? { unit: "day", n: row.days || TRIAL_DAYS }
  : row?.days ? { unit: "day", n: row.days }
  : row?.months ? (row.months % 12 === 0 ? { unit: "year", n: row.months / 12 } : { unit: "month", n: row.months })
  : row ? { unit: "forever", n: "" } : { unit: "year", n: 1 };
// "25.000" while typing; the state keeps digits only.
const digits = (v) => String(v).replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 10);
const groupRp = (v) => (v === "" ? "" : Number(v).toLocaleString("id-ID"));

// Add (row null) or edit one package. The kind of an existing package is fixed.
function PlanForm({ row, taken, rpc, onDone, onCancel }) {
  const isNew = !row;
  const run = runOf(row);
  const [f, setF] = useState({
    kind: row?.kind || "pro", name: row?.name || "", subtitle: row?.subtitle || "", description: row?.description || "",
    price: row?.price ?? "", unit: run.unit, n: run.n, sites: row?.max_sites ?? 10, sort: row?.sort ?? 0,
    featured: !!row?.featured, features: row?.features || DEFAULT_PLANS.pro.features,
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
      const n = f.unit === "forever" ? 0 : Number(f.n) || 0;
      await rpc("admin_save_plan", {
        p_id: id, p_kind: f.kind, p_name: f.name, p_description: f.description,
        p_price: trial ? 0 : Number(f.price),
        p_sites: f.kind === "pro" || trial ? null : Number(f.sites), p_active: row ? row.active : true, p_sort: Number(f.sort) || 0,
        p_features: f.features,
        p_months: trial ? null : f.unit === "year" ? n * 12 : f.unit === "month" ? n : 0, // 0 = for good / in days
        p_days: f.unit === "day" ? n : 0,
        p_subtitle: f.subtitle, p_featured: trial ? false : f.featured,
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
        <Form.Group className="col-12" controlId={`plan-${pid}-subtitle`}>
          <Form.Label>Subjudul</Form.Label>
          <Form.Control maxLength={60} value={f.subtitle} onChange={set("subtitle")} placeholder="Misalnya: Untuk mulai tampil daring" />
          <Form.Text muted>Satu baris pendek di bawah nama pada kartu harga. Boleh kosong.</Form.Text>
        </Form.Group>
        {!trial && (
          <Form.Group className="col-md-6" controlId={`plan-${pid}-price`}>
            <Form.Label>Harga (Rp)</Form.Label>
            <InputGroup>
              <InputGroup.Text>Rp</InputGroup.Text>
              <Form.Control required inputMode="numeric" autoComplete="off" value={groupRp(f.price)}
                onChange={(e) => setF({ ...f, price: digits(e.target.value) })} isInvalid={f.price !== "" && Number(f.price) < 1000} />
              <Form.Control.Feedback type="invalid">Minimal Rp1.000.</Form.Control.Feedback>
            </InputGroup>
            <Form.Text muted>Sekali bayar, tanpa tagihan otomatis.</Form.Text>
          </Form.Group>
        )}
        <Form.Group className="col-md-6">
          <Form.Label htmlFor={`plan-${pid}-run`}>{trial ? "Lama trial" : "Masa aktif"}</Form.Label>
          <InputGroup>
            {f.unit !== "forever" && (
              <Form.Control id={`plan-${pid}-run`} required type="number" min={1} max={MAX_RUN[f.unit]} value={f.n} onChange={set("n")} />
            )}
            <Form.Select aria-label="Satuan masa aktif" value={f.unit} disabled={trial}
              onChange={(e) => setF({ ...f, unit: e.target.value, n: f.n || 1 })}>
              {Object.entries(UNITS).filter(([k]) => !trial || k === "day").map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Form.Select>
          </InputGroup>
          <Form.Text muted>
            {trial ? "Sekali per akun baru. Trial yang sedang berjalan tetap dengan lamanya." : `Tampil: ${f.price ? `${rupiah(Number(f.price))} / ` : ""}${durationLabel(f.unit === "year" ? f.n * 12 : f.unit === "month" ? Number(f.n) : 0, f.unit === "day" ? Number(f.n) : 0)}. Berlaku untuk pesanan berikutnya.`}
          </Form.Text>
        </Form.Group>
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
        {!trial && (
          <div className="col-12">
            <Form.Check type="switch" id={`plan-${pid}-featured`} checked={f.featured} onChange={(e) => setF({ ...f, featured: e.target.checked })}
              label="Sorot sebagai Rekomendasi (kartu ditonjolkan di halaman Harga dan menu Paket; paket lain otomatis tidak disorot)" />
          </div>
        )}
        <div className="col-12"><strong className="d-block mt-2">Fitur paket{trial ? ` (Trial: tampil publik ${f.n || TRIAL_DAYS} hari, lalu hanya pratinjau sampai membeli paket)` : ""}</strong></div>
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
    if (p.active && !(await ask(`Sembunyikan paket ${p.name}? Paket tidak bisa dibeli lagi. Pembeli lama tetap aktif sampai masa berlakunya habis.`))) return;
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
            {p.featured && <span className="domain-badge ok"><i className="bi bi-star-fill"></i> Rekomendasi</span>}
            <span className="domain-badge"><i className="bi bi-stars"></i> AI {featuresOf(p.features).ai_quota}×/{featuresOf(p.features).ai_per === "day" ? "hari" : "bulan"}</span>
            <span className="domain-badge">{KIND_LABEL[p.kind]}{p.max_sites ? ` · ${p.max_sites} situs` : ""}</span>
            {!p.active && <span className="domain-badge wait">Disembunyikan</span>}
            <span className="ms-auto text-muted small">{p.kind === "trial" ? `Gratis ${p.days || TRIAL_DAYS} hari, sekali per akun` : `${rupiah(p.price)} · ${durationLabel(p.months, p.days)}`}</span>
          </div>
          {editing === p.id ? (
            <div className="mt-3"><PlanForm row={p} taken={[]} rpc={rpc} onDone={done} onCancel={() => setEditing(null)} /></div>
          ) : (
            <>
              {p.subtitle && <p className="fw-semibold small mb-0 mt-1">{p.subtitle}</p>}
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
    </section>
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
        <Form.Control type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} disabled={busy} />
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
export function MethodsTab({ rows, save, remove, midtrans = true, setMidtrans }) {
  const [editing, setEditing] = useState(null); // id, "new" or null
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState("");
  const done = async (row) => {
    await save(row);
    setEditing(null);
    setMsg({ ok: true, text: row.id ? "Tersimpan." : `Metode ${row.name} ditambahkan.` });
  };
  // v20: switch a method on/off without opening its form. Off = hidden from users, new orders refused.
  const toggle = async (key, label, on, fn) => {
    setBusy(key);
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: `${label} ${on ? "diaktifkan" : "dinonaktifkan"}.` });
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    }
    setBusy("");
  };
  const anyOn = midtrans || rows.some((m) => m.active);
  const del = async (m) => {
    if (!(await ask(`Hapus metode ${m.name}? Pesanan yang sudah dibuat tetap menyimpan nama metodenya.`))) return;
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
      {!anyOn && <div className="alert alert-warning small" role="alert"><i className="bi bi-exclamation-triangle"></i> Semua metode nonaktif: pengguna tidak bisa membeli paket.</div>}
      <div className={`operator-report op-plan ${midtrans ? "" : "is-hidden"}`}>
        <div className="d-flex flex-wrap gap-3 align-items-center">
          <span className="pay-logo pay-logo-icon"><i className="bi bi-lightning-charge"></i></span>
          <div className="flex-grow-1">
            <strong>Midtrans (bayar otomatis)</strong>
            <div className="small text-muted">QRIS, Virtual Account, e-wallet. Paket aktif otomatis. Pesanan yang sudah dibuat tetap diproses walau dinonaktifkan.</div>
          </div>
          <Form.Check type="switch" id="pm-midtrans" label="Aktif" checked={midtrans} disabled={busy === "midtrans"}
            onChange={(e) => toggle("midtrans", "Midtrans", e.target.checked, () => setMidtrans(e.target.checked))} />
        </div>
      </div>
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
            <Form.Check type="switch" id={`pm-${m.id}`} label="Aktif" checked={m.active} disabled={busy === m.id}
              onChange={(e) => toggle(m.id, m.name, e.target.checked, () => save({ ...m, active: e.target.checked }))} />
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
