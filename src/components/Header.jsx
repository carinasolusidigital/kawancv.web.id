import React, { useEffect, useState } from "react";

import { AVATAR as Foto, siteHome } from "../lib/content";
import { getSocial, safeUrl } from "../data/socials";
import { anchors } from "./Home";

const navMeta = {
  about: "bi-person",
  skills: "bi-code-slash",
  education: "bi-book",
  experience: "bi-briefcase",
  portfolio: "bi-grid",
  contact: "bi-envelope",
};

function Header({ content, template, ui, lang, onLang }) {
  const { profile, contact } = content;
  const L = template.labels;
  const isTop = template.layout === "top";
  const icons = template.layout === "sidebar" || template.layout === "dock"; // top and panel menus are text only
  const [isNavOpen, setIsNavOpen] = useState(false);
  const [active, setActive] = useState("#hero");
  const [scrolled, setScrolled] = useState(false);

  // Main sections only (minor ones like testimonials stay off the menu), in the user's order.
  const links = [
    { href: "#hero", icon: "bi-house", label: ui.home },
    ...content.sections
      .filter((s) => s.visible && navMeta[s.id] && (!Array.isArray(content[s.id]) || content[s.id].length))
      .map((s) => ({ href: "#" + anchors[s.id], icon: navMeta[s.id], label: L[s.id] })),
  ];
  const linkKey = links.map((l) => l.href).join();

  useEffect(() => {
    document.body.classList.toggle("mobile-nav-active", isNavOpen && !isTop);
  }, [isNavOpen, isTop]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 200);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Scroll-spy: highlight the section currently in the middle of the viewport.
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => e.isIntersecting && setActive("#" + e.target.id)),
      { rootMargin: "-45% 0px -50% 0px" }
    );
    linkKey.split(",").forEach((id) => {
      const node = document.querySelector(id);
      if (node) io.observe(node);
    });
    return () => io.disconnect();
  }, [linkKey]);

  const navItems = (
    <>
      {links.map((l) => (
        <li key={l.href}>
          <a
            href={l.href}
            className={`nav-link ${active === l.href ? "active" : ""}`}
            onClick={() => {
              setActive(l.href);
              setIsNavOpen(false);
            }}
          >
            {icons && <i className={`bi ${l.icon}`} aria-hidden="true"></i>} <span>{l.label}</span>
          </a>
        </li>
      ))}
      {content.settings.bilingual && (
        <li className="lang-switch-item">
          <div className="lang-switch" role="group" aria-label="Bahasa / Language">
            {["id", "en"].map((l) => (
              <button key={l} type="button" className={lang === l ? "active" : ""} onClick={() => { onLang(l); setIsNavOpen(false); }}>
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        </li>
      )}
      {safeUrl(contact.blog) && (
        <li>
          <a href={safeUrl(contact.blog)} target="_blank" rel="noopener noreferrer" className="nav-link">
            {icons && <i className="bi bi-globe" aria-hidden="true"></i>} <span>Blog</span>
            <i className="bi bi-box-arrow-up-right nav-ext"></i>
          </a>
        </li>
      )}
    </>
  );

  const toggle = (
    <button
      type="button"
      className={`mobile-nav-toggle ${isTop ? "d-lg-none" : "d-xl-none"}`}
      aria-label={isNavOpen ? ui.closeMenu : ui.openMenu}
      aria-expanded={isNavOpen}
      onClick={() => setIsNavOpen(!isNavOpen)}
    >
      <i className={`bi ${isNavOpen ? "bi-x" : "bi-list"}`}></i>
    </button>
  );

  const backToTop = (
    <a
      href="#hero"
      aria-label={ui.backToTop}
      className={`back-to-top d-flex align-items-center justify-content-center ${scrolled ? "active" : ""}`}
    >
      <i className="bi bi-arrow-up-short"></i>
    </a>
  );

  // Dock: one floating bar at the bottom holds every link (Home included), so no menu button or back-to-top.
  if (template.layout === "dock") {
    return (
      <nav className="dock" aria-label="Navigasi utama">
        <ul>{navItems}</ul>
      </nav>
    );
  }

  // Panel: the hero is the fixed left half (Home.jsx); the menu is a row of tabs over the scrolling right half.
  if (template.layout === "panel") {
    return (
      <>
        {/* No wrapping div: position sticky only holds inside its parent, which here is the whole page. */}
        <header className="panelnav">
          <nav aria-label="Navigasi utama">
            <ul>{navItems}</ul>
          </nav>
        </header>
        {backToTop}
      </>
    );
  }

  // Bento: a floating glass pill at the top (initials + text links); the hero below is a grid of tiles (Home.jsx).
  if (template.layout === "bento") {
    const initials = profile.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
    return (
      <>
        <header className="bentonav">
          <a href="#hero" className="bentonav-brand" aria-label={ui.home}>{initials}</a>
          <nav aria-label="Navigasi utama">
            <ul>{navItems}</ul>
          </nav>
        </header>
        {backToTop}
      </>
    );
  }

  // Editorial: a newspaper masthead (date line, the name as the paper's title) and a sticky row of section links.
  if (template.layout === "editorial") {
    const date = new Date().toLocaleDateString(lang === "en" ? "en-GB" : "id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    return (
      <>
        <header className="masthead">
          <div className="container">
            <p className="masthead-line"><span>{date}</span><span>{profile.role}</span></p>
            <a href="#hero" className="masthead-name">{profile.name}</a>
          </div>
        </header>
        {/* A sibling, not inside the masthead: sticky only holds inside its parent. */}
        <nav className="masthead-nav" aria-label="Navigasi utama">
          <ul className="container">{navItems}</ul>
        </nav>
        {backToTop}
      </>
    );
  }

  if (isTop) {
    return (
      <div>
        <header className={`topnav ${scrolled ? "is-scrolled" : ""} ${isNavOpen ? "is-open" : ""}`}>
          <div className="container topnav-inner">
            <a href="#hero" className="topnav-brand">
              <img src={profile.photo || Foto} alt="" />
              <span>{profile.name}</span>
            </a>
            <nav aria-label="Navigasi utama">
              <ul>{navItems}</ul>
            </nav>
            {toggle}
          </div>
        </header>
        {backToTop}
      </div>
    );
  }

  return (
    <div>
      {toggle}
      {isNavOpen && (
        <div className="nav-backdrop d-xl-none" onClick={() => setIsNavOpen(false)}></div>
      )}
      <header id="header">
        <div className="d-flex flex-column h-100">
          <div className="profile">
            <img src={profile.photo || Foto} alt={profile.name} className="img-fluid rounded-circle" />
            <h1 className="text-light">
              <a href={siteHome()}>{profile.name}</a>
            </h1>
            <p className="profile-role">{profile.role}</p>
            <div className="social-links">
              {(contact.socials || []).filter((s) => safeUrl(s.url)).map((s, i) => (
                <a key={i} href={safeUrl(s.url)} target="_blank" rel="noopener noreferrer" aria-label={getSocial(s.platform).label}>
                  <i className={`bi ${getSocial(s.platform).icon}`}></i>
                </a>
              ))}
            </div>
          </div>

          <nav id="navbar" className="nav-menu navbar">
            <ul>{navItems}</ul>
          </nav>
        </div>
      </header>
      {backToTop}
    </div>
  );
}

export default Header;
