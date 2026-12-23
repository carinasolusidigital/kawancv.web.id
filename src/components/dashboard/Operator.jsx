import React, { useCallback, useEffect, useState } from "react";
import { Button, Form, Spinner } from "react-bootstrap";
import { supabase } from "../../lib/supabase";
import { REPORT_REASONS } from "../../lib/content";
import { ROOT_DOMAIN } from "../../lib/edition";
import { siteUrl } from "../../lib/tenant";
import { fmtDate } from "./ui";
import { PaymentsTab, PricesTab, RevenueTable, UsersTab } from "./OperatorConsole";
import { rupiah } from "../../lib/plans";

// SaaS super-admin at /admin (owners use /users). Every call is an RPC that refuses non-operators server-side.
const reasonLabel = Object.fromEntries(REPORT_REASONS);

export default function Operator() {
  const [tab, setTab] = useState("metrics");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState(null);
  const [reports, setReports] = useState(null);
  const [gallery, setGallery] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [users, setUsers] = useState(null);
  const [payments, setPayments] = useState(null);
  const [revenue, setRevenue] = useState(null);
  const [plans, setPlans] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");

  const rpc = async (name, args) => {
    const { data, error } = await supabase.rpc(name, args);
    if (error) throw new Error(error.code === "42501" ? "Akun ini bukan operator." : error.message);
    return data;
  };
  const load = useCallback(async (search = "") => {
    setErr("");
    try {
      const [s, r, g, m, u, p, rv, c] = await Promise.all([
        rpc("admin_sites", { p_search: search }), rpc("admin_reports"), rpc("admin_showcase"), rpc("admin_metrics"),
        rpc("admin_users", { p_search: "" }), rpc("admin_payments", { p_status: "" }), rpc("admin_revenue"),
        supabase.from("plan_catalog").select("*").order("price_year").then(({ data, error }) => { if (error) throw error; return data; }),
      ]);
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
  const setStatus = (siteId, slug, status) => {
    if (status === "suspended" && !window.confirm(`Nonaktifkan situs ${slug}? Situs langsung hilang dari publik.`)) return;
    act(siteId, () => rpc("admin_set_site_status", { p_site: siteId, p_status: status }));
  };

  return (
    <div className="operator">
      <header className="operator-bar">
        <strong><i className="bi bi-shield-lock"></i> Operator KawanCV</strong>
        <div className="segmented" role="group" aria-label="Tampilan">
          <button type="button" className={tab === "metrics" ? "active" : ""} aria-pressed={tab === "metrics"} onClick={() => setTab("metrics")}>
            Ringkasan
          </button>
          <button type="button" className={tab === "users" ? "active" : ""} aria-pressed={tab === "users"} onClick={() => setTab("users")}>
            Pengguna {users && <small className="text-muted">{users.length}</small>}
          </button>
          <button type="button" className={tab === "payments" ? "active" : ""} aria-pressed={tab === "payments"} onClick={() => setTab("payments")}>
            Pembayaran {payments?.some((p) => p.status === "pending") && <span className="badge bg-warning text-dark">{payments.filter((p) => p.status === "pending").length}</span>}
          </button>
          <button type="button" className={tab === "prices" ? "active" : ""} aria-pressed={tab === "prices"} onClick={() => setTab("prices")}>
            Harga
          </button>
          <button type="button" className={tab === "sites" ? "active" : ""} aria-pressed={tab === "sites"} onClick={() => setTab("sites")}>
            Akun & situs {rows && <small className="text-muted">{rows.length}</small>}
          </button>
          <button type="button" className={tab === "reports" ? "active" : ""} aria-pressed={tab === "reports"} onClick={() => setTab("reports")}>
            Laporan {reports?.length > 0 && <span className="badge bg-danger">{reports.length}</span>}
          </button>
          <button type="button" className={tab === "gallery" ? "active" : ""} aria-pressed={tab === "gallery"} onClick={() => setTab("gallery")}>
            Galeri {gallery?.some((g) => !g.approved) && <span className="badge bg-warning text-dark">{gallery.filter((g) => !g.approved).length}</span>}
          </button>
        </div>
        <a href="/users" className="ms-auto">Dashboard pengguna</a>
        <button type="button" className="btn btn-light btn-sm" onClick={() => supabase.auth.signOut()}>Keluar</button>
      </header>

      {err && <div className="login-error m-3"><i className="bi bi-exclamation-circle"></i> {err} <a href="/users">Buka dashboard pengguna</a></div>}
      {!err && !rows && <div className="page-loader"><span></span></div>}

      {rows && tab === "sites" && (
        <section className="operator-body">
          <Form onSubmit={(e) => { e.preventDefault(); load(q); }} className="d-flex gap-2 mb-3">
            <Form.Control placeholder="Cari email, alamat, atau domain" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari" />
            <Button type="submit" variant="light"><i className="bi bi-search"></i></Button>
          </Form>
          <div className="table-responsive">
            <table className="table table-sm align-middle">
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
                      {r.plan && r.plan !== "free" && <div className="small text-muted">{r.pro_until ? `s.d. ${fmtDate(r.pro_until)}` : "tanpa batas"}</div>}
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
          {reports.length === 0 && <p className="text-muted">Tidak ada laporan terbuka.</p>}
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
          <div className="row g-3">
            {[
              ["Akun", metrics.users, `+${metrics.signups_7d} dalam 7 hari`],
              ["Situs", metrics.sites, `${metrics.published} sudah terbit`],
              ["Aktif 7 hari", metrics.active_7d, "situs yang diubah"],
              ["Situs Pro", metrics.pro, `${metrics.agencies} akun Agensi/Institusi`],
              ["Pendapatan 30 hari", rupiah(metrics.revenue_30d), "pembayaran lunas"],
              ["Kunjungan 30 hari", metrics.visits_30d, `${metrics.cv_clicks_30d} klik unduh CV`],
              ["Permintaan AI 30 hari", metrics.ai_requests_30d, ""],
            ].map(([k, v, sub]) => (
              <div key={k} className="col-6 col-md-3">
                <div className="operator-report h-100"><small className="text-muted">{k}</small><div className="fs-4 fw-bold">{v}</div><small className="text-muted">{sub}</small></div>
              </div>
            ))}
          </div>
          <RevenueTable rows={revenue} />
        </section>
      )}

      {users && tab === "users" && (
        <UsersTab rows={users} onSearch={(s) => rpc("admin_users", { p_search: s }).then(setUsers, (e) => setErr(e.message))} />
      )}
      {payments && tab === "payments" && <PaymentsTab rows={payments} />}
      {plans && tab === "prices" && (
        <PricesTab rows={plans} rpc={rpc} onSaved={() => supabase.from("plan_catalog").select("*").order("price_year").then(({ data }) => data && setPlans(data))} />
      )}

      {gallery && tab === "gallery" && (
        <section className="operator-body">
          {gallery.length === 0 && <p className="text-muted">Belum ada situs yang ikut galeri.</p>}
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
  );
}
