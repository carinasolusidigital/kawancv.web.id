import React, { useState } from "react";
import { Button, Form, Modal, Spinner } from "react-bootstrap";
import { REPORT_REASONS, submitReport } from "../lib/content";
import { ROOT_DOMAIN } from "../lib/edition";

// SaaS footer on every user site: "Made with KawanCV" (Pro may hide it; the server drops
// hideBranding once Pro ends) and an abuse report form, which always stays.
export default function SiteBadge({ hideBranding = false, brand = null }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ reason: "", details: "", email: "" });
  const [state, setState] = useState(""); // "" | "sending" | "sent" | error text
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const send = async (e) => {
    e.preventDefault();
    setState("sending");
    try {
      await submitReport(form);
      setState("sent");
    } catch (ex) {
      setState(ex.message);
    }
  };

  return (
    <div className="site-badge">
      {!hideBranding && brand?.name && ( // white-label: the agency/institution that manages this site
        <>
          {/^https:\/\//.test(brand.url || "") ? (
            <a href={brand.url} target="_blank" rel="noopener">Dikelola oleh <b>{brand.name}</b></a>
          ) : (
            <span>Dikelola oleh <b>{brand.name}</b></span>
          )}
          <span aria-hidden="true">·</span>
        </>
      )}
      {!hideBranding && !brand?.name && (
        <>
          <a href={ROOT_DOMAIN ? `https://${ROOT_DOMAIN}` : "/"} target="_blank" rel="noopener">
            <img src="/logo-mark.png" alt="" width="16" height="16" /> Dibuat dengan <b>KawanCV</b>
          </a>
          <span aria-hidden="true">·</span>
        </>
      )}
      <button type="button" onClick={() => setOpen(true)}>Laporkan situs ini</button>

      <Modal show={open} onHide={() => setOpen(false)} centered>
        <Modal.Header closeButton closeLabel="Tutup">
          <Modal.Title as="h2" className="h5">Laporkan situs ini</Modal.Title>
        </Modal.Header>
        {state === "sent" ? (
          <Modal.Body>
            <p className="mb-0"><i className="bi bi-check-circle-fill text-success"></i> Terima kasih. Laporan Anda akan ditinjau oleh pengelola KawanCV.</p>
          </Modal.Body>
        ) : (
          <Form onSubmit={send}>
            <Modal.Body>
              <Form.Group className="mb-3" controlId="report-reason">
                <Form.Label>Alasan</Form.Label>
                <Form.Select required value={form.reason} onChange={set("reason")}>
                  <option value="">Pilih alasan…</option>
                  {REPORT_REASONS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                </Form.Select>
              </Form.Group>
              <Form.Group className="mb-3" controlId="report-details">
                <Form.Label>Keterangan (opsional)</Form.Label>
                <Form.Control as="textarea" rows={3} maxLength={2000} value={form.details} onChange={set("details")} />
              </Form.Group>
              <Form.Group controlId="report-email">
                <Form.Label>Email Anda (opsional, bila perlu dihubungi)</Form.Label>
                <Form.Control type="email" maxLength={200} value={form.email} onChange={set("email")} />
              </Form.Group>
              {state && state !== "sending" && <p className="text-danger small mt-3 mb-0">{state}</p>}
            </Modal.Body>
            <Modal.Footer>
              <Button variant="light" onClick={() => setOpen(false)}>Batal</Button>
              <Button type="submit" variant="danger" disabled={state === "sending"}>
                {state === "sending" ? <Spinner size="sm" /> : "Kirim laporan"}
              </Button>
            </Modal.Footer>
          </Form>
        )}
      </Modal>
    </div>
  );
}
