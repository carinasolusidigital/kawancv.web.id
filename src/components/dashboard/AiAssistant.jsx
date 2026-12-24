import React, { useEffect, useState } from "react";
import { Badge, Button, Form, Spinner } from "react-bootstrap";
import { aiAssist, currentSite, deleteCv, listCvs, saveCv, siteFeatures, writePreview } from "../../lib/content";
import { applyImport, applyTailor, applyTranslation, cvText, tailorInput, translatable } from "../../lib/aiContent";
import { MB, Panel, fmtDate } from "./ui";
import { ask } from "./dialog";

// SaaS: Claude-powered helpers. Every result only changes the unsaved editor content; the owner reviews, then saves.
const MAX_PDF = 3 * MB;

const readBase64 = (file) =>
  new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1]);
    r.onerror = () => fail(new Error("Berkas tidak dapat dibaca."));
    r.readAsDataURL(file);
  });

export default function AiAssistant({ content, setContent, notify, go }) {
  const feat = siteFeatures(); // v16: AI quota per package
  const [busy, setBusy] = useState("");
  const [imported, setImported] = useState(null);
  const [draft, setDraft] = useState(null); // { target: "about" | experience index, text }
  const [exp, setExp] = useState(0);
  const [job, setJob] = useState("");
  const [ats, setAts] = useState(null);
  const [tailored, setTailored] = useState(null);
  const [cvTitle, setCvTitle] = useState("");
  const [cvs, setCvs] = useState(null); // saved tailored CVs
  useEffect(() => {
    listCvs().then(setCvs, () => setCvs([]));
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
  const spin = (key) => busy === key && <Spinner size="sm" className="me-1" />;
  const experience = content.experience || [];

  const importPdf = (file) =>
    file &&
    run("import", async () => {
      if (file.type !== "application/pdf") throw new Error("Pilih berkas PDF.");
      if (file.size > MAX_PDF) throw new Error("PDF maksimal 3 MB.");
      setImported(await aiAssist("import", { pdf: await readBase64(file) }));
    });

  const improve = (target) =>
    run("improve", async () => {
      const text = target === "about" ? content.profile?.about || "" : (experience[target]?.tasks || []).join("\n");
      if (!text.trim()) throw new Error(target === "about" ? "Tulis bio singkat dulu di menu Profil." : "Pengalaman ini belum punya deskripsi tugas.");
      const res = await aiAssist("improve", { text, kind: target === "about" ? "bio" : "tasks", role: content.profile?.role || "" });
      setDraft({ target, text: res.text });
    });

  const useDraft = () => {
    if (draft.target === "about") setContent({ ...content, profile: { ...content.profile, about: draft.text } });
    else {
      const tasks = draft.text.split("\n").map((t) => t.replace(/^\s*[-•]\s*/, "").trim()).filter(Boolean);
      setContent({ ...content, experience: experience.map((x, i) => (i === draft.target ? { ...x, tasks } : x)) });
    }
    setDraft(null);
    notify("success", "Teks dipakai. Periksa, lalu Simpan.");
  };

  const translate = () =>
    run("translate", async () => {
      const slots = translatable(content);
      if (!slots.length) throw new Error("Belum ada teks untuk diterjemahkan.");
      const { items } = await aiAssist("translate", { items: slots.map((s) => s.text) });
      setContent(applyTranslation(content, slots, items));
      notify("success", `${slots.length} teks diterjemahkan dan versi Inggris dinyalakan. Periksa di tiap menu (tab EN), lalu Simpan.`);
    });

  const checkAts = () => run("ats", async () => setAts(await aiAssist("ats", { job, cv: cvText(content) })));
  const tailor = () =>
    run("tailor", async () => {
      setTailored(applyTailor(content, await aiAssist("tailor", { job, cv: tailorInput(content) })));
      setCvTitle(job.trim().split("\n")[0].slice(0, 120)); // usually the job title
    });
  // The built-in CV page shows the dashboard's preview draft; the site itself doesn't change.
  const openCv = (data) => {
    writePreview(data);
    window.open("/cv?preview=1", "_blank", "noopener");
  };
  const keepCv = () =>
    run("save-cv", async () => {
      await saveCv(cvTitle, tailored);
      setCvs(await listCvs());
      setTailored(null);
      notify("success", "CV disimpan. Buka lagi kapan saja dari daftar CV tersimpan.");
    });
  const dropCv = (cv) =>
    ask(`Hapus CV "${cv.title}"?`).then((y) => y &&
    run(`del-${cv.id}`, async () => {
      await deleteCv(cv.id);
      setCvs((list) => list.filter((x) => x.id !== cv.id));
    }));

  return (
    <>
      {feat.ai_per !== "day" && (
        <div className="trial-box mb-3">
          <div>
            <strong><i className="bi bi-stars"></i> Paket Anda: {feat.ai_quota} permintaan AI per bulan</strong>
            <small>{feat.bilingual ? "Paket yang lebih lengkap mendapat kuota harian." : "Versi Inggris hasil terjemahan hanya tampil bila paket Anda termasuk dua bahasa."}</small>
          </div>
          <Button className="btn-save" onClick={() => go("plan")}>Lihat paket</Button>
        </div>
      )}

      <Panel title="Impor dari PDF" desc="Unggah CV atau profil LinkedIn (di LinkedIn: Profil → Lainnya → Simpan ke PDF). AI mengisi nama, pengalaman, pendidikan, dan lainnya.">
        <Form.Group controlId="ai-pdf">
          <Form.Label className="visually-hidden">Berkas PDF</Form.Label>
          <Form.Control type="file" accept="application/pdf" disabled={!!busy} onChange={(e) => importPdf(e.target.files[0])} />
        </Form.Group>
        {busy === "import" && <p className="text-muted mt-2 mb-0">{spin("import")} Membaca PDF, biasanya 10–30 detik…</p>}
        {imported && (
          <div className="mt-3">
            <p className="mb-2">
              Terbaca: <b>{imported.name || "(tanpa nama)"}</b>
              {imported.role && ` · ${imported.role}`} · {imported.experience.length} pengalaman · {imported.education.length} pendidikan · {imported.skills.length} keahlian ·{" "}
              {imported.tools.length} tools · {imported.certificates.length} sertifikat · {imported.languages.length} bahasa
            </p>
            <p className="text-muted small">Bagian yang ada di PDF akan menggantikan isi sekarang. Foto, templat, dan portofolio tidak berubah.</p>
            <Button
              className="btn-save me-2"
              onClick={() => {
                setContent(applyImport(content, imported));
                setImported(null);
                notify("success", "Isi CV diterapkan. Periksa tiap menu, lalu Simpan.");
              }}
            >
              Terapkan ke isi situs
            </Button>
            <Button variant="light" onClick={() => setImported(null)}>Batal</Button>
          </div>
        )}
      </Panel>

      <Panel title="Perbaiki tulisan" desc="AI merapikan bahasa tanpa menambah fakta baru. Hasilnya bisa Anda sunting sebelum dipakai.">
        <div className="d-flex flex-wrap gap-2 align-items-center">
          <Button variant="outline-primary" disabled={!!busy} onClick={() => improve("about")}>
            {spin("improve")}Perbaiki bio
          </Button>
          {experience.length > 0 && (
            <>
              <Form.Select aria-label="Pilih pengalaman" style={{ maxWidth: 280 }} value={exp} onChange={(e) => setExp(Number(e.target.value))}>
                {experience.map((x, i) => (
                  <option key={i} value={i}>{[x.title, x.place].filter(Boolean).join(" — ") || `Pengalaman ${i + 1}`}</option>
                ))}
              </Form.Select>
              <Button variant="outline-primary" disabled={!!busy} onClick={() => improve(exp)}>Perbaiki deskripsi tugas</Button>
            </>
          )}
        </div>
        {draft && (
          <Form.Group controlId="ai-draft" className="mt-3">
            <Form.Label>Hasil {draft.target === "about" ? "bio" : "deskripsi tugas (satu per baris)"}</Form.Label>
            <Form.Control as="textarea" rows={6} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} />
            <div className="mt-2">
              <Button className="btn-save me-2" onClick={useDraft}>Pakai teks ini</Button>
              <Button variant="light" onClick={() => setDraft(null)}>Buang</Button>
            </div>
          </Form.Group>
        )}
      </Panel>

      <Panel title="Terjemahkan ke Inggris" desc="Profil, keahlian, pendidikan, dan pengalaman diterjemahkan sekali klik ke versi Inggris situs. Terjemahan Inggris yang sudah ada akan diganti.">
        <Button variant="outline-primary" disabled={!!busy} onClick={translate}>
          {spin("translate")}Terjemahkan semua
        </Button>
      </Panel>

      <Panel title="Cocokkan dengan lowongan" desc="Tempel teks lowongan kerja. AI mengecek kata kunci ATS, atau menyusun CV khusus untuk lowongan itu (urutan dan kalimat disesuaikan, tanpa fakta baru).">
        <Form.Group controlId="ai-job">
          <Form.Label>Teks lowongan</Form.Label>
          <Form.Control as="textarea" rows={6} value={job} maxLength={10000} onChange={(e) => setJob(e.target.value)} />
        </Form.Group>
        <div className="d-flex flex-wrap gap-2 mt-2">
          <Button variant="outline-primary" disabled={!!busy || job.trim().length < 30} onClick={checkAts}>
            {spin("ats")}Cek CV saya
          </Button>
          <Button variant="outline-primary" disabled={!!busy || job.trim().length < 30} onClick={tailor}>
            {spin("tailor")}Buat CV khusus lowongan ini
          </Button>
        </div>
        {tailored && (
          <div className="mt-3 p-3 border rounded">
            <p className="mb-1"><b>{tailored.profile.role}</b></p>
            <p className="small text-muted">{tailored.profile.about}</p>
            <p className="small mb-2">Urutan keahlian dan pengalaman disesuaikan dengan lowongan. Isi situs Anda tidak berubah; CV ini hanya untuk diunduh.</p>
            <Form.Group controlId="ai-cv-title" className="mb-2">
              <Form.Label className="small">Nama CV (misalnya posisi dan perusahaan)</Form.Label>
              <Form.Control size="sm" value={cvTitle} maxLength={120} onChange={(e) => setCvTitle(e.target.value)} />
            </Form.Group>
            <div className="d-flex flex-wrap gap-2">
              <Button className="btn-save" onClick={() => openCv(tailored)}><i className="bi bi-file-earmark-pdf"></i> Buka dan unduh PDF</Button>
              <Button variant="outline-primary" disabled={!!busy || !cvTitle.trim()} onClick={keepCv}>{spin("save-cv")}<i className="bi bi-bookmark"></i> Simpan CV ini</Button>
              <Button variant="light" onClick={() => setTailored(null)}>Tutup</Button>
            </div>
          </div>
        )}
        {ats && (
          <div className="mt-3">
            <p className="mb-1 fw-semibold">Sudah ada di CV</p>
            <div className="d-flex flex-wrap gap-1 mb-2">{ats.present.length ? ats.present.map((k) => <Badge key={k} bg="success">{k}</Badge>) : <span className="text-muted">—</span>}</div>
            <p className="mb-1 fw-semibold">Belum ada</p>
            <div className="d-flex flex-wrap gap-1 mb-2">{ats.missing.length ? ats.missing.map((k) => <Badge key={k} bg="warning" text="dark">{k}</Badge>) : <span className="text-muted">—</span>}</div>
            <p className="mb-1 fw-semibold">Saran</p>
            <ul className="mb-0">{ats.tips.map((t, i) => <li key={i}>{t}</li>)}</ul>
          </div>
        )}
      </Panel>

      {cvs?.length > 0 && (
        <Panel title="CV tersimpan" desc="CV yang disesuaikan per lowongan, isinya tetap seperti saat disimpan. Maksimal 20.">
          <ul className="list-unstyled mb-0">
            {cvs.map((cv) => (
              <li key={cv.id} className="d-flex flex-wrap align-items-center gap-2 py-2 border-bottom">
                <span className="flex-grow-1"><b>{cv.title}</b> <small className="text-muted">· {fmtDate(cv.created_at)}</small></span>
                <Button size="sm" variant="outline-primary" onClick={() => openCv(cv.data)}><i className="bi bi-file-earmark-pdf"></i> Buka</Button>
                <Button size="sm" variant="outline-danger" disabled={!!busy} onClick={() => dropCv(cv)} aria-label={`Hapus CV ${cv.title}`}><i className="bi bi-trash"></i></Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
