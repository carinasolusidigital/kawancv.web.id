import React, { createContext, useContext, useId, useRef, useState } from "react";
import { Button, Form, Spinner } from "react-bootstrap";
import { HEX, IMAGE_TYPES, compressImage, hex6, mediaKind, uploadImage } from "../../lib/content";
import { ask } from "./dialog";

export const MB = 1024 * 1024;
export function accepts(accept, type) {
  return accept.split(",").some((a) => (a.endsWith("/*") ? type.startsWith(a.slice(0, -1)) : type === a));
}

// Drop blank lines from string lists (textarea "one per line" fields) before saving.
export function clean(value) {
  if (Array.isArray(value)) {
    if (value.every((v) => typeof v === "string")) return value.map((v) => v.trim()).filter(Boolean);
    return value.map(clean);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clean(v)]));
  }
  return value;
}
export function MediaPreview({ value, fallback }) {
  const kind = value ? mediaKind(value) : "image";
  if (kind === "video") return <video src={value + "#t=0.5"} muted playsInline preload="metadata" />;
  if (kind === "pdf") return <span className="media-pdf"><i className="bi bi-file-earmark-pdf"></i></span>;
  if (value || fallback) return <img src={value || fallback} alt="" />;
  return <span className="media-empty"><i className="bi bi-image"></i></span>;
}
export function ImageInput({ value, onChange, folder, fallback, accept = IMAGE_TYPES }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [drag, setDrag] = useState(false);
  const inputRef = useRef(null);

  const upload = async (file) => {
    if (!file) return;
    if (!accepts(accept, file.type)) return setErr("Jenis berkas tidak didukung.");
    const isImage = file.type.startsWith("image/");
    const max = isImage ? 15 : 50; // images are compressed below; 50 MB = Supabase free-tier upload limit
    if (file.size > max * MB) return setErr(`Ukuran maksimal ${max} MB.`);
    setErr("");
    setBusy(true);
    try {
      const ready = isImage ? await compressImage(file) : file;
      onChange(await uploadImage(ready, folder));
    } catch (ex) {
      setErr("Upload gagal: " + ex.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div
        className={`dropzone ${drag ? "is-drag" : ""}`}
        role="button"
        tabIndex={0}
        onClick={() => !busy && inputRef.current.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          upload(e.dataTransfer.files[0]);
        }}
      >
        <div className="dropzone-preview">
          <MediaPreview value={value} fallback={fallback} />
          {busy && <span className="dropzone-busy"><Spinner size="sm" /></span>}
        </div>
        <div className="dropzone-text">
          <strong><i className="bi bi-cloud-arrow-up"></i> {busy ? "Mengupload…" : "Klik atau seret berkas ke sini"}</strong>
          <small>{value ? "Klik untuk mengganti berkas" : "Belum ada berkas"}</small>
        </div>
        {value && !busy && (
          <button
            type="button"
            className="dropzone-clear"
            aria-label="Hapus berkas"
            onClick={(e) => {
              e.stopPropagation();
              onChange("");
            }}
          >
            <i className="bi bi-x-lg"></i>
          </button>
        )}
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          hidden
          onChange={(e) => {
            upload(e.target.files[0]);
            e.target.value = "";
          }}
        />
      </div>
      <Form.Control
        className="mt-2"
        size="sm"
        placeholder="atau tempel URL berkas"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {err && <small className="text-danger d-block mt-1"><i className="bi bi-exclamation-circle"></i> {err}</small>}
    </div>
  );
}
// Which language the editor is writing: "id" edits the base fields, "en" edits each object's `en` overlay.
export const EditLang = createContext("id");

export function Field({ field, value, onChange }) {
  const { type = "text", label, options, folder, hint, placeholder } = field;
  const id = useId();
  let input;
  if (type === "textarea") {
    input = <Form.Control as="textarea" rows={5} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
  } else if (type === "lines") {
    value = Array.isArray(value) ? value : [];
    input = (
      <Form.Control
        as="textarea"
        rows={Math.max(3, value.length + 1, String(placeholder || "").split("\n").length)}
        value={value.join("\n")}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value.split("\n"))}
      />
    );
  } else if (type === "select") {
    input = (
      <div className="segmented">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            className={value === o.value ? "active" : ""}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    );
  } else if (type === "dropdown") {
    input = (
      <Form.Select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </Form.Select>
    );
  } else if (type === "image") {
    input = <ImageInput value={value} onChange={onChange} folder={folder} fallback={field.fallback} accept={field.accept} />;
  } else if (type === "color") {
    input = (
      <div className="color-input">
        <Form.Control type="color" value={hex6(value)} onChange={(e) => onChange(e.target.value)} />
        <Form.Control
          id={`${id}-hex`}
          aria-label={`${label} (kode warna)`}
          value={value}
          maxLength={7}
          isInvalid={!HEX.test(value || "")}
          onChange={(e) => onChange(e.target.value.trim().replace(/^(?=[0-9a-f]{3}$|[0-9a-f]{6}$)/i, "#"))}
        />
        <Form.Control.Feedback type="invalid">Tulis kode hex, misalnya #2563eb. Sampai benar, situs memakai warna bawaan templat.</Form.Control.Feedback>
      </div>
    );
  } else {
    const listId = field.suggestions && `dl-${field.key}`;
    input = (
      <>
        <Form.Control type={type} value={value} list={listId} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />
        {listId && (
          <datalist id={listId}>
            {field.suggestions.map((o) => <option key={o} value={o} />)}
          </datalist>
        )}
      </>
    );
  }
  return (
    // Label is tied to the input for screen readers; the segmented and image pickers have no single input.
    <Form.Group className={`field ${field.half ? "field-half" : ""}`} controlId={type === "select" || type === "image" ? undefined : id}>
      <Form.Label>{label}</Form.Label>
      {input}
      {hint && <Form.Text muted>{hint}</Form.Text>}
    </Form.Group>
  );
}
export function FieldGroup({ fields, value, onChange }) {
  const lang = useContext(EditLang);
  if (lang === "en") {
    // English mode: only translatable fields, stored in value.en; the Indonesian text is the placeholder.
    const tr = fields.filter((f) => f.tr);
    const en = value.en || {};
    if (!tr.length) return <p className="text-muted small mb-2"><i className="bi bi-translate"></i> Tidak ada teks untuk diterjemahkan di sini.</p>;
    return (
      <div className="field-grid">
        {tr.map((f) => {
          const base = value[f.key];
          return (
            <Field
              key={f.key}
              field={{ ...f, label: f.label + " (EN)", placeholder: Array.isArray(base) ? base.join("\n") : base || "", hint: undefined }}
              value={en[f.key] ?? (f.type === "lines" ? [] : "")}
              onChange={(v) => onChange({ ...value, en: { ...en, [f.key]: v } })}
            />
          );
        })}
      </div>
    );
  }
  return (
    <div className="field-grid">
      {fields.map((f) => (
        <Field key={f.key} field={f} value={value[f.key] ?? f.default ?? ""} onChange={(v) => onChange({ ...value, [f.key]: v })} />
      ))}
    </div>
  );
}
export function ListEditor({ items, onChange, fields, newItem, summary, thumb, thumbIcon, addLabel = "Tambah" }) {
  const [query, setQuery] = useState("");
  const [openIndex, setOpenIndex] = useState(null);
  const update = (i, v) => onChange(items.map((it, j) => (j === i ? v : it)));
  const remove = (i) => ask("Hapus item ini?").then((y) => y && onChange(items.filter((_, j) => j !== i)));
  const move = (i, d) => {
    const next = [...items];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
    if (openIndex === i) setOpenIndex(i + d);
  };
  const add = () => {
    onChange([newItem(), ...items]);
    setQuery("");
    setOpenIndex(0);
  };
  const q = query.trim().toLowerCase();
  const visible = items
    .map((it, i) => ({ it, i }))
    .filter(({ it }) => !q || (summary(it) || "").toLowerCase().includes(q));

  return (
    <div>
      <div className="list-toolbar">
        <Button className="btn-add" onClick={add}>
          <i className="bi bi-plus-lg"></i> {addLabel}
        </Button>
        {items.length > 6 && (
          <div className="list-search">
            <i className="bi bi-search"></i>
            <Form.Control size="sm" placeholder="Cari…" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        )}
        <span className="list-count">{items.length} item</span>
      </div>
      {visible.length === 0 && (
        <div className="empty-state">
          <i className="bi bi-inbox"></i>
          <p>{items.length ? "Tidak ada yang cocok." : "Belum ada data. Klik tombol tambah."}</p>
        </div>
      )}
      {visible.map(({ it, i }) => (
        <details
          className="list-item"
          key={i}
          open={openIndex === i}
          onToggle={(e) => {
            if (e.currentTarget.open) setOpenIndex(i);
            else if (openIndex === i) setOpenIndex(null);
          }}
        >
          <summary>
            {thumb && <span className="list-thumb"><MediaPreview value={thumb(it)} /></span>}
            {thumbIcon && <span className="list-thumb icon"><i className={`bi ${thumbIcon(it)}`}></i></span>}
            <span className="list-item-title">{summary(it) || "(tanpa judul)"}</span>
            <span className="list-item-actions" onClick={(e) => e.preventDefault()}>
              <button type="button" className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Naik">
                <i className="bi bi-arrow-up"></i>
              </button>
              <button type="button" className="icon-btn" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label="Turun">
                <i className="bi bi-arrow-down"></i>
              </button>
              <button type="button" className="icon-btn danger" onClick={() => remove(i)} aria-label="Hapus">
                <i className="bi bi-trash"></i>
              </button>
            </span>
            <i className="bi bi-chevron-down list-chevron"></i>
          </summary>
          <div className="list-item-body">
            <FieldGroup fields={fields} value={it} onChange={(v) => update(i, v)} />
          </div>
        </details>
      ))}
    </div>
  );
}
export function Panel({ title, desc, children }) {
  return (
    <section className="panel">
      {title && (
        <header className="panel-head">
          <h2>{title}</h2>
          {desc && <p>{desc}</p>}
        </header>
      )}
      {children}
    </section>
  );
}
export function CopyButton({ text, label = "Salin" }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      size="sm"
      variant="light"
      onClick={() =>
        navigator.clipboard.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1800);
        })
      }
    >
      <i className={`bi ${done ? "bi-check2" : "bi-clipboard"}`}></i> {done ? "Tersalin" : label}
    </Button>
  );
}

export const fmtSize = (b) => (b >= MB ? (b / MB).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB");
export const fmtDate = (d) =>
  d ? new Date(d).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "—";
