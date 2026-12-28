import Typed from "typed.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "react-bootstrap";
import { AVATAR, cvHref, mediaKind, submitMessage, trackEvent } from "../lib/content";
import { isSaas } from "../lib/edition";
import SiteBadge from "./SiteBadge";
import { heroBgCss, heroSettings } from "../data/templates";
import { getSocial, safeUrl } from "../data/socials";
import { levelPercent } from "../data/i18n";

// Section id -> DOM anchor id (older anchors kept so existing links keep working).
export const anchors = {
  about: "about",
  skills: "skills",
  education: "pendidikan",
  experience: "resume",
  portfolio: "portfolio",
  certificates: "certificates",
  awards: "awards",
  languages: "languages",
  testimonials: "testimonials",
  contact: "contact",
};

const catKey = (c = "") => c.trim().toLowerCase();
const catLabel = (c = "") => c.trim().charAt(0).toUpperCase() + c.trim().slice(1);
const kindLabel = { video: "Video", pdf: "PDF" };

function Thumb({ project }) {
  const kind = mediaKind(project.file);
  if (project.cover || kind === "image") {
    return <img src={project.cover || project.file} alt={project.title} loading="lazy" />;
  }
  if (kind === "video") {
    return <video src={project.file + "#t=0.5"} muted playsInline preload="metadata" />;
  }
  return (
    <span className="project-pdf">
      <i className="bi bi-file-earmark-pdf"></i>
    </span>
  );
}

function ProjectCard({ project, onOpen, ui }) {
  const kind = mediaKind(project.file);
  return (
    <article className="project-card">
      <button type="button" className="project-thumb" onClick={() => onOpen(project)} aria-label={`${ui.view} ${project.title}`}>
        <Thumb project={project} />
        {kindLabel[kind] && <span className="project-kind">{kindLabel[kind]}</span>}
        <span className="project-zoom">
          <i className={`bi ${kind === "video" ? "bi-play-circle" : kind === "pdf" ? "bi-eye" : "bi-arrows-fullscreen"}`}></i>
        </span>
      </button>
      <div className="project-body">
        <div className="project-meta">
          {project.category && <span className="badge-soft">{catLabel(project.category)}</span>}
          <span>{project.year}</span>
        </div>
        <h3>{project.title}</h3>
        <p>{project.tech}</p>
        {safeUrl(project.link) && (
          <a href={safeUrl(project.link)} target="_blank" rel="noopener noreferrer" className="project-link">
            {ui.visit} <i className="bi bi-arrow-up-right"></i>
          </a>
        )}
      </div>
    </article>
  );
}

// The file comes from the site's content (JSON its owner controls): http(s) or a path on this site only,
// so a "javascript:…pdf" can't run in the iframe or the link.
const safeFile = (f = "") => (/^\/[^/\\]/.test(f) ? f : safeUrl(f));
function Preview({ project, ui }) {
  const file = safeFile(project.file);
  if (!file) return null;
  const kind = mediaKind(file);
  if (kind === "video") {
    return <video src={file} controls autoPlay playsInline className="w-100 rounded" />;
  }
  if (kind === "pdf") {
    return (
      <>
        <iframe src={file} title={project.title} className="pdf-frame" />
        <a href={file} target="_blank" rel="noopener noreferrer" className="btn-primary-modern mt-3">
          {ui.openPdf} <i className="bi bi-box-arrow-up-right"></i>
        </a>
      </>
    );
  }
  return <img src={file} alt={project.title} className="w-100 rounded" />;
}

function Timeline({ items }) {
  return (
    <div className="timeline">
      {items.map((item, i) => (
        <div className="timeline-item reveal" key={i}>
          <span className="timeline-period">{item.period}</span>
          <h3>{item.title}</h3>
          <p className="timeline-place">{item.place}</p>
          {item.tasks?.length > 0 && (
            <ul>
              {item.tasks.map((t, j) => (
                <li key={j}>{t}</li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}

function ContactForm({ ui }) {
  const [form, setForm] = useState({ name: "", email: "", message: "", website: "" });
  const [state, setState] = useState("idle"); // idle | sending | sent | error | wait
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (form.website) return setState("sent"); // honeypot filled: almost certainly a bot
    setState("sending");
    try {
      await submitMessage(form);
      setForm({ name: "", email: "", message: "", website: "" });
      setState("sent");
    } catch (ex) {
      setState(ex.message === "wait" ? "wait" : "error");
    }
  };

  return (
    <form className="contact-form reveal" onSubmit={submit}>
      <h3>{ui.formTitle}</h3>
      <div className="contact-form-row">
        <label>
          <span>{ui.formName}</span>
          <input required maxLength={100} value={form.name} onChange={set("name")} autoComplete="name" />
        </label>
        <label>
          <span>{ui.formEmail}</span>
          <input required type="email" maxLength={200} value={form.email} onChange={set("email")} autoComplete="email" />
        </label>
      </div>
      <label>
        <span>{ui.formMessage}</span>
        <textarea required maxLength={5000} rows={5} value={form.message} onChange={set("message")} />
      </label>
      <input className="hp-field" tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")} aria-hidden="true" />
      {state === "sent" && <p className="form-note ok"><i className="bi bi-check-circle-fill"></i> {ui.formSent}</p>}
      {state === "error" && <p className="form-note err"><i className="bi bi-exclamation-circle-fill"></i> {ui.formError}</p>}
      {state === "wait" && <p className="form-note err"><i className="bi bi-hourglass-split"></i> {ui.formWait}</p>}
      <button type="submit" className="btn-primary-modern" disabled={state === "sending"}>
        {state === "sending" ? ui.formSending : ui.formSend} <i className="bi bi-send"></i>
      </button>
    </form>
  );
}

function SectionTitle({ children, lead }) {
  return (
    <div className="section-title reveal">
      <h2>{children}</h2>
      {lead && <p>{lead}</p>}
    </div>
  );
}

export default function Home({ content, template, ui, lang }) {
  const L = template.labels;
  const { profile, skills, tools, education, experience, portfolio, contact, settings } = content;
  const [filter, setFilter] = useState("all");
  const [preview, setPreview] = useState(null);
  const el = useRef(null);

  const projects = useMemo(
    () => [...portfolio].sort((a, b) => String(b.year).localeCompare(String(a.year))),
    [portfolio]
  );
  // Filter tabs come from the categories actually used, in first-seen order.
  const filters = useMemo(() => {
    const seen = new Map();
    projects.forEach((p) => p.category && !seen.has(catKey(p.category)) && seen.set(catKey(p.category), catLabel(p.category)));
    return [{ value: "all", label: ui.all }, ...[...seen].map(([value, label]) => ({ value, label }))];
  }, [projects, ui.all]);
  const shown = filter === "all" ? projects : projects.filter((p) => catKey(p.category) === filter);

  // Template-specific hero text wins over the profile's when filled in.
  const hs = heroSettings(content, template.id);
  const ownRoles = (hs.roles || []).filter((r) => r.trim());
  const roles = ownRoles.length ? ownRoles : profile.roles.length ? profile.roles : [profile.role];
  const heroLead = (hs.heroLead || "").trim() || profile.heroLead;
  const heroBg = heroBgCss(template.heroBg, template.heroDim, template.hero === "light" ? "#f8fafc" : "var(--sidebar)");
  const rolesKey = roles.join("|");
  useEffect(() => {
    const typed = new Typed(el.current, {
      strings: rolesKey.split("|"),
      typeSpeed: 60,
      backSpeed: 35,
      backDelay: 1800,
      loop: true,
    });
    return () => typed.destroy();
  }, [rolesKey]);

  // Fade-in sections as they scroll into view (re-run when the visible sections change).
  const sectionKey = content.sections.map((s) => s.id + s.visible).join();
  useEffect(() => {
    const nodes = document.querySelectorAll(".reveal:not(.is-visible)");
    if (!("IntersectionObserver" in window)) {
      nodes.forEach((n) => n.classList.add("is-visible"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("is-visible");
            io.unobserve(e.target);
          }
        }),
      { threshold: 0.12 }
    );
    nodes.forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [sectionKey, lang]);

  const wa = String(contact.whatsapp || "").replace(/\D/g, "");
  const socials = (contact.socials || []).filter((s) => safeUrl(s.url));
  const socialIcons = socials.length > 0 && (
    <div className="social-row">
      {socials.map((s, i) => (
        <a key={i} href={safeUrl(s.url)} target="_blank" rel="noopener noreferrer" aria-label={getSocial(s.platform).label} title={getSocial(s.platform).label}>
          <i className={`bi ${getSocial(s.platform).icon}`}></i>
        </a>
      ))}
    </div>
  );

  const visible = content.sections.filter((s) => s.visible);
  const cvLink = cvHref(settings, lang);
  const cvExternal = cvLink && !cvLink.startsWith("/");
  const firstId = visible[0] ? anchors[visible[0].id] : "contact";

  const renderers = {
    about: () => (
      <>
        <SectionTitle>{L.about}</SectionTitle>
        <div className="row g-4 align-items-center">
          <div className="col-lg-7 reveal">
            <p className="lead-text">{profile.about}</p>
          </div>
          <div className="col-lg-5 reveal">
            <div className="stats">
              {profile.stats.map((s, i) => (
                <div className="stat" key={i}><strong>{s.value}</strong><span>{s.label}</span></div>
              ))}
              <div className="stat"><strong>{projects.length}</strong><span>{ui.projects}</span></div>
            </div>
          </div>
        </div>
      </>
    ),
    skills: () => (
      <>
        <SectionTitle>{L.skills}</SectionTitle>
        <div className="row g-4">
          {skills.map((s, i) => (
            <div className="col-sm-6 col-lg-3 reveal" key={i}>
              <div className="skill-card">
                <i className={`bi ${s.icon || "bi-star"}`}></i>
                <h3>{s.title}</h3>
                <p>{s.desc}</p>
              </div>
            </div>
          ))}
        </div>
        {tools.length > 0 && (
          <>
            <h3 className="subheading reveal">{L.tools}</h3>
            <div className="chips reveal">
              {tools.map((t, i) => (
                <span className="chip" key={i}>{t}</span>
              ))}
            </div>
          </>
        )}
      </>
    ),
    education: () => (
      <>
        <SectionTitle>{L.education}</SectionTitle>
        <Timeline items={education} />
      </>
    ),
    experience: () => (
      <>
        <SectionTitle>{L.experience}</SectionTitle>
        <Timeline items={experience} />
      </>
    ),
    portfolio: () => (
      <>
        <SectionTitle>{L.portfolio}</SectionTitle>
        {filters.length > 2 && (
          <div className="filter-bar" role="tablist">
            {filters.map((f) => (
              <button
                key={f.value}
                type="button"
                role="tab"
                aria-selected={filter === f.value}
                className={`filter-btn ${filter === f.value ? "active" : ""}`}
                onClick={() => setFilter(f.value)}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
        <div className="project-grid">
          {shown.map((p, i) => (
            <ProjectCard key={p.file + i} project={p} onOpen={setPreview} ui={ui} />
          ))}
        </div>
      </>
    ),
    certificates: () => (
      <>
        <SectionTitle>{L.certificates}</SectionTitle>
        <div className="info-grid">
          {content.certificates.map((c, i) => (
            <div className="info-card reveal" key={i}>
              <span className="info-icon"><i className="bi bi-patch-check"></i></span>
              <div>
                <h3>{c.title}</h3>
                <p>{[c.issuer, c.year].filter(Boolean).join(" · ")}</p>
                {safeUrl(c.link) && (
                  <a href={safeUrl(c.link)} target="_blank" rel="noopener noreferrer" className="project-link">
                    {ui.viewCredential} <i className="bi bi-arrow-up-right"></i>
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      </>
    ),
    awards: () => (
      <>
        <SectionTitle>{L.awards}</SectionTitle>
        <div className="info-grid">
          {content.awards.map((a, i) => (
            <div className="info-card reveal" key={i}>
              <span className="info-icon gold"><i className="bi bi-trophy"></i></span>
              <div>
                <h3>{a.title}</h3>
                <p>{[a.issuer, a.year].filter(Boolean).join(" · ")}</p>
                {a.desc && <p className="info-desc">{a.desc}</p>}
              </div>
            </div>
          ))}
        </div>
      </>
    ),
    languages: () => (
      <>
        <SectionTitle>{L.languages}</SectionTitle>
        <div className="lang-grid">
          {content.languages.map((l, i) => (
            <div className="lang-item reveal" key={i}>
              <div className="lang-head">
                <strong>{l.name}</strong>
                <span>{ui.levels[l.level] || l.level}</span>
              </div>
              <div className="lang-bar"><span style={{ width: (levelPercent[l.level] || 50) + "%" }}></span></div>
            </div>
          ))}
        </div>
      </>
    ),
    testimonials: () => (
      <>
        <SectionTitle>{L.testimonials}</SectionTitle>
        <div className="quote-grid">
          {content.testimonials.map((t, i) => (
            <figure className="quote-card reveal" key={i}>
              <i className="bi bi-quote quote-mark"></i>
              <blockquote>{t.quote}</blockquote>
              <figcaption>
                {t.photo ? <img src={t.photo} alt="" /> : <span className="quote-initial">{(t.name || "?").charAt(0)}</span>}
                <span>
                  <strong>{t.name}</strong>
                  <small>{t.role}</small>
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      </>
    ),
    contact: () => (
      <>
        <SectionTitle lead={ui.contactLead}>{L.contact}</SectionTitle>
        <div className="row g-4">
          <div className="col-md-4 reveal">
            <div className="contact-card">
              <i className="bi bi-geo-alt"></i>
              <h3>{ui.address}</h3>
              <p>{contact.address}</p>
            </div>
          </div>
          <div className="col-md-4 reveal">
            <a className="contact-card" href={`mailto:${contact.email}`} onClick={() => trackEvent("contact")}>
              <i className="bi bi-envelope"></i>
              <h3>{ui.email}</h3>
              <p>{contact.email}</p>
            </a>
          </div>
          <div className="col-md-4 reveal">
            <a className="contact-card" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" onClick={() => trackEvent("contact")}>
              <i className="bi bi-whatsapp"></i>
              <h3>{ui.whatsapp}</h3>
              <p>+{wa}</p>
            </a>
          </div>
        </div>
        {socials.length > 0 && (
          <div className="social-chips reveal">
            {socials.map((s, i) => (
              <a key={i} href={safeUrl(s.url)} target="_blank" rel="noopener noreferrer">
                <i className={`bi ${getSocial(s.platform).icon}`}></i> {getSocial(s.platform).label}
              </a>
            ))}
          </div>
        )}
        {settings.contactForm && <ContactForm ui={ui} />}
      </>
    ),
  };

  // Lists that are empty render nothing, even if the section is switched on.
  const hasData = (id) => !Array.isArray(content[id]) || content[id].length > 0;

  const actions = (
    <div className="hero-actions">
      <a href={`#${anchors.portfolio}`} className="btn-primary-modern">
        {template.cta} <i className="bi bi-arrow-right"></i>
      </a>
      <a href={`#${anchors.contact}`} className="btn-ghost-modern">
        {ui.contactMe}
      </a>
      {settings.cvButton && cvLink && (
        <a href={cvLink} className="btn-ghost-modern" onClick={() => trackEvent("cv")} {...(cvExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
          <i className="bi bi-download"></i> {ui.downloadCv}
        </a>
      )}
    </div>
  );
  // Bento hero: one tile per fact. Counts only for lists the visitor can open.
  const stats = ["experience", "portfolio"]
    .filter((id) => visible.some((s) => s.id === id) && content[id].length)
    .map((id) => ({ id, n: content[id].length, label: L[id] }));
  const bento = template.layout === "bento";

  return (
    <div>
      <section id="hero" className={`hero ${heroBg ? "has-bg" : ""}`} style={heroBg ? { background: heroBg } : undefined}>
        {bento ? (
          <div className="bento container">
            <div className="tile tile-intro">
              <p className="hero-eyebrow">{template.eyebrow}</p>
              <h1>{profile.name}</h1>
              <p className="hero-lead">{heroLead}</p>
              {actions}
            </div>
            <div className="tile tile-photo">
              <img src={profile.photo || AVATAR} alt={profile.name} />
            </div>
            <div className="tile tile-role">
              <i className="bi bi-stars" aria-hidden="true"></i>
              <p className="hero-role"><span ref={el}></span></p>
            </div>
            {stats.map((t) => (
              <a key={t.id} href={`#${anchors[t.id]}`} className="tile tile-stat">
                <strong>{t.n}</strong>
                <span>{t.label}</span>
              </a>
            ))}
            {socialIcons && <div className="tile tile-social">{socialIcons}</div>}
          </div>
        ) : (
        <div className="hero-container container">
          <div className="hero-text">
            <p className="hero-eyebrow">{template.eyebrow}</p>
            <h1>{profile.name}</h1>
            <p className="hero-role">
              <span ref={el}></span>
            </p>
            <p className="hero-lead">{heroLead}</p>
            {actions}
            {socialIcons}
          </div>
          {(template.hero === "split" || ["dock", "panel", "editorial"].includes(template.layout)) && ( // the new layouts are built around the photo
            <div className="hero-photo">
              <img src={profile.photo || AVATAR} alt={profile.name} />
            </div>
          )}
        </div>
        )}
        <a href={`#${firstId}`} className="hero-scroll" aria-label={ui.scrollDown}>
          <i className="bi bi-chevron-down"></i>
        </a>
      </section>

      <main id="main">
        {visible
          .filter((s) => renderers[s.id] && hasData(s.id))
          .map((s, i) => (
            <section key={s.id} id={anchors[s.id]} className={i % 2 ? "section-bg" : ""}>
              <div className="container">{renderers[s.id]()}</div>
            </section>
          ))}

        <footer className="site-footer">
          © {new Date().getFullYear()} {profile.name}
          {isSaas && <SiteBadge hideBranding={!!settings.hideBranding} brand={content._brand} />}
        </footer>
      </main>

      <Modal show={!!preview} onHide={() => setPreview(null)} size="lg" centered>
        <Modal.Header closeButton closeLabel={ui.close}>
          <Modal.Title className="modal-title-modern">{preview?.title}</Modal.Title>
        </Modal.Header>
        <Modal.Body>{preview && <Preview project={preview} ui={ui} />}</Modal.Body>
      </Modal>
    </div>
  );
}
