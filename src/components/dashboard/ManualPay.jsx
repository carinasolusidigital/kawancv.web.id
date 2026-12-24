import React, { useEffect, useState } from "react";
import { Button, Form, Modal, Spinner } from "react-bootstrap";
import { createManualOrder, submitPaymentProof } from "../../lib/content";
import { rupiah } from "../../lib/plans";
import { CopyButton } from "./ui";

// SaaS: pay a package by Midtrans or by one of the operator's QRIS/bank methods (schema v14).
// pay = { plan, price, label } to choose a method, or { order, upload? } to continue a manual order.
export function MethodLogo({ m }) {
  if (m?.logo_url) return <img src={m.logo_url} alt="" className="pay-logo" />;
  return <span className="pay-logo pay-logo-icon"><i className={`bi ${m?.kind === "qris" ? "bi-qr-code" : "bi-bank"}`}></i></span>;
}

const STEPS = ["Pilih metode", "Bayar", "Unggah bukti"];
const MAX_PROOF = 5 * 1048576;

// Three steps: choose a method -> where/how much to pay -> upload the proof (its own step, reachable
// directly from the payment history with pay.upload).
export default function PayModal({ pay, methods, midtrans = true, onMidtrans, onClose, onDone }) {
  const [order, setOrder] = useState(pay.order || null);
  const [step, setStep] = useState(pay.order ? (pay.upload ? 2 : 1) : 0);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [file, setFile] = useState(null);
  const [thumb, setThumb] = useState("");
  useEffect(() => () => thumb && URL.revokeObjectURL(thumb), [thumb]);
  const method = order && methods.find((m) => m.id === order.method_id);

  const pick = async (m) => {
    setBusy(m.id);
    setErr("");
    try {
      const o = await createManualOrder(pay.plan, m.id);
      setOrder({ ...o, method_id: m.id, method_name: m.name, fee: m.fee });
      setStep(1);
    } catch (e) {
      setErr(e.message);
    }
    setBusy("");
  };
  const choose = (f) => {
    setErr(f && f.size > MAX_PROOF ? "Berkas bukti maksimal 5 MB." : "");
    setFile(f && f.size <= MAX_PROOF ? f : null);
    setThumb(f && f.size <= MAX_PROOF && f.type.startsWith("image/") ? URL.createObjectURL(f) : "");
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
      <Modal.Header closeButton closeLabel="Tutup">
        <Modal.Title className="modal-title-modern">{order ? `Pesanan ${pay.label || order.method_name || ""}`.trim() : `Bayar ${pay.label}`}</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <ol className="pay-steps" aria-label="Langkah pembayaran">
          {STEPS.map((label, i) => (
            <li key={label} className={i === step ? "is-active" : i < step ? "is-done" : ""} aria-current={i === step ? "step" : undefined}>
              <span>{i < step ? <i className="bi bi-check-lg"></i> : i + 1}</span>{label}
            </li>
          ))}
        </ol>

        {step === 0 && (
          <div className="pay-methods" role="list">
            {midtrans && (
              <button type="button" className="pay-method" onClick={onMidtrans} disabled={!!busy}>
                <span className="pay-logo pay-logo-icon"><i className="bi bi-lightning-charge"></i></span>
                <span className="flex-grow-1">
                  <strong>Bayar otomatis</strong>
                  <small>QRIS, Virtual Account, e-wallet lewat Midtrans. Paket langsung aktif, tanpa unggah bukti.</small>
                </span>
                <b>{rupiah(pay.price)}</b>
              </button>
            )}
            {methods.map((m) => (
              <button key={m.id} type="button" className="pay-method" onClick={() => pick(m)} disabled={!!busy}>
                <MethodLogo m={m} />
                <span className="flex-grow-1">
                  <strong>{m.name}</strong>
                  <small>{m.kind === "qris" ? "Pindai QRIS" : `Transfer ke ${m.bank_name}`}, lalu unggah bukti. Dikonfirmasi admin.</small>
                </span>
                {busy === m.id ? <Spinner size="sm" /> : <b>{rupiah(pay.price + m.fee)}</b>}
              </button>
            ))}
          </div>
        )}

        {step === 1 && order && (
          <>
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
            <div className="d-flex flex-wrap gap-2 mt-3">
              <Button className="btn-save" onClick={() => setStep(2)}><i className="bi bi-check2-circle"></i> Sudah bayar, unggah bukti</Button>
              <Button variant="light" onClick={onClose}>Nanti saja</Button>
            </div>
            <p className="small text-muted mt-2 mb-0">Pesanan tersimpan di Riwayat pembayaran. Unggah buktinya kapan saja dari sana.</p>
          </>
        )}

        {step === 2 && order && (
          <form onSubmit={send}>
            <div className="pay-summary">
              <span>No. pesanan <code>{order.order_id}</code></span>
              <b>{rupiah(order.amount)}</b>
            </div>
            <input id="pay-proof" type="file" className="visually-hidden" aria-label="Bukti pembayaran" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => choose(e.target.files[0] || null)} />
            <label htmlFor="pay-proof" className={`pay-drop ${file ? "has-file" : ""}`}>
              {thumb ? <img src={thumb} alt="Pratinjau bukti" /> : <i className={`bi ${file ? "bi-file-earmark-pdf" : "bi-cloud-arrow-up"}`}></i>}
              <strong>{file ? file.name : "Pilih foto atau berkas bukti transfer"}</strong>
              <small>{file ? "Klik untuk mengganti berkas" : "JPG, PNG, WebP, atau PDF, maksimal 5 MB"}</small>
            </label>
            <div className="d-flex flex-wrap gap-2 mt-3">
              <Button type="submit" className="btn-save" disabled={!file || !!busy}>{busy === "proof" ? <Spinner size="sm" /> : <><i className="bi bi-upload"></i> Kirim bukti</>}</Button>
              <Button variant="light" onClick={() => setStep(1)} disabled={!!busy}><i className="bi bi-arrow-left"></i> Lihat cara bayar</Button>
            </div>
          </form>
        )}
        {err && <div className="text-danger small mt-3" role="alert">{err}</div>}
      </Modal.Body>
    </Modal>
  );
}
