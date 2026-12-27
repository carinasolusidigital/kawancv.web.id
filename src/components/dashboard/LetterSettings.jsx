import React, { useEffect, useRef, useState } from "react";
import { Button, Form, Spinner } from "react-bootstrap";
import { aiAssist, deleteLetter, listLetters, saveLetter, siteFeatures } from "../../lib/content";
import { cvText } from "../../lib/aiContent";
import { letterBody, letterTitle, longDate, newLetter } from "../../lib/letter";
import { Panel, fmtDate } from "./ui";
import { ask } from "./dialog";

// Shared by the preview and the print window, so the PDF looks like what the owner sees.
const LETTER_CSS = `
.letter-paper { background: #fff; color: #111; font-family: Georgia, "Times New Roman", serif; font-size: 15px; line-height: 1.65; }
.letter-paper p { margin: 0 0 1em; }
.letter-paper .letter-body p { white-space: pre-line; text-align: justify; }
.letter-paper .letter-sign { margin-top: 2em; }
.letter-paper .letter-name { margin-top: 4em; font-weight: 700; margin-bottom: 0; }
.letter-paper .letter-contact { font-size: 13px; color: #444; }
@media print { body { margin: 0; } .letter-paper { font-size: 12pt; } }
`;

// The whole letter: everything but the body comes from the form fields and the profile.
function LetterDocument({ f, c }) {
  const name = c.profile?.name || "";
  const contact = [c.contact?.email, c.contact?.whatsapp].filter(Boolean).join(" · ");
  return (
    <>
      <p style={{ textAlign: "right" }}>{[f.city.trim(), longDate(f.date)].filter(Boolean).join(", ")}</p>
      <p>Perihal: Lamaran Pekerjaan sebagai {f.position.trim() || "…"}</p>
      <p style={{ whiteSpace: "pre-line" }}>
        {["Kepada Yth.", f.recipient.trim() || "Bagian Personalia", f.company.trim() || "…", f.address.trim(), "di Tempat"].filter(Boolean).join("\n")}
      </p>
      <div className="letter-body">
        {f.body.split(/\n\s*\n/).filter((p) => p.trim()).map((p, i) => <p key={i}>{p.trim()}</p>)}
      </div>
      <p className="letter-sign">Hormat saya,</p>
      <p className="letter-name">{name}</p>
      {contact && <div className="letter-contact">{contact}</div>}
    </>
  );
}

// A new tab with only the letter, so the print dialog (or "Simpan sebagai PDF") shows just the page. Not a hidden
// iframe: Safari on iPhone prints the whole dashboard for those. Returns false when a popup blocker stopped it.
export function printLetter(node, title) {
  const w = window.open("", "_blank");
  if (!w) return false;
  const d = w.document;
  d.open();
  d.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>@page{size:A4;margin:22mm 20mm}body{margin:16px}${LETTER_CSS}</style></head><body>${node.outerHTML}</body></html>`);
  d.close();
  d.title = title; // the PDF's default file name
  // The tab stays open (no close on afterprint): some browsers fire it before the print sheet even shows.
  w.focus();
  w.print();
  return true;
}

export default function LetterSettings({ content, publicUrl = "", notify, go }) {
  const allowed = !!siteFeatures().letters;
  const [letters, setLetters] = useState(null);
  const [edit, setEdit] = useState(null); // { id, f, saved } while a letter is open; saved = its last stored form
  const [busy, setBusy] = useState("");
  const paper = useRef(null);
  // Also without the feature: letters saved under an earlier package stay readable, printable and deletable.
  useEffect(() => {
    listLetters().then(setLetters, () => setLetters([]));
  }, []);

  const offer = !allowed && (
    <div className="trial-box mb-3">
      <div>
        <strong><i className="bi bi-envelope-paper"></i> Surat lamaran tersedia mulai paket Starter</strong>
        <small>
          {letters?.length
            ? "Surat yang sudah tersimpan tetap bisa dibuka, dicetak, dan dihapus. Untuk membuat atau mengubah surat, pilih paket Starter atau lebih tinggi."
            : "Isi nama perusahaan, tujuan, tanggal, dan posisi; isi surat disusun dari profil Anda dan tetap bisa diedit, lalu dicetak atau disimpan sebagai PDF."}
        </small>
      </div>
      <Button className="btn-save" onClick={() => go("plan")}>Lihat paket</Button>
    </div>
  );
  if (!allowed && !letters?.length) return offer;

  const f = edit?.f;
  const dirty = edit && JSON.stringify(edit.f) !== JSON.stringify(edit.saved);
  const ready = f && f.company.trim() && f.position.trim();
  // Something to write from (cvText always has a "Tools:" line, so it is never empty by itself).
  const hasProfile = [content.profile?.about?.trim(), content.experience?.length, content.education?.length, content.skills?.length].some(Boolean);
  const setF = (k, v) => setEdit((e) => ({ ...e, f: { ...e.f, [k]: v } }));
  const run = async (key, fn) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      notify("danger", e.message);
    }
    setBusy("");
  };
  const leave = async () => !dirty || ask("Perubahan surat ini belum disimpan. Tinggalkan?");
  // A new letter counts as changed only once something is typed (saved = the blank form).
  const open = async (l) => {
    if (!(await leave())) return;
    const form = { ...newLetter(content), ...l?.data };
    setEdit({ id: l?.id || null, f: form, saved: form });
  };
  const replaceOk = async () => !f.body.trim() || ask("Ganti isi surat yang sudah ada dengan yang baru?");
  const draft = async () => (await replaceOk()) && setF("body", letterBody(content, f, publicUrl));
  // Asks before calling the AI, so a cancelled replacement doesn't cost a request from the quota.
  const draftAi = async () => {
    if (!(await replaceOk())) return;
    run("ai", async () => {
      const { body } = await aiAssist("letter", { company: f.company, position: f.position, recipient: f.recipient, cv: cvText(content) });
      setF("body", body.trim());
    });
  };
  const print = () => printLetter(paper.current, `Surat Lamaran - ${letterTitle(f)}`) || notify("danger", "Jendela cetak diblokir browser. Izinkan pop-up untuk situs ini, lalu coba lagi.");
  const save = () =>
    run("save", async () => {
      const id = await saveLetter(edit.id, letterTitle(f), f);
      setEdit((e) => ({ ...e, id, saved: e.f }));
      setLetters(await listLetters());
      notify("success", "Surat tersimpan.");
    });
  const remove = async (l) => {
    if (!(await ask(`Hapus surat "${l.title}"?`))) return;
    run(`del${l.id}`, async () => {
      await deleteLetter(l.id);
      if (edit?.id === l.id) setEdit(null);
      setLetters(await listLetters());
    });
  };

  return (
    <>
      {offer}
      <Panel
        title="Surat tersimpan"
        desc={`${letters ? letters.length : "…"} dari 20 surat. Buka untuk mengedit atau mencetak lagi.`}
      >
        <div className="d-flex flex-column gap-2">
          {letters?.map((l) => (
            <div key={l.id} className={`letter-row ${edit?.id === l.id ? "active" : ""}`}>
              <button type="button" className="letter-open" onClick={() => open(l)}>
                <strong>{l.title}</strong>
                <small className="text-muted">{longDate(l.data.date) || fmtDate(l.updated_at)}</small>
              </button>
              <Button size="sm" variant="light" aria-label={`Hapus ${l.title}`} disabled={busy === `del${l.id}`} onClick={() => remove(l)}>
                <i className="bi bi-trash"></i>
              </Button>
            </div>
          ))}
          {letters?.length === 0 && <p className="text-muted small mb-0">Belum ada surat. Buat yang pertama.</p>}
        </div>
        {allowed && (
          <Button className="btn-save mt-3" disabled={letters?.length >= 20} onClick={() => open(null)}>
            <i className="bi bi-plus-lg"></i> Surat baru
          </Button>
        )}
        {allowed && letters?.length >= 20 && <p className="small text-muted mt-2 mb-0">Batas 20 surat tercapai. Hapus surat lama untuk membuat yang baru.</p>}
      </Panel>

      {edit && (
        <>
          <Panel
            title={!allowed ? "Surat (hanya baca)" : edit.id ? "Edit surat" : "Surat baru"}
            desc={allowed ? "Isi data lamaran, lalu buat isi surat dari profil Anda atau dengan AI. Isi surat tetap bisa diedit." : "Paket Anda saat ini tidak termasuk surat lamaran, jadi surat ini hanya bisa dicetak atau dihapus."}
          >
            <fieldset disabled={!allowed}>
            <div className="row g-3">
              <Form.Group className="col-sm-6" controlId="letter-company">
                <Form.Label>Nama perusahaan *</Form.Label>
                <Form.Control value={f.company} maxLength={200} placeholder="PT Maju Bersama" onChange={(e) => setF("company", e.target.value)} />
              </Form.Group>
              <Form.Group className="col-sm-6" controlId="letter-position">
                <Form.Label>Posisi yang dilamar *</Form.Label>
                <Form.Control value={f.position} maxLength={200} placeholder="Staf Administrasi" onChange={(e) => setF("position", e.target.value)} />
              </Form.Group>
              <Form.Group className="col-sm-6" controlId="letter-recipient">
                <Form.Label>Tujuan surat</Form.Label>
                <Form.Control value={f.recipient} maxLength={200} placeholder="HRD Manager" onChange={(e) => setF("recipient", e.target.value)} />
                <Form.Text muted>Kosong = "Bagian Personalia".</Form.Text>
              </Form.Group>
              <Form.Group className="col-sm-6" controlId="letter-date">
                <Form.Label>Tanggal surat</Form.Label>
                <Form.Control type="date" value={f.date} onChange={(e) => setF("date", e.target.value)} />
              </Form.Group>
              <Form.Group className="col-sm-6" controlId="letter-address">
                <Form.Label>Alamat perusahaan</Form.Label>
                <Form.Control as="textarea" rows={2} value={f.address} maxLength={300} placeholder="Jl. Sudirman No. 1, Jakarta" onChange={(e) => setF("address", e.target.value)} />
              </Form.Group>
              <Form.Group className="col-sm-6" controlId="letter-city">
                <Form.Label>Kota penulisan surat</Form.Label>
                <Form.Control value={f.city} maxLength={60} placeholder="Bandung" onChange={(e) => setF("city", e.target.value)} />
              </Form.Group>
            </div>
            {allowed && (
              <>
                <div className="d-flex flex-wrap gap-2 mt-3">
                  <Button variant="primary" disabled={!ready || !!busy} onClick={draft}>
                    <i className="bi bi-magic"></i> Buat isi dari profil
                  </Button>
                  <Button variant="outline-primary" disabled={!ready || !hasProfile || !!busy} onClick={draftAi}>
                    {busy === "ai" ? <Spinner size="sm" className="me-1" /> : <i className="bi bi-stars"></i>} Tulis dengan AI (1 kuota)
                  </Button>
                </div>
                {!ready && <p className="small text-muted mt-2 mb-0">Isi nama perusahaan dan posisi untuk membuat isi surat.</p>}
                {ready && !hasProfile && <p className="small text-muted mt-2 mb-0">Lengkapi profil Anda (pengalaman, pendidikan, atau keahlian) agar AI punya bahan untuk menulis.</p>}
              </>
            )}
            <Form.Group className="mt-3" controlId="letter-body">
              <Form.Label>Isi surat</Form.Label>
              <Form.Control as="textarea" rows={14} value={f.body} maxLength={8000} placeholder="Klik &quot;Buat isi dari profil&quot; atau tulis sendiri." onChange={(e) => setF("body", e.target.value)} />
              <Form.Text muted>Tanggal, tujuan, perihal, salam penutup, dan nama Anda ditambahkan otomatis.</Form.Text>
            </Form.Group>
            </fieldset>
          </Panel>

          <Panel title="Pratinjau" desc="Seperti ini surat dicetak. Di jendela cetak, pilih &quot;Simpan sebagai PDF&quot; untuk menyimpan berkasnya.">
            <style>{LETTER_CSS}</style>
            <div className="letter-sheet">
              <div className="letter-paper" ref={paper}>
                <LetterDocument f={f} c={content} />
              </div>
            </div>
          </Panel>

          <div className="d-flex flex-wrap gap-2 mb-4">
            {allowed && (
              <Button className="btn-save" disabled={!ready || !dirty || !!busy} onClick={save}>
                {busy === "save" ? <Spinner size="sm" /> : <><i className="bi bi-check2"></i> {dirty || !edit.id ? "Simpan surat" : "Tersimpan"}</>}
              </Button>
            )}
            <Button variant="light" disabled={!ready || !f.body.trim()} onClick={print}>
              <i className="bi bi-printer"></i> Cetak / PDF
            </Button>
            <Button variant="link" onClick={async () => (await leave()) && setEdit(null)}>Tutup</Button>
          </div>
        </>
      )}
    </>
  );
}
