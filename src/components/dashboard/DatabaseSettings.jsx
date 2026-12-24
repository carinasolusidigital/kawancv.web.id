import React, { useEffect, useRef, useState } from "react";
import { Button, Spinner } from "react-bootstrap";
import { currentSite, siteFeatures, deleteMedia, getStatus, listMedia, listRevisions, mergeContent, parseBackup, storageUsage } from "../../lib/content";
import { isSaas } from "../../lib/edition";
import defaultContent from "../../data/defaultContent";
import { MediaPreview, Panel, fmtDate, fmtSize } from "./ui";
import { ask } from "./dialog";

export default function DatabaseSettings({ content, saved, dirty, setContent, notify }) {
  const [status, setStatus] = useState(null);
  const [media, setMedia] = useState(null);
  const [mediaErr, setMediaErr] = useState("");
  const [quota, setQuota] = useState(null);
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const [mediaFilter, setMediaFilter] = useState("all");
  const fileRef = useRef(null);
  const [revisions, setRevisions] = useState(null);
  const [revErr, setRevErr] = useState("");
  const loadRevisions = () => {
    setRevErr("");
    listRevisions().then(setRevisions, (e) => setRevErr(e.message));
  };

  const refreshStatus = () => {
    setStatus(null);
    getStatus().then(setStatus, (e) => setStatus({ error: e.message }));
  };
  const refreshMedia = () => {
    setMedia(null);
    setMediaErr("");
    setSelected([]);
    listMedia().then(setMedia, (e) => setMediaErr(e.message));
    if (isSaas) storageUsage().then(setQuota, () => setQuota(null));
  };
  useEffect(() => {
    refreshStatus();
    refreshMedia();
  }, []);

  // "In use" = URL referenced by the saved content or the unsaved edits.
  const used = JSON.stringify(saved) + JSON.stringify(content);
  const files = (media || []).map((f) => ({ ...f, used: used.includes(f.url) }));
  const unused = files.filter((f) => !f.used);
  const shown = files.filter((f) => mediaFilter === "all" || (mediaFilter === "unused" ? !f.used : f.used));
  const totalSize = files.reduce((a, f) => a + f.size, 0);

  const exportBackup = () => {
    const blob = new Blob([JSON.stringify(saved, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `cvcms-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importBackup = async (file) => {
    if (!file) return;
    try {
      const data = parseBackup(await file.text());
      if (dirty && !(await ask("Perubahan yang belum disimpan akan diganti isi cadangan. Lanjutkan?"))) return;
      setContent(data);
      notify("success", "Cadangan dimuat ke editor. Periksa lalu klik Simpan untuk menerapkan.");
    } catch (e) {
      notify("danger", "Impor gagal: " + e.message);
    }
  };

  const remove = async (paths) => {
    if (!paths.length || !(await ask(`Hapus ${paths.length} berkas secara permanen dari penyimpanan?`))) return;
    setBusy(true);
    try {
      await deleteMedia(paths);
      notify("success", `${paths.length} berkas dihapus.`);
      refreshMedia();
    } catch (e) {
      notify("danger", "Gagal menghapus: " + e.message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = (path) => setSelected((s) => (s.includes(path) ? s.filter((p) => p !== path) : [...s, path]));
  const ok = status && !status.error;

  return (
    <>
      <Panel title="Status koneksi">
        <div className="db-status">
          <div className={`db-dot ${!status ? "wait" : ok ? "ok" : "err"}`}></div>
          <div className="flex-grow-1">
            <strong>{!status ? "Memeriksa…" : ok ? "Terhubung ke Supabase" : "Tidak dapat terhubung"}</strong>
            <small>{status?.error || status?.host || "\u00a0"}</small>
          </div>
          <button type="button" className="icon-btn" onClick={refreshStatus} aria-label="Periksa ulang">
            <i className="bi bi-arrow-clockwise"></i>
          </button>
        </div>
        {ok && (
          <div className="db-metrics">
            <div><span>Waktu respons</span><strong>{status.ms} ms</strong></div>
            <div><span>Terakhir disimpan</span><strong>{status.hasRow ? fmtDate(status.updatedAt) : "Belum pernah"}</strong></div>
            <div><span>Ukuran konten</span><strong>{fmtSize(new Blob([JSON.stringify(saved)]).size)}</strong></div>
            <div><span>Berkas media</span><strong>{media ? `${files.length} · ${fmtSize(totalSize)}` : "…"}</strong></div>
          </div>
        )}
      </Panel>

      <Panel title="Cadangan & pemulihan" desc="Simpan salinan seluruh konten ke komputer, atau pulihkan dari berkas cadangan.">
        <div className="db-actions">
          <button type="button" className="db-action" style={{ "--c": "#10b981" }} onClick={exportBackup}>
            <span className="stat-icon"><i className="bi bi-download"></i></span>
            <span><strong>Unduh cadangan</strong><small>Berkas JSON dari versi yang tersimpan</small></span>
          </button>
          <button type="button" className="db-action" style={{ "--c": "#6366f1" }} onClick={() => fileRef.current.click()}>
            <span className="stat-icon"><i className="bi bi-upload"></i></span>
            <span><strong>Impor cadangan</strong><small>Dimuat ke editor, belum disimpan</small></span>
          </button>
          <button
            type="button"
            className="db-action"
            style={{ "--c": "#ef4444" }}
            onClick={() => ask("Ganti seluruh konten di editor dengan data awal? (Belum disimpan sampai Anda klik Simpan)").then((y) => y && setContent(defaultContent))}
          >
            <span className="stat-icon"><i className="bi bi-arrow-counterclockwise"></i></span>
            <span><strong>Reset ke data awal</strong><small>Dimuat ke editor, belum disimpan</small></span>
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            importBackup(e.target.files[0]);
            e.target.value = "";
          }}
        />
      </Panel>

      <Panel title="Media di penyimpanan" desc="Berkas yang tidak dipakai di konten bisa dihapus untuk menghemat kuota.">
        {quota && (
          <div className="mb-3">
            <div className="d-flex justify-content-between small"><span>Penyimpanan terpakai</span><span>{fmtSize(quota.used)} dari {fmtSize(quota.quota)}</span></div>
            <div className="progress" role="progressbar" aria-label="Penyimpanan terpakai" aria-valuenow={Math.round((quota.used / quota.quota) * 100)} aria-valuemin="0" aria-valuemax="100">
              <div className={`progress-bar ${quota.used >= quota.quota * 0.9 ? "bg-danger" : ""}`} style={{ width: `${Math.min(100, (quota.used / quota.quota) * 100)}%` }}></div>
            </div>
          </div>
        )}
        <div className="list-toolbar">
          <div className="segmented">
            {[
              { value: "all", label: `Semua (${files.length})` },
              { value: "used", label: `Dipakai (${files.length - unused.length})` },
              { value: "unused", label: `Tidak dipakai (${unused.length})` },
            ].map((f) => (
              <button key={f.value} type="button" className={mediaFilter === f.value ? "active" : ""} onClick={() => setMediaFilter(f.value)}>
                {f.label}
              </button>
            ))}
          </div>
          <button type="button" className="icon-btn" onClick={refreshMedia} aria-label="Muat ulang media">
            <i className="bi bi-arrow-clockwise"></i>
          </button>
          <div className="ms-auto d-flex gap-2">
            {selected.length > 0 && (
              <Button size="sm" variant="outline-danger" disabled={busy} onClick={() => remove(selected)}>
                <i className="bi bi-trash"></i> Hapus terpilih ({selected.length})
              </Button>
            )}
            {unused.length > 0 && (
              <Button size="sm" variant="danger" disabled={busy} onClick={() => remove(unused.map((f) => f.path))}>
                <i className="bi bi-stars"></i> Bersihkan yang tidak dipakai
              </Button>
            )}
          </div>
        </div>
        {mediaErr && (
          <div className="login-error">
            <i className="bi bi-exclamation-circle"></i> Gagal memuat media: {mediaErr}. Jalankan ulang supabase/schema.sql (policy "admin list media").
          </div>
        )}
        {!media && !mediaErr && <div className="text-center py-4"><Spinner size="sm" /></div>}
        {media && shown.length === 0 && (
          <div className="empty-state"><i className="bi bi-images"></i><p>Tidak ada berkas.</p></div>
        )}
        <div className="media-grid">
          {shown.map((f) => (
            <label key={f.path} className={`media-card ${selected.includes(f.path) ? "selected" : ""}`}>
              <input type="checkbox" checked={selected.includes(f.path)} onChange={() => toggle(f.path)} />
              <span className="media-thumb"><MediaPreview value={f.url} /></span>
              <span className={`media-tag ${f.used ? "used" : "unused"}`}>{f.used ? "Dipakai" : "Tidak dipakai"}</span>
              <span className="media-meta">
                <strong title={f.name}>{f.name}</strong>
                <small>{f.folder} · {fmtSize(f.size)}</small>
              </span>
              <a href={f.url} target="_blank" rel="noopener noreferrer" className="media-open" aria-label="Buka berkas" onClick={(e) => e.stopPropagation()}>
                <i className="bi bi-box-arrow-up-right"></i>
              </a>
            </label>
          ))}
        </div>
      </Panel>

      <Panel title="Riwayat revisi" desc={`${isSaas ? siteFeatures().revisions : 30} versi terakhir disimpan otomatis setiap kali Anda ${isSaas ? "menerbitkan" : "menekan Simpan"}. Muat versi lama ke editor, periksa, lalu simpan.`}>
        {!revisions && !revErr && (
          <Button variant="light" onClick={loadRevisions}><i className="bi bi-clock-history"></i> Tampilkan riwayat</Button>
        )}
        {revErr && <p className="text-muted small mb-0">Riwayat belum aktif (jalankan ulang <code>setup.sql</code> versi 2). <code>{revErr}</code></p>}
        {revisions && !revisions.length && <p className="text-muted mb-0">Belum ada revisi. Revisi dibuat saat Anda menyimpan perubahan.</p>}
        {revisions && revisions.length > 0 && (
          <div className="rev-list">
            {revisions.map((r) => (
              <div key={r.id} className="rev-row">
                <i className="bi bi-clock-history"></i>
                <span>{fmtDate(r.created_at)}</span>
                <Button
                  size="sm"
                  variant="light"
                  onClick={async () => {
                    if (dirty && !(await ask("Perubahan yang belum disimpan akan diganti. Lanjutkan?"))) return;
                    setContent(mergeContent(r.data));
                    notify("success", "Versi lama dimuat ke editor. Tekan Simpan untuk memakainya.");
                  }}
                >
                  Muat ke editor
                </Button>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </>
  );
}
