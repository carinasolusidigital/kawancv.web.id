import React, { useState } from "react";
import { Button, Form, Spinner } from "react-bootstrap";
import { resetPlanCatalog } from "../../lib/content";
import { toCsv } from "../../lib/csv";
import { DEFAULT_PLANS, PERIOD_LABEL, planName, rupiah } from "../../lib/plans";
import { fmtDate } from "./ui";

// Operator panel tabs for the business side: users, orders/payments, income, and the plan catalog.
// Every RPC behind them refuses non-operators server-side (schema.sql, admin_*).

const statusLabel = { pending: "Menunggu", paid: "Lunas", expired: "Kedaluwarsa", failed: "Gagal" };
const statusClass = { paid: "ok", pending: "wait" };
const month = (d) => new Date(d).toLocaleDateString("id-ID", { month: "long", year: "numeric" });

export function RevenueTable({ rows }) {
  if (!rows?.length) return <p className="text-muted mt-4">Belum ada pembayaran dalam 12 bulan terakhir.</p>;
  const total = rows.reduce((a, r) => a + Number(r.revenue), 0);
  return (
    <div className="operator-report mt-4">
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
        <table className="table table-sm align-middle">
          <thead><tr><th>Email</th><th>Daftar</th><th>Terakhir masuk</th><th>Situs</th><th>Situs Pro</th><th>Total bayar</th><th>Agensi/Institusi</th></tr></thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.user_id}>
                <td>{u.email}</td>
                <td className="small">{fmtDate(u.signed_up_at)}</td>
                <td className="small">{u.last_sign_in_at ? fmtDate(u.last_sign_in_at) : "—"}</td>
                <td>{u.sites}</td>
                <td>{u.paid_sites}</td>
                <td>{Number(u.paid_total) > 0 ? rupiah(u.paid_total) : "—"}</td>
                <td className="small">{u.agency_until ? `s.d. ${fmtDate(u.agency_until)}` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 500 && <p className="small text-muted">Menampilkan 500 terbaru. Persempit dengan pencarian.</p>}
    </section>
  );
}

export function PaymentsTab({ rows }) {
  const [filter, setFilter] = useState("");
  const shown = rows.filter((p) => !filter || (filter === "closed" ? ["expired", "failed"].includes(p.status) : p.status === filter));
  const paid = rows.filter((p) => p.status === "paid");
  const download = () => {
    const csv = toCsv([
      ["Tanggal pesan", "Tanggal bayar", "No. pesanan", "Email", "Situs", "Paket", "Jumlah", "Status"],
      ...shown.map((p) => [p.created_at, p.paid_at || "", p.order_id, p.email || "", p.slug || "", `${planName(p.period)} ${PERIOD_LABEL[p.period] || ""}`, p.amount, statusLabel[p.status] || p.status]),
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
          {[["", `Semua (${rows.length})`], ["paid", `Lunas (${paid.length})`], ["pending", "Menunggu"], ["closed", "Gagal/kedaluwarsa"]].map(([v, label]) => (
            <button key={v} type="button" className={filter === v ? "active" : ""} aria-pressed={filter === v} onClick={() => setFilter(v)}>{label}</button>
          ))}
        </div>
        <span className="text-muted small">Total lunas di daftar ini: <b>{rupiah(paid.reduce((a, p) => a + p.amount, 0))}</b></span>
        <Button size="sm" variant="light" className="ms-auto" onClick={download} disabled={!shown.length}><i className="bi bi-download"></i> Unduh CSV</Button>
      </div>
      <div className="table-responsive">
        <table className="table table-sm align-middle">
          <thead><tr><th>Tanggal</th><th>No. pesanan</th><th>Akun</th><th>Situs</th><th>Paket</th><th>Jumlah</th><th>Status</th></tr></thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.order_id}>
                <td className="small">{fmtDate(p.paid_at || p.created_at)}</td>
                <td><code>{p.order_id}</code></td>
                <td>{p.email || <span className="text-muted">akun dihapus</span>}</td>
                <td>{p.slug || "—"}</td>
                <td>{planName(p.period)} {PERIOD_LABEL[p.period]}</td>
                <td>{rupiah(p.amount)}</td>
                <td><span className={`domain-badge ${statusClass[p.status] || ""}`}>{statusLabel[p.status] || p.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length === 0 && <p className="text-muted">Tidak ada pesanan.</p>}
      {rows.length === 500 && <p className="small text-muted">Menampilkan 500 pesanan terbaru.</p>}
    </section>
  );
}

// One form per package: name, description, monthly and yearly price (Institution: yearly only).
function PlanForm({ row, rpc, onSaved }) {
  const [f, setF] = useState({ name: row.name, description: row.description, month: row.price_month ?? "", year: row.price_year });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const yearly = row.id === "institution";
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await rpc("admin_set_plan", { p_id: row.id, p_name: f.name, p_description: f.description, p_month: yearly ? null : Number(f.month), p_year: Number(f.year) });
      resetPlanCatalog();
      setMsg({ ok: true, text: "Tersimpan. Harga baru berlaku untuk pesanan berikutnya." });
      onSaved();
    } catch (err) {
      setMsg({ ok: false, text: err.message });
    }
    setBusy(false);
  };
  return (
    <Form onSubmit={save} className="operator-report">
      <div className="d-flex justify-content-between mb-2">
        <strong>{DEFAULT_PLANS[row.id].name}</strong>
        <span className="small text-muted">diubah {fmtDate(row.updated_at)}</span>
      </div>
      <div className="row g-2">
        <Form.Group className="col-md-4" controlId={`plan-${row.id}-name`}>
          <Form.Label>Nama paket</Form.Label>
          <Form.Control required maxLength={40} value={f.name} onChange={set("name")} />
        </Form.Group>
        {!yearly && (
          <Form.Group className="col-md-4" controlId={`plan-${row.id}-month`}>
            <Form.Label>Harga per bulan (Rp)</Form.Label>
            <Form.Control required type="number" min={1000} step={1000} value={f.month} onChange={set("month")} />
          </Form.Group>
        )}
        <Form.Group className="col-md-4" controlId={`plan-${row.id}-year`}>
          <Form.Label>Harga per tahun (Rp)</Form.Label>
          <Form.Control required type="number" min={1000} step={1000} value={f.year} onChange={set("year")} />
        </Form.Group>
        <Form.Group className="col-12" controlId={`plan-${row.id}-desc`}>
          <Form.Label>Deskripsi</Form.Label>
          <Form.Control as="textarea" rows={2} maxLength={300} value={f.description} onChange={set("description")} />
          <Form.Text muted>Tampil di halaman depan dan menu Paket. Maksimal 300 karakter.</Form.Text>
        </Form.Group>
      </div>
      <div className="d-flex gap-3 align-items-center mt-2">
        <Button type="submit" size="sm" className="btn-save" disabled={busy}>{busy ? <Spinner size="sm" /> : "Simpan"}</Button>
        {msg && <span className={`small ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</span>}
      </div>
    </Form>
  );
}

export function PricesTab({ rows, rpc, onSaved }) {
  return (
    <section className="operator-body">
      <p className="text-muted">
        Perubahan langsung tampil di halaman depan dan menu Paket, dan dipakai untuk pesanan baru. Pesanan yang sudah dibuat tetap dengan harga lamanya.
      </p>
      {rows.map((r) => <PlanForm key={`${r.id}-${r.updated_at}`} row={r} rpc={rpc} onSaved={onSaved} />)}
    </section>
  );
}
