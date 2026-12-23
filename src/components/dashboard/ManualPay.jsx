import React, { useState } from "react";
import { Button, Form, Modal, Spinner } from "react-bootstrap";
import { createManualOrder, submitPaymentProof } from "../../lib/content";
import { rupiah } from "../../lib/plans";
import { CopyButton } from "./ui";

// SaaS: pay a package by Midtrans or by one of the operator's QRIS/bank methods (schema v14).
// pay = { plan, dur, price, label } to choose a method, or { order } to continue a manual order.
export function MethodLogo({ m }) {
  if (m?.logo_url) return <img src={m.logo_url} alt="" className="pay-logo" />;
  return <span className="pay-logo pay-logo-icon"><i className={`bi ${m?.kind === "qris" ? "bi-qr-code" : "bi-bank"}`}></i></span>;
}

export default function PayModal({ pay, methods, onMidtrans, onClose, onDone }) {
  const [order, setOrder] = useState(pay.order || null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [file, setFile] = useState(null);
  const method = order && methods.find((m) => m.id === order.method_id);

  const pick = async (m) => {
    setBusy(m.id);
    setErr("");
    try {
      const o = await createManualOrder(pay.plan, pay.dur, m.id);
      setOrder({ ...o, method_id: m.id, method_name: m.name, fee: m.fee });
    } catch (e) {
      setErr(e.message);
    }
    setBusy("");
  };
  const send = async (e) => {
    e.preventDefault();
    setBusy("proof");
    setErr("");
    try {
      await submitPaymentProof(order.order_id, file);
      onDone("Bukti terkirim. Paket aktif setelah admin memeriksa pembayaran Anda.");
    } catch (er) {
      setErr(er.message);
      setBusy("");
    }
  };

  return (
    <Modal show onHide={onClose} centered className="pay-modal">
      <Modal.Header closeButton>
        <Modal.Title className="modal-title-modern">{order ? "Selesaikan pembayaran" : `Bayar ${pay.label}`}</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {!order && (
          <div className="pay-methods" role="list">
            <button type="button" className="pay-method" onClick={onMidtrans} disabled={!!busy}>
              <span className="pay-logo pay-logo-icon"><i className="bi bi-lightning-charge"></i></span>
              <span className="flex-grow-1">
                <strong>Bayar otomatis</strong>
                <small>QRIS, Virtual Account, e-wallet lewat Midtrans. Paket langsung aktif.</small>
              </span>
              <b>{rupiah(pay.price)}</b>
            </button>
            {methods.map((m) => (
              <button key={m.id} type="button" className="pay-method" onClick={() => pick(m)} disabled={!!busy}>
                <MethodLogo m={m} />
                <span className="flex-grow-1">
                  <strong>{m.name}</strong>
                  <small>{m.kind === "qris" ? "Pindai QRIS, lalu unggah bukti." : `Transfer ke ${m.bank_name}, lalu unggah bukti.`} Dikonfirmasi admin.</small>
                </span>
                {busy === m.id ? <Spinner size="sm" /> : <b>{rupiah(pay.price + m.fee)}</b>}
              </button>
            ))}
          </div>
        )}

        {order && (
          <form onSubmit={send}>
            <div className="pay-box">
              <div className="d-flex align-items-center gap-2 mb-3">
                <MethodLogo m={method} />
                <strong>{method?.name || order.method_name}</strong>
              </div>
              {method?.kind === "qris" && <img src={method.qris_url} alt={`QRIS ${method.name}`} className="pay-qris" />}
              {method?.kind === "bank" && (
                <dl className="pay-details">
                  <dt>Bank</dt><dd>{method.bank_name}</dd>
                  <dt>Nomor rekening</dt><dd><code>{method.account_number}</code> <CopyButton text={method.account_number.replace(/\D/g, "")} label="Salin" /></dd>
                  <dt>Atas nama</dt><dd>{method.account_name}</dd>
                </dl>
              )}
              {!method && <p className="small text-muted">{order.method_name}</p>}
              <dl className="pay-details">
                <dt>Jumlah transfer</dt>
                <dd><b className="fs-5">{rupiah(order.amount)}</b> <CopyButton text={String(order.amount)} label="Salin" /></dd>
              </dl>
              {order.fee > 0 && <p className="small text-muted mb-0">Termasuk biaya admin {rupiah(order.fee)}. Transfer tepat sejumlah ini agar mudah dicocokkan.</p>}
              <p className="small text-muted mb-0">No. pesanan <code>{order.order_id}</code></p>
            </div>
            <Form.Group controlId="pay-proof" className="mt-3">
              <Form.Label>Bukti pembayaran</Form.Label>
              <Form.Control type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required onChange={(e) => setFile(e.target.files[0] || null)} />
              <Form.Text muted>Foto atau tangkapan layar bukti transfer, JPG/PNG/WebP/PDF, maksimal 5 MB.</Form.Text>
            </Form.Group>
            <div className="d-flex gap-2 mt-3">
              <Button type="submit" className="btn-save" disabled={!file || !!busy}>{busy === "proof" ? <Spinner size="sm" /> : <><i className="bi bi-upload"></i> Kirim bukti</>}</Button>
              <Button variant="light" onClick={onClose} disabled={!!busy}>Nanti saja</Button>
            </div>
            <p className="small text-muted mt-2 mb-0">Belum sempat bayar? Pesanan ini tersimpan di Riwayat pembayaran.</p>
          </form>
        )}
        {err && <div className="text-danger small mt-3" role="alert">{err}</div>}
      </Modal.Body>
    </Modal>
  );
}
