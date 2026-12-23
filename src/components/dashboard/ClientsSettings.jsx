import React, { useEffect, useState } from "react";
import { Button, Form, Spinner } from "react-bootstrap";
import { bulkCreateSites, inviteUrl, saveBrand, sitesOverview } from "../../lib/content";
import { parseCsv, studentRows, toCsv } from "../../lib/csv";
import { ROOT_DOMAIN } from "../../lib/edition";
import { AGENCY_SITES, INSTITUTION_SITES, isForever } from "../../lib/plans";
import { siteUrl } from "../../lib/tenant";
import { Panel, fmtDate } from "./ui";

// SaaS, Agency/Institution owner: every site at a glance, bulk sites from a CSV (one invite link per
// student), and the white-label name shown on the sites' footer.
export default function ClientsSettings({ agency, notify, go, onOpen }) {
  const [sites, setSites] = useState(null);
  const [rows, setRows] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState("");
  const [brand, setBrand] = useState({ name: agency?.brand_name || "", url: agency?.brand_url || "" });

  const load = () => sitesOverview().then(setSites, () => setSites([]));
  useEffect(() => {
    if (agency) load();
  }, [agency]);

  if (!agency) {
    return (
      <Panel title="Klien & Siswa" desc="Kelola banyak situs dari satu akun.">
        <div className="trial-box">
          <div>
            <strong><i className="bi bi-buildings"></i> Khusus paket Agensi dan Institusi</strong>
            <small>Agensi: {AGENCY_SITES} situs. Institusi (kampus/SMK): {INSTITUTION_SITES} situs, dengan impor CSV siswa.</small>
          </div>
          <Button className="btn-save" onClick={() => go("plan")}>Lihat paket</Button>
        </div>
      </Panel>
    );
  }

  const run = async (key, fn) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      notify("danger", e.message);
    }
    setBusy("");
  };

  const readFile = (file) =>
    file &&
    run("read", async () => {
      setResult(null);
      setRows(studentRows(parseCsv(await file.text())));
    });

  const left = agency.max_sites - (sites?.length || 0);
  const create = () =>
    run("create", async () => {
      const out = await bulkCreateSites(
        rows.map((r) => ({ slug: r.slug, draft: { template: "student", profile: { name: r.name, role: r.role }, contact: { email: r.email } } })),
      );
      setResult(rows.map((r, i) => ({ ...r, ...out[i] })));
      setRows(null);
      notify("success", `${out.filter((x) => !x.error).length} situs dibuat. Unduh daftar tautan undangan untuk dibagikan.`);
      load();
    });

  const download = () => {
    const lines = [["nama", "email", "alamat situs", "tautan undangan (30 hari)", "keterangan"]].concat(
      result.map((r) => [r.name, r.email, r.error ? "" : siteUrl(r.slug, ROOT_DOMAIN), r.token ? inviteUrl(r.token) : "", r.error || "ok"]),
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([toCsv(lines)], { type: "text/csv;charset=utf-8" }));
    a.download = "undangan-siswa.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <Panel title={`Semua situs (${sites?.length ?? "…"}/${agency.max_sites})`} desc={isForever(agency.until) ? "Paket aktif selamanya." : `Paket aktif sampai ${fmtDate(agency.until)}.`}>
        {!sites && <p className="text-muted mb-0"><Spinner size="sm" /> Memuat…</p>}
        {sites && (
          <div className="table-responsive">
            <table className="table table-sm align-middle mb-0">
              <thead><tr><th>Alamat</th><th>Nama</th><th>Terbit</th><th>Editor</th><th>Undangan aktif</th><th></th></tr></thead>
              <tbody>
                {sites.map((x) => (
                  <tr key={x.site_id}>
                    <td><a href={siteUrl(x.slug, ROOT_DOMAIN)} target="_blank" rel="noopener noreferrer">{x.slug}</a></td>
                    <td>{x.name || "—"}</td>
                    <td>{x.published_at ? fmtDate(x.published_at) : <span className="text-muted">belum</span>}</td>
                    <td>{x.editors}</td>
                    <td>{x.open_invites}</td>
                    <td><Button size="sm" variant="light" onClick={() => onOpen(x.site_id)}>Buka</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Impor siswa dari CSV" desc='Baris pertama berisi judul kolom: "nama" (wajib), "email", "jurusan", dan "alamat" (opsional; kalau kosong dibuat dari nama). Bisa disimpan dari Excel atau Google Sheets sebagai CSV.'>
        <Form.Group controlId="csv-file">
          <Form.Label className="visually-hidden">File CSV</Form.Label>
          <Form.Control type="file" accept=".csv,text/csv" disabled={!!busy} onChange={(e) => readFile(e.target.files[0])} />
        </Form.Group>
        {rows && (
          <div className="mt-3">
            <p className="mb-2">
              {rows.length} siswa terbaca, sisa kuota {left} situs.
              {rows.length > left && <b className="text-danger"> Baris setelah ke-{left} akan ditolak.</b>}
            </p>
            <ul className="small text-muted">
              {rows.slice(0, 5).map((r) => <li key={r.slug + r.name}>{r.name} → {ROOT_DOMAIN}/{r.slug}</li>)}
              {rows.length > 5 && <li>dan {rows.length - 5} lainnya</li>}
            </ul>
            <Button className="btn-save me-2" disabled={!!busy || rows.length > 300} onClick={create}>
              {busy === "create" && <Spinner size="sm" className="me-1" />}Buat {Math.min(rows.length, 300)} situs
            </Button>
            <Button variant="light" onClick={() => setRows(null)}>Batal</Button>
          </div>
        )}
        {result && (
          <div className="mt-3">
            <p className="mb-2">
              {result.filter((r) => !r.error).length} berhasil, {result.filter((r) => r.error).length} gagal.
              Setiap siswa membuka tautannya sendiri, masuk atau mendaftar, lalu mengisi situsnya.
            </p>
            <Button className="btn-save" onClick={download}><i className="bi bi-download"></i> Unduh daftar tautan (CSV)</Button>
            {result.some((r) => r.error) && (
              <ul className="small text-danger mt-2 mb-0">
                {result.filter((r) => r.error).map((r) => <li key={r.slug + r.name}>{r.name} ({r.slug}): {r.error}</li>)}
              </ul>
            )}
          </div>
        )}
      </Panel>

      <Panel title="Merek sendiri (white-label)" desc='Ganti tulisan "Dibuat dengan KawanCV" di bagian bawah semua situs Anda dengan nama dan tautan agensi atau institusi Anda. Klien juga melihat nama ini di dashboard.'>
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            run("brand", async () => {
              await saveBrand(brand.name, brand.url);
              notify("success", "Merek disimpan. Tampil di situs setelah situs dibuka ulang.");
            });
          }}
        >
          <Form.Group controlId="brand-name" className="mb-2">
            <Form.Label>Nama</Form.Label>
            <Form.Control maxLength={60} placeholder="Career Center Universitas …" value={brand.name} onChange={(e) => setBrand({ ...brand, name: e.target.value })} />
          </Form.Group>
          <Form.Group controlId="brand-url" className="mb-2">
            <Form.Label>Tautan (opsional)</Form.Label>
            <Form.Control type="url" placeholder="https://karier.kampus.ac.id" value={brand.url} onChange={(e) => setBrand({ ...brand, url: e.target.value })} />
          </Form.Group>
          <Button type="submit" className="btn-save" disabled={!!busy}>Simpan merek</Button>
        </Form>
      </Panel>
    </>
  );
}
