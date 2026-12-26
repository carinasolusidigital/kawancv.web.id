import React, { useEffect, useState } from "react";
import { Button, Form } from "react-bootstrap";
import { HEX, contrast, loadFont } from "../../lib/content";
import { FONT_CHOICES, fonts, getTemplate, lookFonts, resolveTemplate } from "../../data/templates";
import { presetGroups, themePresets } from "./config";
import { FieldGroup, Panel } from "./ui";
import ThemeMockup from "./ThemeMockup";

// v40: colours and fonts of the template in use. They are kept per template (content.themes, see withTemplate),
// so every template the owner tries keeps its own look.
export default function LookSettings({ content, set }) {
  const [group, setGroup] = useState("all");
  const tpl = getTemplate(content.template);
  const theme = content.theme;
  const f = lookFonts(theme, tpl);
  const setTheme = (patch) => set("theme", { ...theme, ...patch });
  const pick = (p) => setTheme({ accent: p.accent, accent2: p.accent2, sidebar: p.sidebar });
  const same = (p) => p.accent === theme.accent && p.accent2 === theme.accent2 && p.sidebar === theme.sidebar;
  const presets = [{ name: "Bawaan templat", group: "all", ...tpl.theme }, ...themePresets];
  const shown = presets.filter((p) => group === "all" || p.group === group);
  const activeName = presets.find(same)?.name; // one tick, even when a palette equals the template's colours
  // Text on these colours is white (buttons, sidebar, hero). Thresholds sit below every built-in palette.
  const light = (v, min) => HEX.test(v || "") && contrast(v, "#ffffff") < min;
  const warnings = [
    light(theme.accent, 2.4) && "Warna utama terlalu terang: teks putih di tombol dan tautan di latar putih sulit dibaca.",
    light(theme.sidebar, 4.5) && "Warna latar gelap terlalu terang: teks putih di bilah sisi dan bagian pembuka sulit dibaca.",
  ].filter(Boolean);

  useEffect(() => {
    loadFont(f.heading);
    loadFont(f.body);
  }, [f.heading, f.body]);

  const fontOptions = (heading) =>
    ["Sans", "Serif"].map((kind) => (
      <optgroup key={kind} label={kind}>
        {FONT_CHOICES.filter((x) => x.kind === kind && (heading || !x.headingOnly)).map((x) => (
          <option key={x.key} value={x.key}>{x.label}</option>
        ))}
      </optgroup>
    ));
  const tplFont = FONT_CHOICES.find((x) => x.key === tpl.font).label;

  return (
    <>
      <p className="small text-muted mb-3">
        <i className="bi bi-info-circle me-1" aria-hidden="true"></i>
        Pengaturan ini untuk templat <strong>{tpl.name}</strong>. Templat lain menyimpan warna dan hurufnya sendiri, jadi berganti templat tidak menghapus pilihan Anda.
      </p>
      <Panel title="Palet warna" desc={`${presets.length} kombinasi warna siap pakai, termasuk warna bawaan templat.`}>
        <div className="list-toolbar">
          <div className="segmented">
            {presetGroups.map((g) => (
              <button key={g.value} type="button" className={group === g.value ? "active" : ""} onClick={() => setGroup(g.value)}>
                {g.label}
              </button>
            ))}
          </div>
          <Button
            variant="light"
            size="sm"
            onClick={() => {
              const others = shown.filter((p) => !same(p)); // from the group on screen
              const pool = others.length ? others : themePresets.filter((p) => !same(p));
              pick(pool[Math.floor(Math.random() * pool.length)]);
            }}
          >
            <i className="bi bi-shuffle"></i> Acak
          </Button>
        </div>
        <div className="preset-grid">
          {shown.map((p) => (
            <button key={p.name} type="button" className={`preset ${p.name === activeName ? "active" : ""}`} aria-pressed={p.name === activeName} onClick={() => pick(p)}>
              <span className="preset-swatch">
                <span style={{ background: p.sidebar }}></span>
                <span style={{ background: p.accent }}></span>
                <span style={{ background: p.accent2 }}></span>
              </span>
              {p.name}
              {p.name === activeName && <i className="bi bi-check-circle-fill"></i>}
            </button>
          ))}
        </div>
      </Panel>
      <Panel title="Warna kustom" desc="Pratinjau di bawah berubah langsung.">
        <FieldGroup
          value={theme}
          onChange={(v) => set("theme", v)}
          fields={[
            { key: "accent", label: "Warna utama (primary)", type: "color", half: true, hint: "Tombol, tautan, dan menu aktif." },
            { key: "accent2", label: "Warna kedua (secondary)", type: "color", half: true, hint: "Gradasi dan aksen pendamping." },
            { key: "sidebar", label: "Warna latar gelap", type: "color", half: true, hint: "Bilah sisi, navigasi, dan bagian pembuka." },
          ]}
        />
        {warnings.map((w) => (
          <p key={w} className="small text-warning-emphasis mb-2" role="status">
            <i className="bi bi-exclamation-triangle me-1" aria-hidden="true"></i>
            {w}
          </p>
        ))}
        <ThemeMockup theme={{ ...theme, ...Object.fromEntries(["accent", "accent2", "sidebar"].map((k) => [k, HEX.test(theme[k] || "") ? theme[k] : tpl.theme[k]])) }} profile={content.profile} template={{ ...resolveTemplate(content), font: f.heading }} />
        <Button variant="link" className="px-0 mt-2" disabled={same(tpl.theme)} onClick={() => pick(tpl.theme)}>
          <i className="bi bi-arrow-counterclockwise"></i> Kembalikan warna bawaan templat
        </Button>
      </Panel>
      <Panel title="Jenis huruf" desc="Semua huruf gratis dan open-source (SIL Open Font License) dari Google Fonts, boleh dipakai untuk keperluan komersial.">
        <div className="row g-3">
          <Form.Group className="col-sm-6" controlId="font-heading">
            <Form.Label>Huruf judul</Form.Label>
            <Form.Select value={fonts[theme.font] ? theme.font : ""} onChange={(e) => setTheme({ font: e.target.value || undefined })}>
              <option value="">Bawaan templat ({tplFont})</option>
              {fontOptions(true)}
            </Form.Select>
          </Form.Group>
          <Form.Group className="col-sm-6" controlId="font-body">
            <Form.Label>Huruf isi</Form.Label>
            <Form.Select value={f.body === "sans" && !theme.bodyFont ? "" : f.body} onChange={(e) => setTheme({ bodyFont: e.target.value || undefined })}>
              <option value="">Bawaan (Plus Jakarta Sans)</option>
              {fontOptions(false)}
            </Form.Select>
          </Form.Group>
        </div>
        <div className="font-sample mt-3" aria-label="Contoh huruf">
          <strong style={{ fontFamily: fonts[f.heading] }}>{content.profile.name || "Nama Anda"}</strong>
          <p style={{ fontFamily: fonts[f.body] }}>
            Contoh paragraf dengan huruf isi. Pengunjung membaca bio, pengalaman, dan portofolio Anda dengan huruf ini. 0123456789
          </p>
        </div>
        <Button variant="link" className="px-0 mt-1" disabled={!theme.font && !theme.bodyFont} onClick={() => setTheme({ font: undefined, bodyFont: undefined })}>
          <i className="bi bi-arrow-counterclockwise"></i> Kembalikan huruf bawaan templat
        </Button>
      </Panel>
    </>
  );
}
