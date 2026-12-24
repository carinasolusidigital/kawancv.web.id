import React, { useEffect, useState } from "react";
import { Button, Spinner } from "react-bootstrap";
import { deleteMessage, listMessages, setMessageRead } from "../../lib/content";
import { Panel, fmtDate } from "./ui";
import { ask } from "./dialog";

export default function Messages({ onUnread, notify }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");

  const load = () => {
    setItems(null);
    setError("");
    listMessages().then(setItems, (e) => setError(e.message));
  };
  useEffect(load, []);
  useEffect(() => {
    if (items) onUnread(items.filter((m) => !m.read).length);
  }, [items, onUnread]);

  const update = async (m, read) => {
    try {
      await setMessageRead(m.id, read);
      setItems(items.map((x) => (x.id === m.id ? { ...x, read } : x)));
    } catch (e) {
      notify("danger", "Gagal memperbarui pesan: " + e.message);
    }
  };
  const remove = async (m) => {
    if (!(await ask(`Hapus pesan dari ${m.name}?`))) return;
    try {
      await deleteMessage(m.id);
      setItems(items.filter((x) => x.id !== m.id));
    } catch (e) {
      notify("danger", "Gagal menghapus pesan: " + e.message);
    }
  };

  if (error) {
    return (
      <Panel title="Pesan tidak dapat dimuat">
        <p className="text-muted">Tabel <code>messages</code> belum ada? Jalankan ulang <code>setup.sql</code> terbaru dari menu Basis data (versi 2).</p>
        <pre className="setup-error">{error}</pre>
        <Button variant="light" onClick={load}><i className="bi bi-arrow-clockwise"></i> Coba lagi</Button>
      </Panel>
    );
  }
  if (!items) return <Panel><Spinner size="sm" /> Memuat pesan…</Panel>;

  return (
    <Panel title={`${items.length} pesan`} desc="Pesan dari formulir kontak di situs Anda. Balas lewat email.">
      {!items.length && <p className="text-muted mb-0"><i className="bi bi-inbox"></i> Belum ada pesan masuk.</p>}
      <div className="msg-list">
        {items.map((m) => (
          <article key={m.id} className={`msg ${m.read ? "" : "unread"}`}>
            <header>
              <strong>{m.name}</strong>
              <a href={`mailto:${m.email}`}>{m.email}</a>
              <time>{fmtDate(m.created_at)}</time>
            </header>
            <p>{m.message}</p>
            <div className="d-flex gap-2 flex-wrap">
              <a className="btn btn-sm btn-light" href={`mailto:${m.email}?subject=${encodeURIComponent("Re: pesan dari situs")}`} onClick={() => !m.read && update(m, true)}>
                <i className="bi bi-reply"></i> Balas
              </a>
              <Button size="sm" variant="light" onClick={() => update(m, !m.read)}>
                <i className={`bi ${m.read ? "bi-envelope" : "bi-envelope-open"}`}></i> {m.read ? "Tandai belum dibaca" : "Tandai dibaca"}
              </Button>
              <Button size="sm" variant="light" className="text-danger" onClick={() => remove(m)}>
                <i className="bi bi-trash"></i> Hapus
              </Button>
            </div>
          </article>
        ))}
      </div>
    </Panel>
  );
}
