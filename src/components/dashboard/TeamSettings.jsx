import React, { useEffect, useState } from "react";
import { Button, Spinner } from "react-bootstrap";
import { createInvite, listEditors, removeEditor, transferSite } from "../../lib/content";
import { AGENCY_SITES } from "../../lib/plans";
import { CopyButton, Panel, fmtDate } from "./ui";
import { ask } from "./dialog";

// SaaS, owner only: invite clients to edit this site (Agency plan) and remove them again.
export default function TeamSettings({ agency, notify, go }) {
  const [link, setLink] = useState("");
  const [editors, setEditors] = useState(null);
  const [busy, setBusy] = useState("");

  const load = () => listEditors().then(setEditors, () => setEditors([]));
  useEffect(() => {
    load();
  }, []);

  const run = async (key, fn) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      notify("danger", e.message);
    }
    setBusy("");
  };

  return (
    <>
      <Panel title="Undang klien" desc="Klien yang menerima undangan bisa mengubah dan menerbitkan situs ini saja. Pembayaran, domain, dan hapus situs tetap di tangan Anda.">
        {!agency ? (
          <div className="trial-box">
            <div>
              <strong><i className="bi bi-people"></i> Khusus paket Agensi</strong>
              <small>Kelola hingga {AGENCY_SITES} situs klien dari satu akun, semuanya Pro.</small>
            </div>
            <Button className="btn-save" onClick={() => go("plan")}>Lihat paket</Button>
          </div>
        ) : (
          <>
            <Button variant="outline-primary" disabled={!!busy} onClick={() => run("invite", async () => setLink(await createInvite()))}>
              {busy === "invite" && <Spinner size="sm" className="me-1" />}Buat tautan undangan
            </Button>
            {link && (
              <div className="domain-row mt-3">
                <code className="text-break">{link}</code>
                <CopyButton text={link} label="Salin tautan" />
              </div>
            )}
            {link && <p className="text-muted small mt-2 mb-0">Kirim lewat WhatsApp atau email. Berlaku 7 hari untuk satu orang.</p>}
          </>
        )}
      </Panel>

      <Panel title="Editor situs ini">
        {!editors && <p className="text-muted mb-0"><Spinner size="sm" /> Memuat…</p>}
        {editors?.length === 0 && <p className="text-muted mb-0">Belum ada editor.</p>}
        {editors?.map((e) => (
          <div key={e.user_id} className="domain-row">
            <span>{e.email}</span>
            <small className="text-muted">sejak {fmtDate(e.created_at)}</small>
            <Button size="sm" variant="light" className="ms-auto" disabled={!!busy}
              onClick={() =>
                ask(`Serahkan situs ini ke ${e.email}? Ia menjadi pemilik, dan situs hilang dari akun Anda. Pro tetap aktif sampai masa paket Anda saat ini berakhir.`).then((y) =>
                  y && run(e.user_id, async () => { await transferSite(e.user_id); window.location.reload(); }))}>
              Serahkan situs
            </Button>
            <Button size="sm" variant="outline-danger" disabled={!!busy}
              onClick={() => ask(`Cabut akses ${e.email}?`).then((y) => y && run(e.user_id, async () => { await removeEditor(e.user_id); await load(); }))}>
              Cabut akses
            </Button>
          </div>
        ))}
      </Panel>
    </>
  );
}
