import React from "react";
import { AVATAR as Foto } from "../../lib/content";
import { fonts, getTemplate, heroBgCss } from "../../data/templates";

export default function ThemeMockup({ theme, profile, template = getTemplate() }) {
  const top = template.layout === "top";
  const light = template.hero === "light";
  const split = template.hero === "split";
  const heroBg = heroBgCss(template.heroBg, template.heroDim, light ? "#f8fafc" : theme.sidebar) || (light
    ? `radial-gradient(circle at 85% 15%, ${theme.accent}26, transparent 50%), radial-gradient(circle at 10% 90%, ${theme.accent2}22, transparent 45%), #f8fafc`
    : template.hero === "gradient" || split
      ? `radial-gradient(circle at 20% 25%, ${theme.accent}aa, transparent 50%), radial-gradient(circle at 85% 30%, ${theme.accent2}88, transparent 45%), ${theme.sidebar}`
      : `radial-gradient(circle at 85% 20%, ${theme.accent}66, transparent 50%), ${theme.sidebar}`);
  const center = top && !split;
  return (
    <div className={`mockup ${top ? "is-top" : ""}`} style={{ fontFamily: fonts[template.font] }}>
      {top && (
        <div className="mockup-topbar" style={{ background: light ? "#fff" : theme.sidebar, borderBottom: light ? "1px solid #e2e8f0" : 0 }}>
          <span className="mockup-avatar sm"><img src={profile.photo || Foto} alt="" /></span>
          <span className="mockup-dots">
            <span style={{ background: theme.accent }}></span><span></span><span></span>
          </span>
        </div>
      )}
      {!top && (
      <div className="mockup-side" style={{ background: theme.sidebar }}>
        <span className="mockup-avatar" style={{ boxShadow: `0 0 0 3px ${theme.accent}55` }}>
          <img src={profile.photo || Foto} alt="" />
        </span>
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className="mockup-line" style={n === 1 ? { background: theme.accent } : null}></span>
        ))}
      </div>
      )}
      <div className={`mockup-hero ${split ? "is-split" : ""}`} style={{ background: heroBg, color: light ? "#0f172a" : "#fff" }}>
        <div className="mockup-hero-text" style={{ textAlign: center ? "center" : "left", alignItems: center ? "center" : "flex-start" }}>
        <small style={{ color: light ? theme.accent : theme.accent2 }}>{template.eyebrow.toUpperCase()}</small>
        <strong>{profile.name}</strong>
        <span
          className="mockup-role"
          style={{ backgroundImage: `linear-gradient(90deg, ${theme.accent}, ${theme.accent2})` }}
        >
          {profile.roles[0] || profile.role}
        </span>
        <span className="mockup-btn" style={{ background: theme.accent, color: "#fff", borderRadius: Math.min(template.radius, 20) }}>{template.cta}</span>
        </div>
        {split && (
          <span
            className="mockup-photo"
            style={{ boxShadow: `0 0 0 3px ${theme.accent}`, borderRadius: template.radius === 0 ? 0 : "50%" }}
          >
            <img src={profile.photo || Foto} alt="" />
          </span>
        )}
      </div>
    </div>
  );
}
