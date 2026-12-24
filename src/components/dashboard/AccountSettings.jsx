import React, { useState } from "react";
import { Button, Form, Spinner } from "react-bootstrap";
import { supabase } from "../../lib/supabase";
import { currentSite, deleteAccount } from "../../lib/content";
import { Panel } from "./ui";

// SaaS: who is signed in, and deleting the account with everything in it (UU PDP right to erasure).
export default function AccountSettings({ email }) {
  const site = currentSite();
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const remove = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await deleteAccount();
      window.location.assign("/");
    } catch (ex) {
      setErr(ex.message);
      setBusy(false);
    }
  };

  return (
    <>
      <Panel title="Akun">
        <div className="domain-row">
          <i className="bi bi-person-circle"></i> {email}
          <Button variant="light" size="sm" className="ms-auto" onClick={() => supabase.auth.signOut()}>
            <i className="bi bi-box-arrow-right"></i> Keluar
          </Button>
        </div>
        <p className="text-muted small mt-2 mb-0">
          Baca <a href="/syarat" target="_blank">Syarat & Ketentuan</a> dan <a href="/privasi" target="_blank">Kebijakan Privasi</a>.
        </p>
      </Panel>

      <Panel title="Hapus akun" desc="Menghapus akun, situs, pesan, statistik, riwayat revisi, dan semua berkas Anda secara permanen. Domain sendiri ikut dilepas. Tidak bisa dibatalkan.">
        <Form onSubmit={remove} className="danger-zone">
          <Form.Label htmlFor="confirm-delete">
            Ketik <b>{site.slug}</b> untuk mengonfirmasi. Sebaiknya unduh cadangan dulu di menu Basis data.
          </Form.Label>
          <div className="domain-form">
            <Form.Control id="confirm-delete" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
            <Button type="submit" variant="danger" disabled={busy || confirm.trim() !== site.slug}>
              {busy ? <Spinner size="sm" /> : <><i className="bi bi-trash"></i> Hapus akun permanen</>}
            </Button>
          </div>
          {err && <div className="login-error mt-3 mb-0"><i className="bi bi-exclamation-circle"></i> {err}</div>}
        </Form>
      </Panel>
    </>
  );
}
