import React, { useEffect, useRef, useState } from "react";
import { Button, Form, Spinner } from "react-bootstrap";
import { supabase } from "../../lib/supabase";
import { AVATAR as Foto, countUnread, currentSite, getMySite, loadContent, publishSite, publishState, saveContent, updateSite, writePreview, getAgency, mySiteList, siteBrand, switchSite, siteFeatures, MEDIA_TYPES, featureOn } from "../../lib/content";
import { allowed, violations } from "../../lib/plans";
import { DASHBOARD, isSaas, ROOT_DOMAIN } from "../../lib/edition";
import { siteUrl } from "../../lib/tenant";
import defaultContent from "../../data/defaultContent";
import templates, { getTemplate, heroDims, heroLabels, heroSettings, resolveTemplate, templateGroups } from "../../data/templates";
import socials, { getSocial, safeUrl } from "../../data/socials";
import { labelFields, languageLevels, navGroups, presetGroups, sectionIds, sections, themePresets, timelineFields } from "./config";
import { labelsEn } from "../../data/i18n";
import { EditLang, Field, FieldGroup, ListEditor, Panel, clean } from "./ui";
import Messages from "./Messages";
import { CvDocument, cvShowsPhoto, cvTemplates, getCvTemplate } from "../CvPage";
import PreviewModal from "./PreviewModal";
import ThemeMockup from "./ThemeMockup";
import Overview from "./Overview";
import DatabaseSettings from "./DatabaseSettings";
import DomainSettings from "./DomainSettings";
import AccountSettings from "./AccountSettings";
import BillingSettings from "./BillingSettings";
import AiAssistant from "./AiAssistant";
import TeamSettings from "./TeamSettings";
import ClientsSettings from "./ClientsSettings";

export default function Editor({ session, onAddSite }) {
  const [content, setContent] = useState(null);
  const [saved, setSaved] = useState(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [active, setActive] = useState("overview");
  const dirty = content !== saved;
  const saveRef = useRef();
  const [preview, setPreview] = useState(null); // null | { title, templateId? }
  const [presetGroup, setPresetGroup] = useState("all");
  const [tplGroup, setTplGroup] = useState("all");
  // v21: templates still being tested show only to testers; the one a site already uses always shows.
  const shownTpl = templates.filter((t) => featureOn(t.flag) || t.id === content?.template);
  const [editLang, setEditLang] = useState("id");
  const [unread, setUnread] = useState(0);
  const [site, setSite] = useState(currentSite); // SaaS only
  const [agency, setAgency] = useState(null); // SaaS: running Agency/Institution plan, or null
  const [managedBy, setManagedBy] = useState(""); // SaaS editors: the managing agency's white-label name
  const [publishing, setPublishing] = useState(false);
  // Phones: the top menu scrolls sideways; keep the current page's icon in view.
  useEffect(() => {
    document.querySelector(".dash-nav .active")?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [active]);

  useEffect(() => {
    if (supabase) countUnread().then(setUnread);
  }, []);

  // Back from the Midtrans payment page: Midtrans notifies our server separately, so re-read the plan shortly.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (!isSaas || !q.has("bayar")) return;
    window.history.replaceState(null, "", DASHBOARD);
    setActive("plan");
    // Midtrans adds transaction_status to the finish URL; the server still decides from its own notification.
    const st = q.get("transaction_status");
    setToast(
      st === "pending" ? { variant: "warning", text: "Pembayaran belum selesai. Selesaikan sesuai instruksi Midtrans (misalnya transfer ke Virtual Account); paket aktif otomatis setelah dibayar." }
      : ["deny", "cancel", "expire", "failure"].includes(st) ? { variant: "danger", text: "Pembayaran tidak berhasil atau dibatalkan. Anda bisa mencoba lagi dari menu Paket." }
      : { variant: "success", text: "Terima kasih! Pembayaran sedang dikonfirmasi; paket diperbarui dalam beberapa saat." },
    );
    const t = setTimeout(() => getMySite().then(setSite, () => {}), 5000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!isSaas) return;
    getAgency().then(setAgency, () => {});
    if (site.owner_id !== session.user.id) siteBrand().then((b) => setManagedBy(b || ""), () => {});
  }, []);

  // Draft shown by /?preview=1: current edits, or the edits with a candidate template applied.
  useEffect(() => {
    if (!content) return;
    const tpl = preview?.templateId && getTemplate(preview.templateId);
    writePreview(tpl ? { ...content, template: tpl.id, theme: tpl.theme } : content);
  }, [content, preview]);

  useEffect(() => {
    loadContent().then((c) => {
      setContent(c);
      setSaved(c);
    }).catch((e) => setLoadError(e.message));
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    if (!toast || toast.variant === "danger" || toast.variant === "warning") return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (loadError) {
    return (
      <div className="dash-login">
        <div className="login-card">
          <span className="dash-logo lg"><i className="bi bi-cloud-slash"></i></span>
          <h1>Gagal memuat konten</h1>
          <p className="text-muted">Supabase tidak dapat dihubungi. Proyek gratis bisa dijeda otomatis jika lama tidak aktif; buka dashboard Supabase untuk mengaktifkannya kembali.</p>
          <pre className="setup-error">{loadError}</pre>
          <Button className="btn-save w-100" onClick={() => window.location.reload()}>
            <i className="bi bi-arrow-clockwise"></i> Coba lagi
          </Button>
        </div>
      </div>
    );
  }
  if (!content) return <div className="page-loader"><span></span></div>;

  const set = (key, value) => setContent({ ...content, [key]: value });
  const toggleSite = (patch) =>
    updateSite(patch).then(setSite, (e) => setToast({ variant: "danger", text: e.message || "Gagal menyimpan." }));

  // Returns true when there is nothing left unsaved.
  const save = async ({ quiet = false } = {}) => {
    if (!dirty) return true;
    if (saving) return false;
    setSaving(true);
    try {
      const cleaned = clean(content);
      await saveContent(cleaned);
      setContent(cleaned);
      setSaved(cleaned);
      setSite(currentSite());
      if (!quiet) {
        setToast({ variant: "success", text: isSaas ? "Draf tersimpan. Klik Terbitkan agar tampil di situs." : "Tersimpan! Perubahan sudah tampil di situs." });
      }
      return true;
    } catch (ex) {
      setToast({ variant: "danger", text: "Gagal menyimpan: " + ex.message });
      return false;
    } finally {
      setSaving(false);
    }
  };

  // SaaS: save pending edits, then copy the draft to the public site.
  const publish = async () => {
    if (publishing) return;
    setPublishing(true);
    try {
      if (!(await save({ quiet: true }))) return;
      setSite(await publishSite());
      setToast({ variant: "success", text: "Diterbitkan! Situs Anda sudah diperbarui." });
    } catch (ex) {
      setToast({ variant: "danger", text: "Gagal menerbitkan: " + ex.message });
    } finally {
      setPublishing(false);
    }
  };
  const pubState = isSaas ? (dirty ? "dirty" : publishState(site)) : null;
  const pubLabel = { dirty: "Ada perubahan belum disimpan", never: "Belum diterbitkan", changes: "Ada perubahan belum terbit", live: "Sudah terbit", offline: "Belum tampil publik: pilih paket Starter, Lite, atau Pro" }[pubState];
  const feat = siteFeatures(); // v16: what this site's package allows
  const needsPro = isSaas && content ? violations(content, feat) : [];
  const locked = (list, id) => isSaas && !allowed(list, id);
  const publicUrl = isSaas ? siteUrl(site.slug, ROOT_DOMAIN, site.domain_verified_at ? site.custom_domain : null) : "/";
  saveRef.current = save;

  const go = (id) => {
    setActive(id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  // SaaS: invited editors work on content only; plan, domain and team stay with the owner.
  const owner = !isSaas || site.owner_id === session.user.id;
  const navSections = owner ? sections : sections.filter((s) => !["plan", "domain", "team", "clients"].includes(s.id));
  const sites = isSaas ? mySiteList() : [];
  const ownedCount = sites.filter((x) => x.owner_id === session.user.id).length;
  const canAdd = isSaas && agency && ownedCount < agency.max_sites;
  const pickSite = (id) => {
    if (id === "new") return onAddSite();
    switchSite(id);
    window.location.reload(); // every view (messages, stats, media) starts again from the new site
  };
  const section = sections.find((s) => s.id === active);
  const enMode = content.settings.bilingual && editLang === "en";
  const setSetting = (k, v) => set("settings", { ...content.settings, [k]: v });
  const cvUpload = content.settings.cvSource === "upload";
  const moveSection = (i, d) => {
    const list = [...content.sections];
    [list[i], list[i + d]] = [list[i + d], list[i]];
    set("sections", list);
  };

  return (
    <div className="dash">
      <aside className="dash-side">
        <div className="dash-brand">
          <img className="brand-mark" src="/logo-mark.png" alt="" />
          <div>
            <strong>Kawan<b>CV</b></strong>
            <small>{managedBy ? `Dikelola oleh ${managedBy}` : content.profile.name}</small>
          </div>
        </div>
        {(sites.length > 1 || canAdd) && (
          <Form.Select size="sm" className="site-switch" aria-label="Pilih situs" value={site.id} onChange={(e) => pickSite(e.target.value)}>
            {sites.map((x) => (
              <option key={x.id} value={x.id}>{x.slug}{x.owner_id === session.user.id ? "" : " (klien)"}</option>
            ))}
            {canAdd && <option value="new">+ Tambah situs ({ownedCount}/{agency.max_sites})</option>}
          </Form.Select>
        )}
        <nav className="dash-nav" aria-label="Menu dasbor">
          {navGroups.map((g) => (
            <div key={g.id} className="nav-group" role="group" aria-labelledby={`nav-${g.id}`}>
              <span className="nav-group-label" id={`nav-${g.id}`}>{g.label}</span>
              {navSections.filter((s) => s.group === g.id).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={active === s.id ? "active" : ""}
                  aria-current={active === s.id ? "page" : undefined}
                  title={s.desc}
                  style={{ "--c": s.color }}
                  onClick={() => go(s.id)}
                >
                  <span className="nav-icon" aria-hidden="true"><i className={`bi ${s.icon}`}></i></span>
                  <span className="nav-label">{s.label}</span>
                  {s.id === "messages" && unread > 0 && <span className="nav-badge">{unread}</span>}
                </button>
              ))}
            </div>
          ))}
        </nav>
        {isSaas && (
          <div className={`publish-box is-${pubState}`}>
            <span className="publish-state"><i className="bi bi-circle-fill"></i> {pubLabel}</span>
            <a href={publicUrl} target="_blank" rel="noopener noreferrer" className="publish-url" title="Buka situs Anda">
              {publicUrl.replace(/^https?:\/\//, "")} <i className="bi bi-box-arrow-up-right"></i>
            </a>
            {pubState === "offline" && (
              <button type="button" className="publish-warn" onClick={() => go("plan")}>
                <i className="bi bi-gem"></i> Isi tetap tersimpan. Naik ke Pro agar situs tampil lagi →
              </button>
            )}
            {needsPro.length > 0 && (
              <button type="button" className="publish-warn" onClick={() => go("plan")}>
                <i className="bi bi-gem"></i> Belum termasuk paket Anda: {needsPro.join(", ")}. Lihat paket →
              </button>
            )}
            <Button size="sm" className="btn-save w-100" onClick={publish} disabled={publishing || pubState === "live"}>
              {publishing ? <Spinner size="sm" /> : <><i className="bi bi-rocket-takeoff"></i> Terbitkan</>}
            </Button>
          </div>
        )}
        <div className="dash-user">
          <span className="dash-user-email" title={session.user.email}>
            <i className="bi bi-person-check"></i> {session.user.email}
          </span>
          <div className="d-flex gap-2">
            <a href={publicUrl} target="_blank" rel="noopener noreferrer" className="side-btn">
              <i className="bi bi-box-arrow-up-right"></i> Situs
            </a>
            <button type="button" className="side-btn" onClick={() => supabase.auth.signOut()}>
              <i className="bi bi-box-arrow-right"></i> Keluar
            </button>
          </div>
        </div>
      </aside>

      <main className="dash-main">
        <header className="page-head" style={{ "--c": section.color }}>
          <span className="page-icon"><i className={`bi ${section.icon}`}></i></span>
          <div className="flex-grow-1">
            <h1>{section.label}</h1>
            <p>{section.desc}</p>
          </div>
          {content.settings.bilingual && ["profile", "skills", "timeline", "portfolio", "extras", "contact", "template"].includes(active) && (
            <div className="segmented edit-lang" role="group" aria-label="Bahasa yang diedit">
              {["id", "en"].map((l) => (
                <button key={l} type="button" className={editLang === l ? "active" : ""} onClick={() => setEditLang(l)}>
                  {l === "id" ? "🇮🇩 ID" : "🇬🇧 EN"}
                </button>
              ))}
            </div>
          )}
          <Button className="btn-preview" onClick={() => setPreview({ title: dirty ? "Pratinjau (belum disimpan)" : "Pratinjau situs" })}>
            <i className="bi bi-eye"></i> <span>Pratinjau</span>
          </Button>
        </header>

        {editLang === "en" && content.settings.bilingual && ["profile", "skills", "timeline", "portfolio", "extras", "contact", "template"].includes(active) && (
          <div className="en-banner">
            <i className="bi bi-translate"></i> Mode Bahasa Inggris: isi terjemahan di kolom bertanda (EN). Kolom kosong memakai teks Indonesia (terlihat samar).
          </div>
        )}
        <EditLang.Provider value={content.settings.bilingual ? editLang : "id"}>
        <div className="dash-content" key={active + editLang}>
          {active === "overview" && <Overview content={content} go={go} unread={unread} />}

          {active === "template" && (
            <>
            <Panel desc="Templat mengatur tata letak, jenis huruf, warna awal, dan judul tiap bagian. Isi konten Anda tetap sama.">
              <div className="list-toolbar">
                <div className="segmented" role="group" aria-label="Kategori templat">
                  {[{ value: "all", label: "Semua", ids: shownTpl.map((t) => t.id) }, ...templateGroups].map((g) => (
                    <button key={g.value} type="button" className={tplGroup === g.value ? "active" : ""} aria-pressed={tplGroup === g.value} onClick={() => setTplGroup(g.value)}>
                      {g.label} <small className="text-muted">{g.ids.filter((id) => shownTpl.some((t) => t.id === id)).length}</small>
                    </button>
                  ))}
                </div>
              </div>
              <div className="template-grid">
                {shownTpl.filter((t) => tplGroup === "all" || templateGroups.find((g) => g.value === tplGroup).ids.includes(t.id)).map((t) => {
                  const on = t.id === getTemplate(content.template).id;
                  return (
                    <div key={t.id} className={`template-card ${on ? "active" : ""}`}>
                      <ThemeMockup theme={on ? content.theme : t.theme} profile={content.profile} template={on ? resolveTemplate(content) : t} />
                      <div className="template-info">
                        <div className="d-flex align-items-center gap-2 mb-1">
                          <span className="template-icon" style={{ "--c": t.theme.accent }}><i className={`bi ${t.icon}`}></i></span>
                          <strong>{t.name}</strong>
                          {on && <span className="template-badge"><i className="bi bi-check2"></i> Aktif</span>}
                          {locked(feat.templates, t.id) && <span className="template-badge pro"><i className="bi bi-gem"></i> Paket lain</span>}
                        </div>
                        <p>{t.desc}</p>
                        <div className="template-tags">
                          <span>{t.layout === "top" ? "Bilah navigasi atas" : "Sidebar"}</span>
                          <span>{heroLabels[t.hero]}</span>
                          <span>{t.font === "serif" ? "Serif" : t.font === "display" ? "Display" : "Sans"}</span>
                          <span>{t.labels.portfolio}</span>
                        </div>
                        <div className="d-flex gap-2">
                          <Button
                            variant="light"
                            className="flex-shrink-0"
                            onClick={() => setPreview(on ? { title: `Template: ${t.name}` } : { title: `Template: ${t.name}`, templateId: t.id })}
                          >
                            <i className="bi bi-eye"></i> Pratinjau
                          </Button>
                          <Button
                            className={on ? "btn-light flex-grow-1" : "btn-save flex-grow-1"}
                            variant={on ? "light" : "primary"}
                            disabled={on}
                            onClick={() => setContent({ ...content, template: t.id, theme: t.theme })}
                          >
                            {on ? "Sedang dipakai" : "Gunakan"}
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="text-muted small mt-3 mb-0">
                <i className="bi bi-info-circle"></i> Memilih templat juga memakai palet warnanya. Anda tetap bisa mengubah warna di menu Tema.
              </p>
            </Panel>
            {(() => {
              const t = getTemplate(content.template);
              const key = enMode ? "labelsEn" : "labels";
              const own = (content[key] || {})[t.id] || {};
              const defaults = enMode ? labelsEn : { eyebrow: t.eyebrow, cta: t.cta, ...t.labels };
              const setOwn = (v) => set(key, { ...(content[key] || {}), [t.id]: v });
              return (
                <Panel
                  title={`Label & teks — ${t.name}${enMode ? " (EN)" : ""}`}
                  desc="Ubah judul bagian dan teks bagian pembuka untuk templat ini. Kosongkan kolom untuk memakai teks bawaan (terlihat samar)."
                >
                  <EditLang.Provider value="id">
                    <FieldGroup
                      value={own}
                      onChange={setOwn}
                      fields={labelFields.map((f) => ({ ...f, half: true, placeholder: defaults[f.key] }))}
                    />
                  </EditLang.Provider>
                  <Button
                    variant="link"
                    className="px-0"
                    disabled={!Object.values(own).some((v) => v && v.trim())}
                    onClick={() => setOwn({})}
                  >
                    <i className="bi bi-arrow-counterclockwise"></i> Kembalikan semua ke bawaan
                  </Button>
                </Panel>
              );
            })()}
            {(() => {
              const t = getTemplate(content.template);
              const own = heroSettings(content, t.id);
              const setOwn = (v) => set("heroes", { ...(content.heroes || {}), [t.id]: v });
              const used = Object.entries(own).some(([k, v]) => k !== "en" && (Array.isArray(v) ? v.some((x) => x.trim()) : v));
              return (
                <Panel
                  title={`Bagian pembuka — ${t.name}`}
                  desc="Pengaturan bagian paling atas situs, khusus untuk templat ini. Templat lain menyimpan pengaturannya sendiri. Kolom kosong memakai isi Profil."
                >
                  <FieldGroup
                    value={own}
                    onChange={setOwn}
                    fields={[
                      {
                        key: "style",
                        label: "Gaya bagian pembuka",
                        type: "dropdown",
                        half: true,
                        options: [{ value: "", label: `Bawaan templat (${heroLabels[t.hero]})` }, ...Object.entries(heroLabels).map(([value, label]) => ({ value, label }))],
                      },
                      { key: "dim", label: "Gelapkan gambar latar", type: "select", half: true, options: heroDims, default: "55", hint: "Agar teks tetap terbaca di atas foto." },
                      { key: "bg", label: "Gambar latar (opsional)", type: "image", folder: "hero", hint: "Foto lebar, mis. 1920×1080. Kosongkan untuk latar bawaan templat." },
                      { key: "heroLead", label: "Kalimat singkat", type: "textarea", tr: true, placeholder: content.profile.heroLead },
                      { key: "roles", label: "Teks berganti (efek mengetik)", type: "lines", tr: true, placeholder: (content.profile.roles || []).join("\n"), hint: "Satu per baris." },
                    ]}
                  />
                  <p className="text-muted small mb-2"><i className="bi bi-info-circle"></i> Teks kecil di atas nama dan teks tombol diatur di panel Label di atas.</p>
                  <div className="d-flex gap-2 flex-wrap">
                    <Button variant="light" onClick={() => setPreview({ title: `Pratinjau bagian pembuka — ${t.name}` })}>
                      <i className="bi bi-eye"></i> Pratinjau
                    </Button>
                    <Button variant="link" className="px-0" disabled={!used} onClick={() => setOwn({})}>
                      <i className="bi bi-arrow-counterclockwise"></i> Kembalikan ke bawaan templat
                    </Button>
                  </div>
                </Panel>
              );
            })()}
            </>
          )}

          {active === "profile" && (
            <>
              <Panel title="Identitas">
                <FieldGroup
                  value={content.profile}
                  onChange={(v) => set("profile", v)}
                  fields={[
                    { key: "photo", label: "Foto profil", type: "image", folder: "profile", fallback: Foto },
                    { key: "name", label: "Nama", half: true },
                    { key: "role", label: "Jabatan (bilah sisi)", half: true, tr: true },
                  ]}
                />
              </Panel>
              <Panel title="Halaman utama" desc="Teks yang tampil pertama kali dilihat pengunjung.">
                <FieldGroup
                  value={content.profile}
                  onChange={(v) => set("profile", v)}
                  fields={[
                    { key: "roles", label: "Teks berganti (efek mengetik)", type: "lines", hint: "Satu per baris.", half: true, tr: true },
                    { key: "heroLead", label: "Kalimat singkat", type: "textarea", half: true, tr: true },
                    { key: "about", label: "Bio / Tentang", type: "textarea", tr: true },
                  ]}
                />
              </Panel>
              <Panel title="Statistik" desc="Angka yang tampil di bagian Tentang. Jumlah proyek dihitung otomatis.">
                <ListEditor
                  items={content.profile.stats}
                  onChange={(v) => set("profile", { ...content.profile, stats: v })}
                  fields={[{ key: "value", label: "Angka", half: true }, { key: "label", label: "Keterangan", half: true, tr: true }]}
                  newItem={() => ({ value: "", label: "" })}
                  summary={(s) => `${s.value} ${s.label}`}
                />
              </Panel>
            </>
          )}

          {active === "skills" && (
            <>
              <Panel title="Kartu keahlian">
                <ListEditor
                  items={content.skills}
                  onChange={(v) => set("skills", v)}
                  fields={[
                    { key: "title", label: "Judul", half: true, tr: true },
                    { key: "icon", label: "Ikon", half: true, hint: "Nama Bootstrap Icon, mis. bi-code-slash (icons.getbootstrap.com)" },
                    { key: "desc", label: "Deskripsi", type: "textarea", tr: true },
                  ]}
                  newItem={() => ({ title: "", desc: "", icon: "bi-star" })}
                  summary={(s) => s.title}
                />
              </Panel>
              <Panel title="Alat & teknologi" desc="Satu per baris. Tampil sebagai label kecil.">
                {enMode ? (
                  <Field field={{ label: "Daftar alat (EN)", type: "lines", placeholder: content.tools.join("\n"), hint: "Kosongkan untuk memakai daftar Indonesia." }} value={content.toolsEn || []} onChange={(v) => set("toolsEn", v)} />
                ) : (
                  <Field field={{ label: "Daftar alat", type: "lines" }} value={content.tools} onChange={(v) => set("tools", v)} />
                )}
                <div className="chip-preview">
                  {content.tools.filter((t) => t.trim()).map((t, i) => (
                    <span key={i}>{t}</span>
                  ))}
                </div>
              </Panel>
            </>
          )}

          {active === "timeline" && (
            <>
              <Panel title="Pendidikan">
                <ListEditor
                  items={content.education}
                  onChange={(v) => set("education", v)}
                  fields={timelineFields}
                  newItem={() => ({ title: "", period: "", place: "" })}
                  summary={(e) => `${e.title} · ${e.period}`}
                />
              </Panel>
              <Panel title="Pengalaman kerja" desc="Item paling atas tampil paling atas di situs.">
                <ListEditor
                  items={content.experience}
                  onChange={(v) => set("experience", v)}
                  fields={[...timelineFields, { key: "tasks", label: "Deskripsi pekerjaan", type: "lines", hint: "Satu tugas per baris.", tr: true }]}
                  newItem={() => ({ title: "", period: "", place: "", tasks: [] })}
                  summary={(e) => `${e.title} · ${e.place}`}
                />
              </Panel>
            </>
          )}

          {active === "portfolio" && (
            <Panel>
              <ListEditor
                items={content.portfolio}
                onChange={(v) => set("portfolio", v)}
                thumb={(p) => p.cover || p.file}
                fields={[
                  {
                    key: "file",
                    label: "Berkas (gambar, video, atau PDF)",
                    type: "image",
                    folder: "portfolio",
                    accept: MEDIA_TYPES,
                    hint: `Gambar maks. 15 MB (otomatis dikompres), video/PDF maks. 50 MB.${isSaas ? " Video khusus paket Pro." : ""}`,
                    half: true,
                  },
                  { key: "cover", label: "Sampul (opsional, untuk video/PDF)", type: "image", folder: "portfolio", half: true },
                  { key: "title", label: "Judul", tr: true },
                  { key: "year", label: "Tahun", half: true },
                  { key: "category", label: "Kategori", half: true, tr: true, suggestions: getTemplate(content.template).categories, hint: "Pilih saran atau ketik sendiri. Menjadi filter di situs." },
                  { key: "tech", label: "Teknologi", tr: true },
                  { key: "link", label: "Tautan (opsional)", type: "url" },
                ]}
                newItem={() => ({ title: "", year: String(new Date().getFullYear()), tech: "", category: getTemplate(content.template).categories[0], file: "", cover: "", link: "" })}
                summary={(p) => `${p.year} · ${p.title}`}
                addLabel="Tambah proyek"
              />
            </Panel>
          )}

          {active === "contact" && (
            <>
            <Panel>
              <FieldGroup
                value={content.contact}
                onChange={(v) => set("contact", v)}
                fields={[
                  { key: "email", label: "Email", type: "email", half: true },
                  { key: "whatsapp", label: "Nomor WhatsApp", half: true, hint: "Format internasional tanpa +, mis. 6281234567890" },
                  { key: "address", label: "Alamat", tr: true },
                  { key: "blog", label: "URL Blog (kosongkan untuk menyembunyikan)", type: "url" },
                ]}
              />
            </Panel>
            <Panel title="Media sosial" desc="Tampil sebagai ikon di bagian pembuka, bilah sisi, dan bagian Kontak. Urutan di sini = urutan di situs.">
              <ListEditor
                items={content.contact.socials || []}
                onChange={(v) => set("contact", { ...content.contact, socials: v })}
                fields={[
                  { key: "platform", label: "Platform", type: "dropdown", half: true, options: socials.map((p) => ({ value: p.id, label: p.label })) },
                  { key: "url", label: "URL profil", type: "url", half: true, placeholder: "https://…", hint: "Harus diawali https:// agar tampil." },
                ]}
                newItem={() => ({ platform: "linkedin", url: "" })}
                summary={(x) => `${getSocial(x.platform).label}${x.url ? " · " + x.url.replace(/^https?:\/\/(www\.)?/, "") : ""}${x.url && !safeUrl(x.url) ? "  ⚠ URL tidak valid" : ""}`}
                thumbIcon={(x) => getSocial(x.platform).icon}
                addLabel="Tambah media sosial"
              />
            </Panel>
            </>
          )}

          {active === "layout" && (
            <>
              <Panel title="Urutan & visibilitas bagian" desc="Atur urutan bagian di situs dan sembunyikan yang tidak dipakai. Bagian kosong otomatis disembunyikan.">
                <div className="section-order">
                  {content.sections.filter((x) => sectionIds.includes(x.id)).map((x, i, arr) => (
                    <div key={x.id} className={`section-row ${x.visible ? "" : "off"}`}>
                      <span className="section-num">{i + 1}</span>
                      <strong>{resolveTemplate(content).labels[x.id] || x.id}</strong>
                      <Form.Check
                        type="switch"
                        id={`vis-${x.id}`}
                        label={x.visible ? "Tampil" : "Disembunyikan"}
                        checked={x.visible}
                        onChange={(e) => set("sections", content.sections.map((y) => (y.id === x.id ? { ...y, visible: e.target.checked } : y)))}
                      />
                      <Button variant="light" size="sm" aria-label="Naikkan" disabled={i === 0} onClick={() => moveSection(content.sections.indexOf(x), content.sections.indexOf(arr[i - 1]) - content.sections.indexOf(x))}>
                        <i className="bi bi-arrow-up"></i>
                      </Button>
                      <Button variant="light" size="sm" aria-label="Turunkan" disabled={i === arr.length - 1} onClick={() => moveSection(content.sections.indexOf(x), content.sections.indexOf(arr[i + 1]) - content.sections.indexOf(x))}>
                        <i className="bi bi-arrow-down"></i>
                      </Button>
                    </div>
                  ))}
                </div>
              </Panel>
            </>
          )}

          {active === "cv" && (
            <>
              <Panel title="CV yang diunduh" desc="Pilih CV yang dibuka tombol Unduh CV dan halaman /cv.">
                <Field
                  field={{
                    label: "Sumber CV",
                    type: "select",
                    options: [
                      { value: "builtin", label: "Bawaan aplikasi" },
                      { value: "upload", label: "Unggah PDF sendiri" },
                    ],
                    hint: cvUpload
                      ? "Pengunjung mengunduh berkas PDF yang Anda unggah, apa adanya."
                      : "CV dibuat otomatis dari isi situs Anda dengan templat di bawah.",
                  }}
                  value={cvUpload ? "upload" : "builtin"}
                  onChange={(v) => setSetting("cvSource", v)}
                />
                {cvUpload && (
                  <div className="field-grid">
                    <Field
                      field={{ label: "Berkas CV (PDF)", type: "image", folder: "cv", accept: "application/pdf", half: content.settings.bilingual, hint: "Maks. 50 MB." }}
                      value={content.settings.cvFile || ""}
                      onChange={(v) => setSetting("cvFile", v)}
                    />
                    {content.settings.bilingual && (
                      <Field
                        field={{ label: "Berkas CV English (opsional)", type: "image", folder: "cv", accept: "application/pdf", half: true, hint: "Kosongkan untuk memakai berkas yang sama." }}
                        value={content.settings.cvFileEn || ""}
                        onChange={(v) => setSetting("cvFileEn", v)}
                      />
                    )}
                  </div>
                )}
                {cvUpload && !content.settings.cvFile && (
                  <p className="login-error mb-0"><i className="bi bi-exclamation-circle"></i> Belum ada berkas. Tombol Unduh CV disembunyikan sampai PDF diunggah.</p>
                )}
              </Panel>
              {!cvUpload && (
              <Panel title="Templat CV (PDF)" desc="Tampilan halaman /cv dan tombol Unduh CV. Hanya diatur dari sini; pengunjung tidak bisa menggantinya.">
                <div className="cv-pick-grid">
                  {cvTemplates.map((t) => {
                    const on = getCvTemplate(content.settings.cvTemplate).id === t.id;
                    return (
                      <button key={t.id} type="button" className={`cv-pick ${on ? "active" : ""}`} aria-pressed={on} onClick={() => setSetting("cvTemplate", t.id)}>
                        <div className="cv-thumb" aria-hidden="true">
                          <CvDocument content={content} lang="id" showPhoto={cvShowsPhoto(content.settings.cvPhoto, t.id)} template={t.id} />
                        </div>
                        <strong>{t.name}{on && <i className="bi bi-check-circle-fill ms-1"></i>}</strong>
                        {locked(feat.cv_templates, t.id) && <span className="template-badge pro"><i className="bi bi-gem"></i> Paket lain</span>}
                        <small>{t.desc}</small>
                      </button>
                    );
                  })}
                </div>
                <div className="mt-3">
                  <Field
                    field={{
                      label: "Foto di CV",
                      type: "select",
                      options: [
                        { value: "auto", label: "Ikuti templat" },
                        { value: "show", label: "Selalu tampil" },
                        { value: "hide", label: "Sembunyikan" },
                      ],
                      hint: "\"Ikuti templat\": foto disembunyikan di Klasik ATS dan Akademik, tampil di templat lain.",
                    }}
                    value={content.settings.cvPhoto || "auto"}
                    onChange={(v) => setSetting("cvPhoto", v)}
                  />
                </div>
                <a href="/cv" target="_blank" rel="noopener noreferrer" className="btn btn-light btn-sm mt-3">
                  <i className="bi bi-box-arrow-up-right"></i> Buka halaman CV
                </a>
                {(getCvTemplate(content.settings.cvTemplate).id !== getCvTemplate(saved.settings?.cvTemplate).id ||
                  (content.settings.cvPhoto || "auto") !== (saved.settings?.cvPhoto || "auto")) && (
                  <p className="text-muted small mt-2 mb-0"><i className="bi bi-info-circle"></i> Simpan perubahan agar pengaturan CV baru dipakai di halaman CV.</p>
                )}
              </Panel>
              )}
            </>
          )}

          {active === "features" && (
            <>
              <Panel title="Fitur situs">
                <div className="feature-list">
                  {[
                    { k: "cvButton", t: "Tombol Unduh CV (PDF)", d: "Menampilkan tombol di bagian pembuka yang membuka CV bawaan atau PDF unggahan Anda (atur di atas)." },
                    { k: "contactForm", t: "Formulir kontak", d: "Pengunjung bisa mengirim pesan; masuk ke menu Pesan. Butuh basis data v2 (jalankan ulang setup.sql)." },
                    { k: "bilingual", t: "Dua bahasa (Indonesia / English)", d: "Menampilkan tombol ID/EN di situs. Terjemahan diisi lewat tombol ID/EN di atas tiap menu." },
                    ...(isSaas ? [{ k: "hideBranding", t: 'Sembunyikan "Dibuat dengan KawanCV" (Pro)', d: "Menghapus tulisan di bagian bawah situs. Tautan Laporkan tetap ada." }] : []),
                  ].map((f) => (
                    <Form.Check key={f.k} type="switch" id={`set-${f.k}`} className="feature-item" checked={!!content.settings[f.k]} onChange={(e) => setSetting(f.k, e.target.checked)}
                      label={<><strong>{f.t}</strong><small>{f.d}</small></>} />
                  ))}
                </div>
                <div className="d-flex gap-2 flex-wrap mt-3">
                  <a href="/cv" target="_blank" rel="noopener noreferrer" className="btn btn-light btn-sm"><i className="bi bi-file-earmark-person"></i> Buka halaman CV</a>
                  {content.settings.bilingual && (
                    <a href="/cv?lang=en" target="_blank" rel="noopener noreferrer" className="btn btn-light btn-sm"><i className="bi bi-file-earmark-person"></i> CV English</a>
                  )}
                </div>
                <p className="text-muted small mt-2 mb-0"><i className="bi bi-info-circle"></i> Halaman CV memakai pengaturan yang sudah disimpan. Untuk CV bawaan, pilih "Simpan sebagai PDF" di dialog cetak.</p>
              </Panel>
              {isSaas && (
                <Panel title="Galeri contoh situs" desc="Tampilkan situs Anda di halaman utama KawanCV sebagai contoh bagi pengunjung. Tim kami meninjaunya dulu sebelum tampil.">
                  <Form.Check type="switch" id="set-showcase" className="feature-item" checked={!!site.showcase} onChange={(e) => toggleSite({ showcase: e.target.checked })}
                    label={<><strong>Ikut galeri</strong><small>{!site.showcase ? "Yang tampil: nama, profesi, foto, dan alamat situs yang sudah terbit." : site.showcase_ok ? "Tampil di galeri." : "Menunggu tinjauan."}</small></>} />
                </Panel>
              )}
              {isSaas && (
                <Panel title="Notifikasi email" desc="Email ke alamat akun Anda setiap ada pesan baru dari formulir kontak (paket Pro).">
                  <Form.Check type="switch" id="set-notify" className="feature-item" checked={site.notify_email !== false} onChange={(e) => toggleSite({ notify_email: e.target.checked })}
                    label={<><strong>Kirim email saat ada pesan masuk</strong><small>Pesan tetap tersimpan di menu Pesan walau email dimatikan.</small></>} />
                </Panel>
              )}
            </>
          )}

          {active === "extras" && (
            <>
              <Panel title="Sertifikat">
                <ListEditor
                  items={content.certificates}
                  onChange={(v) => set("certificates", v)}
                  fields={[
                    { key: "title", label: "Nama sertifikat", tr: true },
                    { key: "issuer", label: "Penerbit", half: true },
                    { key: "year", label: "Tahun", half: true },
                    { key: "link", label: "Tautan verifikasi (opsional)", type: "url" },
                  ]}
                  newItem={() => ({ title: "", issuer: "", year: String(new Date().getFullYear()), link: "" })}
                  summary={(x) => `${x.year} · ${x.title}`}
                  addLabel="Tambah sertifikat"
                />
              </Panel>
              <Panel title="Penghargaan">
                <ListEditor
                  items={content.awards}
                  onChange={(v) => set("awards", v)}
                  fields={[
                    { key: "title", label: "Nama penghargaan", tr: true },
                    { key: "issuer", label: "Pemberi", half: true },
                    { key: "year", label: "Tahun", half: true },
                    { key: "desc", label: "Keterangan", type: "textarea", tr: true },
                  ]}
                  newItem={() => ({ title: "", issuer: "", year: String(new Date().getFullYear()), desc: "" })}
                  summary={(x) => `${x.year} · ${x.title}`}
                  addLabel="Tambah penghargaan"
                />
              </Panel>
              <Panel title="Bahasa">
                <ListEditor
                  items={content.languages}
                  onChange={(v) => set("languages", v)}
                  fields={[
                    { key: "name", label: "Bahasa", half: true, tr: true },
                    { key: "level", label: "Tingkat", type: "dropdown", half: true, options: languageLevels },
                  ]}
                  newItem={() => ({ name: "", level: "intermediate" })}
                  summary={(x) => `${x.name} · ${(languageLevels.find((l) => l.value === x.level) || {}).label || x.level}`}
                  addLabel="Tambah bahasa"
                />
              </Panel>
              <Panel title="Testimoni">
                <ListEditor
                  items={content.testimonials}
                  onChange={(v) => set("testimonials", v)}
                  fields={[
                    { key: "photo", label: "Foto (opsional)", type: "image", folder: "testimonials", fallback: Foto },
                    { key: "name", label: "Nama", half: true },
                    { key: "role", label: "Jabatan / perusahaan", half: true, tr: true },
                    { key: "quote", label: "Testimoni", type: "textarea", tr: true },
                  ]}
                  newItem={() => ({ name: "", role: "", quote: "", photo: "" })}
                  summary={(x) => x.name || "(tanpa nama)"}
                  thumb={(x) => x.photo || Foto}
                  addLabel="Tambah testimoni"
                />
              </Panel>
            </>
          )}

          {active === "messages" && <Messages onUnread={setUnread} notify={(variant, text) => setToast({ variant, text })} />}

          {active === "domain" && <DomainSettings notify={(variant, text) => setToast({ variant, text })} onChange={setSite} go={go} />}

          {active === "account" && <AccountSettings email={session.user.email} />}

          {active === "team" && owner && <TeamSettings agency={!!agency} notify={(variant, text) => setToast({ variant, text })} go={go} />}

          {active === "clients" && owner && <ClientsSettings agency={agency} notify={(variant, text) => setToast({ variant, text })} go={go} onOpen={pickSite} />}

          {active === "ai" && <AiAssistant content={content} setContent={setContent} notify={(variant, text) => setToast({ variant, text })} go={go} />}

          {active === "plan" && <BillingSettings notify={(variant, text) => setToast({ variant, text })} onChange={setSite} />}

          {active === "database" && (
            <DatabaseSettings
              content={content}
              saved={saved}
              dirty={dirty}
              setContent={setContent}
              notify={(variant, text) => setToast({ variant, text })}
            />
          )}

          {active === "theme" && (
            <>
              <Panel title="Preset warna" desc={`${themePresets.length} kombinasi warna siap pakai.`}>
                <div className="list-toolbar">
                  <div className="segmented">
                    {presetGroups.map((g) => (
                      <button key={g.value} type="button" className={presetGroup === g.value ? "active" : ""} onClick={() => setPresetGroup(g.value)}>
                        {g.label}
                      </button>
                    ))}
                  </div>
                  <Button
                    variant="light"
                    size="sm"
                    onClick={() => {
                      const others = themePresets.filter((p) => p.accent !== content.theme.accent);
                      const p = others[Math.floor(Math.random() * others.length)];
                      set("theme", { accent: p.accent, accent2: p.accent2, sidebar: p.sidebar });
                    }}
                  >
                    <i className="bi bi-shuffle"></i> Acak
                  </Button>
                </div>
                <div className="preset-grid">
                  {themePresets.filter((p) => presetGroup === "all" || p.group === presetGroup).map((p) => {
                    const on = p.accent === content.theme.accent && p.accent2 === content.theme.accent2 && p.sidebar === content.theme.sidebar;
                    return (
                      <button
                        key={p.name}
                        type="button"
                        className={`preset ${on ? "active" : ""}`}
                        onClick={() => set("theme", { accent: p.accent, accent2: p.accent2, sidebar: p.sidebar })}
                      >
                        <span className="preset-swatch">
                          <span style={{ background: p.sidebar }}></span>
                          <span style={{ background: p.accent }}></span>
                          <span style={{ background: p.accent2 }}></span>
                        </span>
                        {p.name}
                        {on && <i className="bi bi-check-circle-fill"></i>}
                      </button>
                    );
                  })}
                </div>
              </Panel>
              <Panel title="Warna kustom" desc="Pratinjau di bawah berubah langsung.">
                <FieldGroup
                  value={content.theme}
                  onChange={(v) => set("theme", v)}
                  fields={[
                    { key: "accent", label: "Warna utama", type: "color", half: true },
                    { key: "accent2", label: "Warna kedua (gradasi)", type: "color", half: true },
                    { key: "sidebar", label: "Warna bilah sisi", type: "color", half: true },
                  ]}
                />
                <ThemeMockup theme={content.theme} profile={content.profile} template={resolveTemplate(content)} />
                <Button variant="link" className="px-0 mt-2" onClick={() => set("theme", defaultContent.theme)}>
                  <i className="bi bi-arrow-counterclockwise"></i> Kembalikan ke default
                </Button>
              </Panel>
            </>
          )}
        </div>
        </EditLang.Provider>
      </main>

      <div className={`save-bar ${dirty ? "show" : ""}`} aria-hidden={!dirty}>
        <span><i className="bi bi-circle-fill"></i> Ada perubahan yang belum disimpan</span>
        <div className="d-flex gap-2">
          <Button variant="light" size="sm" onClick={() => setContent(saved)} disabled={saving} tabIndex={dirty ? 0 : -1}>
            Batalkan
          </Button>
          <Button variant="light" size="sm" onClick={() => setPreview({ title: "Pratinjau (belum disimpan)" })} tabIndex={dirty ? 0 : -1}>
            <i className="bi bi-eye"></i> <span className="d-none d-sm-inline">Pratinjau</span>
          </Button>
          <Button size="sm" className="btn-save" onClick={() => save()} disabled={saving} tabIndex={dirty ? 0 : -1}>
            {saving ? <Spinner size="sm" /> : <><i className="bi bi-check2"></i> {isSaas ? "Simpan draf" : "Simpan"} <kbd>Ctrl S</kbd></>}
          </Button>
        </div>
      </div>

      {preview && (
        <PreviewModal
          title={preview.title}
          lang={enMode ? "en" : "id"}
          onClose={() => setPreview(null)}
          onApply={
            preview.templateId
              ? () => {
                  const t = getTemplate(preview.templateId);
                  setContent({ ...content, template: t.id, theme: t.theme });
                  setPreview(null);
                }
              : null
          }
        />
      )}

      {toast && (
        <div className={`toast-modern ${toast.variant}`} role="status">
          <i className={`bi ${toast.variant === "success" ? "bi-check-circle-fill" : "bi-exclamation-triangle-fill"}`}></i>
          <span>{toast.text}</span>
          <button type="button" aria-label="Tutup" onClick={() => setToast(null)}><i className="bi bi-x-lg"></i></button>
        </div>
      )}
    </div>
  );
}
