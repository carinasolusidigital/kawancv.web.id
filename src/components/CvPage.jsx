import React, { useEffect, useMemo, useState } from "react";
import { AVATAR, cvHref, loadPublicContent, localize, NOT_FOUND } from "../lib/content";
import { getTemplate } from "../data/templates";
import strings, { getLang, labelsEn } from "../data/i18n";
import { getSocial, safeUrl } from "../data/socials";

export const cvTemplates = [
  { id: "ats", name: "Klasik ATS", desc: "Satu kolom, hitam-putih, paling aman untuk sistem rekrutmen (ATS).", noPhoto: true, ats: true },
  { id: "modern", name: "Modern", desc: "Kop berwarna sesuai tema, judul bagian beraksen." },
  { id: "sidebar", name: "Dua Kolom", desc: "Kolom samping untuk kontak, keahlian, dan bahasa.", side: true },
  { id: "dark", name: "Kolom Gelap", desc: "Dua kolom dengan kolom samping gelap yang kontras.", side: true },
  { id: "creative", name: "Kreatif", desc: "Kolom samping berwarna di kanan, nama besar beraksen.", side: true },
  { id: "elegant", name: "Elegan", desc: "Huruf serif, kop di tengah, garis tipis." },
  { id: "compact", name: "Ringkas", desc: "Huruf lebih kecil dan rapat agar muat satu halaman." },
  { id: "executive", name: "Eksekutif", desc: "Kop biru tua dengan garis aksen, cocok untuk posisi senior." },
  { id: "timeline", name: "Linimasa", desc: "Pengalaman dan pendidikan sebagai garis waktu bertitik." },
  { id: "swiss", name: "Judul Kiri", desc: "Judul bagian di kolom kiri, rapi dan lega bergaya Swiss." },
  { id: "bold", name: "Tegas", desc: "Nama besar huruf kapital dan judul bagian blok hitam." },
  { id: "academic", name: "Akademik", desc: "Serif klasik hitam-putih untuk dosen, peneliti, dan guru.", noPhoto: true },
  // v43: resume ATS. One column, real text, no photo or graphics, standard headings; ats: true shows the "ATS" badge.
  // order: where Keahlian sits, so the keywords an ATS looks for come early.
  { id: "ats-modern", name: "ATS Modern", desc: "Satu kolom tanpa foto, judul bagian berwarna, keahlian tepat setelah ringkasan.", noPhoto: true, ats: true, order: ["summary", "skills", "experience", "education", "certificates", "awards", "languages", "projects"] },
  { id: "ats-harvard", name: "ATS Harvard", desc: "Format Harvard: serif, nama di tengah, nama tempat ditebalkan di atas jabatan.", noPhoto: true, ats: true },
  { id: "ats-pro", name: "ATS Profesional", desc: "Nama kapital di tengah, judul bagian berlatar abu-abu tipis, tetap teks biasa.", noPhoto: true, ats: true },
  { id: "ats-compact", name: "ATS Satu Halaman", desc: "Huruf lebih kecil dan rapat, keahlian di atas, agar muat satu halaman.", noPhoto: true, ats: true, order: ["summary", "skills", "experience", "education", "certificates", "languages", "awards", "projects"] },
];
const ORDER = ["summary", "experience", "education", "skills", "certificates", "awards", "languages", "projects"];
export const getCvTemplate = (id) => cvTemplates.find((t) => t.id === id) || cvTemplates[0];
// settings.cvPhoto: "auto" follows the template (ATS/Akademik hide it), "show" / "hide" force it.
export const cvShowsPhoto = (setting, templateId) => (setting === "show" ? true : setting === "hide" ? false : !getCvTemplate(templateId).noPhoto);

const Section = ({ title, children }) => (
  <section className="cv-section">
    <h2>{title}</h2>
    <div className="cv-body">{children}</div>
  </section>
);

// Printable CV (real text, no images of text). "Save as PDF" happens in the browser's print dialog.
export function CvDocument({ content, lang, showPhoto, template = "ats" }) {
  const tpl = getCvTemplate(template).id;
  const ui = strings[lang];
  const H = lang === "en" ? labelsEn : getTemplate("developer").labels; // standard headings, not template wording
  const on = (id) => content.sections.find((s) => s.id === id)?.visible !== false;
  const { profile, contact } = content;
  const wa = String(contact.whatsapp || "").replace(/\D/g, "");
  const links = (contact.socials || []).filter((s) => safeUrl(s.url));
  const projects = [...content.portfolio].sort((a, b) => String(b.year).localeCompare(String(a.year))).slice(0, 6);
  const side = !!getCvTemplate(tpl).side;
  const sep = "  ·  ";
  const contactLines = [contact.address, contact.email, wa && "+" + wa].filter(Boolean);
  const linkText = (s) => `${getSocial(s.platform).label}: ${safeUrl(s.url).replace(/^https?:\/\/(www\.)?/, "")}`;

  const blocks = {
    contact: (contactLines.length > 0 || links.length > 0) && (
      <Section title={ui.cvContact} key="contact">
        <ul className="cv-plain">
          {contactLines.map((c, i) => <li key={i}>{c}</li>)}
          {links.map((s, i) => <li key={"s" + i}>{linkText(s)}</li>)}
        </ul>
      </Section>
    ),
    summary: on("about") && profile.about && (
      <Section title={ui.cvSummary} key="summary">
        <p>{profile.about}</p>
      </Section>
    ),
    experience: on("experience") && content.experience.length > 0 && (
      <Section title={H.experience} key="experience">
        {content.experience.map((e, i) => (
          <div className="cv-item" key={i}>
            <div className="cv-item-head">
              <strong>{e.title}</strong>
              <span>{e.period}</span>
            </div>
            <div className="cv-item-sub">{e.place}</div>
            {e.tasks?.length > 0 && (
              <ul>
                {e.tasks.map((t, j) => <li key={j}>{t}</li>)}
              </ul>
            )}
          </div>
        ))}
      </Section>
    ),
    education: on("education") && content.education.length > 0 && (
      <Section title={H.education} key="education">
        {content.education.map((e, i) => (
          <div className="cv-item" key={i}>
            <div className="cv-item-head">
              <strong>{e.title}</strong>
              <span>{e.period}</span>
            </div>
            <div className="cv-item-sub">{e.place}</div>
          </div>
        ))}
      </Section>
    ),
    skills: on("skills") && (content.skills.length > 0 || content.tools.length > 0) && (
      <Section title={ui.cvSkills} key="skills">
        {content.skills.length > 0 && (
          <ul className="cv-compact">
            {content.skills.map((s, i) => (
              <li key={i}>
                <strong>{s.title}</strong>
                {s.desc && <span className="cv-desc"> — {s.desc}</span>}
              </li>
            ))}
          </ul>
        )}
        {content.tools.length > 0 && (
          <p className="cv-tools">
            <strong>{H.tools}:</strong> {content.tools.join(", ")}
          </p>
        )}
      </Section>
    ),
    certificates: on("certificates") && content.certificates.length > 0 && (
      <Section title={H.certificates} key="certificates">
        <ul className="cv-compact">
          {content.certificates.map((c, i) => (
            <li key={i}>
              <strong>{c.title}</strong>
              {[c.issuer, c.year].filter(Boolean).length > 0 && ` — ${[c.issuer, c.year].filter(Boolean).join(", ")}`}
            </li>
          ))}
        </ul>
      </Section>
    ),
    awards: on("awards") && content.awards.length > 0 && (
      <Section title={H.awards} key="awards">
        <ul className="cv-compact">
          {content.awards.map((a, i) => (
            <li key={i}>
              <strong>{a.title}</strong>
              {[a.issuer, a.year].filter(Boolean).length > 0 && ` — ${[a.issuer, a.year].filter(Boolean).join(", ")}`}
              {a.desc && <div className="cv-muted">{a.desc}</div>}
            </li>
          ))}
        </ul>
      </Section>
    ),
    languages: on("languages") && content.languages.length > 0 && (
      <Section title={H.languages} key="languages">
        {side ? (
          <ul className="cv-plain">
            {content.languages.map((l, i) => <li key={i}>{l.name} — {ui.levels[l.level] || l.level}</li>)}
          </ul>
        ) : (
          <p>{content.languages.map((l) => `${l.name} (${ui.levels[l.level] || l.level})`).join(sep)}</p>
        )}
      </Section>
    ),
    projects: on("portfolio") && projects.length > 0 && (
      <Section title={ui.cvProjects} key="projects">
        <ul className="cv-compact">
          {projects.map((p, i) => (
            <li key={i}>
              <strong>{p.title}</strong> ({p.year}){p.tech ? ` — ${p.tech}` : ""}
              {safeUrl(p.link) && <span className="cv-muted"> · {safeUrl(p.link).replace(/^https?:\/\//, "")}</span>}
            </li>
          ))}
        </ul>
      </Section>
    ),
  };
  const pick = (ids) => ids.map((id) => blocks[id]).filter(Boolean);
  const photo = showPhoto && <img src={profile.photo || AVATAR} alt="" className="cv-photo" />;
  const nameBlock = (
    <div className="cv-head-text">
      <h1>{profile.name}</h1>
      <p className="cv-role">{profile.role}</p>
      {!side && (
        <>
          <p className="cv-contact">{contactLines.join(sep)}</p>
          {links.length > 0 && <p className="cv-contact">{links.map(linkText).join(sep)}</p>}
        </>
      )}
    </div>
  );

  return (
    <article className={`cv-sheet cvt-${tpl}`} style={{ "--cv-accent": content.theme?.accent || "#4f46e5" }}>
      {side ? (
        <div className="cv-cols">
          <aside className="cv-side">
            {photo}
            {pick(["contact", "skills", "languages", "certificates"])}
          </aside>
          <div className="cv-main">
            <header className="cv-head">{nameBlock}</header>
            {pick(["summary", "experience", "education", "projects", "awards"])}
          </div>
        </div>
      ) : (
        <>
          <header className="cv-head">
            {photo}
            {nameBlock}
          </header>
          {pick(getCvTemplate(tpl).order || ORDER)}
        </>
      )}
    </article>
  );
}

export default function CvPage() {
  const [raw, setRaw] = useState(null);
  const [failed, setFailed] = useState(false);
  const requested = getLang();

  useEffect(() => {
    loadPublicContent().then((c) => (c && c !== NOT_FOUND ? setRaw(c) : setFailed(c === NOT_FOUND ? "missing" : "down")));
  }, []);

  const lang = raw?.settings?.bilingual ? requested : "id";
  const content = useMemo(() => raw && localize(raw, lang), [raw, lang]);
  const ui = strings[lang];
  const tpl = getCvTemplate(raw?.settings?.cvTemplate).id; // chosen by the owner in /admin only
  const photo = cvShowsPhoto(raw?.settings?.cvPhoto, tpl);

  // Owner uploaded their own PDF: /cv just forwards to it.
  const uploaded = raw?.settings?.cvSource === "upload" && cvHref(raw.settings, lang);
  useEffect(() => {
    if (uploaded) window.location.replace(uploaded);
  }, [uploaded]);

  useEffect(() => {
    if (!content) return;
    document.title = `CV — ${content.profile.name}`;
    document.documentElement.lang = lang;
  }, [content, lang]);

  if (failed) {
    return (
      <div className="maintenance">
        <div>
          <i className={`bi ${failed === "missing" ? "bi-signpost-split" : "bi-tools"}`}></i>
          <h1>{failed === "missing" ? ui.notFoundTitle : ui.maintenanceTitle}</h1>
          <p>{failed === "missing" ? ui.notFoundText : ui.maintenanceText}</p>
        </div>
      </div>
    );
  }
  if (!content || uploaded) return <div className="page-loader"><span></span></div>;

  return (
    <div className="cv-page">
      <div className="cv-toolbar no-print">
        <a href={lang === "en" ? "/?lang=en" : "/"} className="cv-tool">
          <i className="bi bi-arrow-left"></i> {ui.cvBack}
        </a>
        <button type="button" className="btn-primary-modern" onClick={() => window.print()}>
          <i className="bi bi-printer"></i> {ui.cvPrint}
        </button>
      </div>
      <p className="cv-hint no-print">{ui.cvHint}</p>
      <CvDocument content={content} lang={lang} showPhoto={photo} template={tpl} />
    </div>
  );
}
