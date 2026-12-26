import React, { useCallback, useEffect, useState } from "react";
import { Button, Form, Spinner } from "react-bootstrap";
import { supabase } from "../../lib/supabase";
import { REPORT_REASONS } from "../../lib/content";
import { ROOT_DOMAIN } from "../../lib/edition";
import { siteUrl } from "../../lib/tenant";
import { fmtDate } from "./ui";
import { AiTab, BusinessMetrics, Empty, FeedbackTab, FlagsTab, MethodsTab, PaymentsTab, PricesTab, RevenueTable, UsersTab } from "./OperatorConsole";
import { catalogFrom, isForever, rupiah } from "../../lib/plans";
import { ask } from "./dialog";

// SaaS super-admin at /admin (owners use /users). Every call is an RPC that refuses non-operators server-side.
const reasonLabel = Object.fromEntries(REPORT_REASONS);
const GROUPS = [["biz", "Bisnis"], ["mod", "Moderasi"]];
const SECTIONS = [
  { id: "metrics", group: "biz", label: "Ringkasan", icon: "bi-speedometer2", color: "#2563eb", desc: "Angka utama dan penghasilan 12 bulan terakhir." },
  { id: "users", group: "biz", label: "Pengguna", icon: "bi-people", color: "#0ea5e9", desc: "Semua akun, kapan terakhir masuk, dan total pembayarannya." },
  { id: "payments", group: "biz", label: "Pembayaran", icon: "bi-receipt", color: "#10b981", desc: "Pesanan dan statusnya. Bisa difilter dan diunduh sebagai CSV." },
  { id: "methods", group: "biz", label: "Metode bayar", icon: "bi-wallet2", color: "#0d9488", desc: "QRIS dan rekening bank untuk pembayaran manual, di samping Midtrans." },
  { id: "prices", group: "biz", label: "Harga paket", icon: "bi-tags", color: "#f59e0b", desc: "Nama, deskripsi, dan harga paket yang tampil di halaman depan." },
  { id: "ai", group: "biz", label: "Asisten AI", icon: "bi-stars", color: "#d946ef", desc: "Pilih penyedia AI (Claude atau Gemini) dan modelnya." },
  { id: "features", group: "biz", label: "Fitur", icon: "bi-toggles", color: "#64748b", desc: "Rilis fitur bertahap: mati, penguji saja, lalu semua pengguna." },
  { id: "sites", group: "mod", label: "Akun & situs", icon: "bi-globe2", color: "#8b5cf6", desc: "Cari situs, lihat paketnya, nonaktifkan bila melanggar." },
  { id: "reports", group: "mod", label: "Laporan", icon: "bi-flag", color: "#ef4444", desc: "Laporan pengunjung tentang situs yang bermasalah." },
  { id: "feedback", group: "mod", label: "Masukan", icon: "bi-chat-square-heart", color: "#14b8a6", desc: "Masukan pengguna dan error yang terjadi di browser mereka." },
  { id: "gallery", group: "mod", label: "Galeri", icon: "bi-images", color: "#ec4899", desc: "Situs yang minta tampil di galeri contoh halaman depan." },
];

export default function Operator() {
  const [tab, setTab] = useState(() => (SECTIONS.some((s) => `#${s.id}` === window.location.hash) ? window.location.hash.slice(1) : "metrics"));
  const [q, setQ] = useState("");
  const [rows, setRows] = useState(null);
  const [reports, setReports] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [gallery, setGallery] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [users, setUsers] = useState(null);
  const [payments, setPayments] = useState(null);
  const [revenue, setRevenue] = useState(null);
  const [plans, setPlans] = useState(null);
  const [methods, setMethods] = useState(null);
  const [midtrans, setMidtrans] = useState(true);
  const [flags, setFlags] = useState(null);
  const [ai, setAi] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");

  const rpc = async (name, args) => {
    const { data, error } = await supabase.rpc(name, args);
    if (error) throw new Error(error.code === "42501" ? "Akun ini bukan operator." : error.message);
    return data;
  };
  const loadMethods = () => supabase.from("payment_methods").select("*").order("sort").order("name").then(({ data, error }) => { if (error) throw error; return data; });
  const saveMethod = async ({ id, updated_at, ...row }) => {
    const { error } = id
      ? await supabase.from("payment_methods").update({ ...row, updated_at: new Date().toISOString() }).eq("id", id)
      : await supabase.from("payment_methods").insert(row);
    if (error) throw new Error(error.code === "23514" ? "Lengkapi data metode (bank, nomor rekening, pemilik, atau gambar QRIS)." : error.message);
    setMethods(await loadMethods());
  };
  const switchMidtrans = async (on) => {
    await rpc("admin_set_payment_settings", { p_midtrans: on });
    setMidtrans(on);
  };
  const saveAi = async (provider, model) => {
    const { error } = await supabase.rpc("admin_set_ai_settings", { p_provider: provider, p_model: model });
    if (error) throw new Error(error.code === "42501" ? "Akun ini bukan operator." : error.code === "23514" ? "Nama model tidak valid." : error.message);
    setAi({ provider, model });
  };
  const loadFlags = () => supabase.from("feature_flags").select("*").order("key").then(({ data }) => data || []);
  const reloadUsers = () => rpc("admin_users", { p_search: "" }).then(setUsers);
  const removeMethod = async (id) => {
    const { error } = await supabase.from("payment_methods").delete().eq("id", id);
    if (error) throw error;
    setMethods(await loadMethods());
  };
  const load = useCallback(async (search = "") => {
    setErr("");
    try {
      const [s, r, g, m, u, p, rv, c, pm, ps, ff, as, fb] = await Promise.all([
        rpc("admin_sites", { p_search: search }), rpc("admin_reports"), rpc("admin_showcase"), rpc("admin_metrics"),
        rpc("admin_users", { p_search: "" }), rpc("admin_payments", { p_status: "" }), rpc("admin_revenue"),
        supabase.from("plan_catalog").select("*").then(({ data, error }) => { if (error) throw error; return data; }),
        loadMethods(),
        supabase.from("payment_settings").select("midtrans_enabled").maybeSingle().then(({ data }) => data),
        loadFlags(),
        supabase.from("ai_settings").select("provider,model").maybeSingle().then(({ data }) => data || {}),
        rpc("admin_feedback"),
      ]);
      setFeedback(fb);
      setAi(as);
      setFlags(ff);
      setMethods(pm);
      setMidtrans(ps?.midtrans_enabled !== false);
      setMetrics(m[0]);
      setUsers(u);
      setPayments(p);
      setRevenue(rv);
      setPlans(c);
      setRows(s);
      setReports(r);
      setGallery(g);
    } catch (e) {
      setErr(e.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const act = async (key, fn) => {
    setBusy(key);
    try {
      await fn();
      await load(q);
    } catch (e) {
      setErr(e.message);
    }
    setBusy("");
  };
  const setStatus = async (siteId, slug, status) => {
    if (status === "suspended" && !(await ask(`Nonaktifkan situs ${slug}? Situs langsung hilang dari publik.`))) return;
    act(siteId, () => rpc("admin_set_site_status", { p_site: siteId, p_status: status }));
  };

  const pending = payments?.filter((p) => p.method === "manual" && p.status === "pending" && p.proof_at).length || 0; // proofs to check
  const waiting = gallery?.filter((g) => !g.approved).length || 0;
  const badge = { payments: pending, reports: reports?.length || 0, gallery: waiting, feedback: feedback?.length || 0 };
  const section = SECTIONS.find((s) => s.id === tab);
  const go = (id) => {
    setTab(id);
    window.history.replaceState(null, "", `#${id}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const refresh = async () => {
    setBusy("refresh");
    await load(q);
    setBusy("");
  };

  return (
    <div className="dash op">
      <aside className="dash-side">
        <div className="dash-brand">
          <img className="brand-mark" src="/logo-mark.png" alt="" />
          <div>
            <strong>Kawan<b>CV</b></strong>
            <small>Panel admin</small>
          </div>
        </div>
        <nav className="dash-nav" aria-label="Menu admin">
          {GROUPS.map(([gid, glabel]) => (
            <div key={gid} className="nav-group" role="group" aria-labelledby={`op-${gid}`}>
              <span className="nav-group-label" id={`op-${gid}`}>{glabel}</span>
              {SECTIONS.filter((s) => s.group === gid).map((s) => (
                <button key={s.id} type="button" className={tab === s.id ? "active" : ""} aria-current={tab === s.id ? "page" : undefined}
                  style={{ "--c": s.color }} onClick={() => go(s.id)}>
                  <span className="nav-icon" aria-hidden="true"><i className={`bi ${s.icon}`}></i></span>
                  <span className="nav-label">{s.label}</span>
                  {badge[s.id] > 0 && <span className="nav-badge">{badge[s.id]}</span>}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="dash-user">
          <div className="d-flex gap-2">
            <a href="/users" className="side-btn"><i className="bi bi-person-badge"></i> Dasbor pengguna</a>
            <button type="button" className="side-btn" onClick={() => supabase.auth.signOut()}>
              <i className="bi bi-box-arrow-right"></i> Keluar
            </button>
          </div>
        </div>
      </aside>

      <main className="dash-main">
        <header className="page-head" style={{ "--c": section.color }}>
          <span className="page-icon"><i className={`bi ${section.icon}`}></i></span>
          <div className="flex-grow-1">
            <h1>{section.label}</h1>
            <p>{section.desc}</p>
          </div>
          <Button variant="light" className="op-refresh" onClick={refresh} disabled={!!busy} aria-label="Muat ulang data">
            <i className={`bi bi-arrow-clockwise ${busy === "refresh" ? "spin" : ""}`}></i> <span>Muat ulang</span>
          </Button>
        </header>

        {err && (
          <div className="login-error mb-3 d-flex align-items-center gap-2">
            <i className="bi bi-exclamation-circle"></i>
            <span className="flex-grow-1">{err} <a href="/users">Buka dasbor pengguna</a></span>
            <button type="button" className="btn-close btn-sm" aria-label="Tutup" onClick={() => setErr("")}></button>
          </div>
        )}
        {!err && !rows && (
          <div className="stat-grid" aria-busy="true" aria-label="Memuat">
            {[0, 1, 2, 3].map((i) => <div key={i} className="stat-tile op-skeleton"></div>)}
          </div>
        )}

        <div className="dash-content" key={tab}>
      {rows && tab === "sites" && (
        <section className="operator-body">
          <Form onSubmit={(e) => { e.preventDefault(); load(q); }} className="d-flex gap-2 mb-3">
            <Form.Control placeholder="Cari email, alamat, atau domain" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari" />
            <Button type="submit" variant="light"><i className="bi bi-search"></i></Button>
          </Form>
          <div className="table-responsive">
            <table className="table align-middle">
              <thead>
                <tr><th>Email</th><th>Situs</th><th>Paket</th><th>Status</th><th>Laporan</th><th>Daftar</th><th></th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.user_id}>
                    <td>{r.email}</td>
                    <td>
                      {r.slug ? (
                        <a href={siteUrl(r.slug, ROOT_DOMAIN)} target="_blank" rel="noopener noreferrer">{r.slug}</a>
                      ) : <span className="text-muted">belum ada</span>}
                      {r.custom_domain && <div className="small text-muted">{r.custom_domain}</div>}
                      {r.slug && !r.published_at && <div className="small text-muted">belum terbit</div>}
                    </td>
                    <td>
                      {r.plan || "—"}
                      {r.plan && r.plan !== "free" && <div className="small text-muted">{isForever(r.pro_until) ? "selamanya" : `s.d. ${fmtDate(r.pro_until)}`}</div>}
                    </td>
                    <td>{r.status && <span className={`domain-badge ${r.status === "active" ? "ok" : "wait"}`}>{r.status === "active" ? "Aktif" : "Nonaktif"}</span>}</td>
                    <td>{r.open_reports > 0 ? <span className="badge bg-danger">{r.open_reports}</span> : ""}</td>
                    <td className="small">{fmtDate(r.signed_up_at)}</td>
                    <td className="text-end">
                      {r.site_id && (
                        <Button
                          size="sm"
                          variant={r.status === "active" ? "outline-danger" : "outline-success"}
                          disabled={busy === r.site_id}
                          onClick={() => setStatus(r.site_id, r.slug, r.status === "active" ? "suspended" : "active")}
                        >
                          {busy === r.site_id ? <Spinner size="sm" /> : r.status === "active" ? "Nonaktifkan" : "Aktifkan"}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length === 200 && <p className="small text-muted">Menampilkan 200 terbaru. Persempit dengan pencarian.</p>}
        </section>
      )}

      {reports && tab === "reports" && (
        <section className="operator-body">
          {reports.length === 0 && <Empty icon="bi-check2-circle" text="Tidak ada laporan terbuka." />}
          {reports.map((r) => (
            <div key={r.id} className="operator-report">
              <div className="d-flex flex-wrap gap-2 align-items-center">
                <a href={siteUrl(r.slug, ROOT_DOMAIN)} target="_blank" rel="noopener noreferrer"><b>{r.slug}</b></a>
                <span className="domain-badge wait">{reasonLabel[r.reason] || r.reason}</span>
                {r.status !== "active" && <span className="text-muted small">situs sudah nonaktif</span>}
                <span className="small text-muted ms-auto">{fmtDate(r.created_at)}</span>
              </div>
              {r.details && <p className="mb-1 mt-2">{r.details}</p>}
              {r.email && <div className="small text-muted">Pelapor: {r.email}</div>}
              <div className="d-flex gap-2 mt-2">
                {r.status === "active" && (
                  <Button size="sm" variant="outline-danger" disabled={!!busy} onClick={() => setStatus(r.site_id, r.slug, "suspended")}>Nonaktifkan situs</Button>
                )}
                <Button size="sm" variant="light" disabled={busy === `r${r.id}`} onClick={() => act(`r${r.id}`, () => rpc("admin_resolve_report", { p_id: r.id }))}>
                  <i className="bi bi-check2"></i> Tandai selesai
                </Button>
              </div>
            </div>
          ))}
        </section>
      )}

      {metrics && tab === "metrics" && (
        <section className="operator-body">
          <div className="stat-grid">
            {[
              ["Akun", metrics.users, `+${metrics.signups_7d} dalam 7 hari`, "bi-people", "#0ea5e9", "users"],
              ["Situs", metrics.sites, `${metrics.published} sudah terbit`, "bi-globe2", "#8b5cf6", "sites"],
              ["Aktif 7 hari", metrics.active_7d, "situs yang diubah", "bi-activity", "#14b8a6", "sites"],
              ["Situs Pro", metrics.pro, `${metrics.agencies} akun Agensi/Institusi`, "bi-gem", "#ff6b4a", "users"],
              ["Pendapatan 30 hari", rupiah(metrics.revenue_30d), "pembayaran lunas", "bi-cash-stack", "#10b981", "payments"],
              ["Kunjungan 30 hari", metrics.visits_30d, `${metrics.cv_clicks_30d} klik unduh CV`, "bi-eye", "#f59e0b", null],
              ["Permintaan AI 30 hari", metrics.ai_requests_30d, "semua situs", "bi-stars", "#ec4899", null],
              ["Perlu ditindak", (reports?.length || 0) + pending + waiting, "laporan, bukti bayar, galeri", "bi-bell", "#ef4444", reports?.length ? "reports" : pending ? "payments" : "gallery"],
            ].map(([k, v, sub, icon, color, to]) => (
              <button key={k} type="button" className="stat-tile" style={{ "--c": color }} disabled={!to} onClick={() => go(to)}>
                <span className="stat-icon"><i className={`bi ${icon}`}></i></span>
                <strong>{v}</strong>
                <span>{k}</span>
                <small className="text-muted">{sub}</small>
              </button>
            ))}
          </div>
          <BusinessMetrics m={metrics} />
          <RevenueTable rows={revenue} />
        </section>
      )}

      {users && tab === "users" && (
        <UsersTab rows={users} rpc={rpc} plans={plans || []} onChanged={() => Promise.all([reloadUsers(), rpc("admin_metrics").then((m) => setMetrics(m[0]))])}
          onSearch={(s) => rpc("admin_users", { p_search: s }).then(setUsers, (e) => setErr(e.message))} />
      )}
      {payments && tab === "payments" && (
        <PaymentsTab rows={payments} plans={catalogFrom(plans)} rpc={rpc} onChanged={() => rpc("admin_payments", { p_status: "" }).then(setPayments)} />
      )}
      {methods && tab === "methods" && <MethodsTab rows={methods} save={saveMethod} remove={removeMethod} midtrans={midtrans} setMidtrans={switchMidtrans} />}
      {ai && tab === "ai" && <AiTab value={ai} save={saveAi} />}
      {feedback && tab === "feedback" && <FeedbackTab rows={feedback} rpc={rpc} onChanged={() => rpc("admin_feedback").then(setFeedback)} />}
      {flags && tab === "features" && <FlagsTab rows={flags} rpc={rpc} onChanged={() => loadFlags().then(setFlags)} />}
      {plans && tab === "prices" && (
        <PricesTab rows={plans} rpc={rpc} onSaved={() => supabase.from("plan_catalog").select("*").then(({ data }) => data && setPlans(data))} />
      )}

      {gallery && tab === "gallery" && (
        <section className="operator-body">
          {gallery.length === 0 && <Empty icon="bi-images" text="Belum ada situs yang ikut galeri." />}
          {gallery.map((g) => (
            <div key={g.site_id} className="operator-report d-flex flex-wrap gap-2 align-items-center">
              <a href={siteUrl(g.slug, ROOT_DOMAIN)} target="_blank" rel="noopener noreferrer"><b>{g.slug}</b></a>
              <span className="text-muted">{g.name}</span>
              <span className={`domain-badge ${g.approved ? "ok" : "wait"}`}>{g.approved ? "Tampil" : "Menunggu"}</span>
              <Button size="sm" className="ms-auto" variant={g.approved ? "light" : "outline-success"} disabled={!!busy}
                onClick={() => act(`g${g.site_id}`, () => rpc("admin_set_showcase", { p_site: g.site_id, p_ok: !g.approved }))}>
                {g.approved ? "Turunkan" : "Setujui"}
              </Button>
            </div>
          ))}
        </section>
      )}
        </div>
      </main>
    </div>
  );
}
