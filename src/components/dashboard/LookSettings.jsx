import React, { useEffect, useState } from "react";
import { Button, Form } from "react-bootstrap";
import { loadFont } from "../../lib/content";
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
              const others = themePresets.filter((p) => !same(p));
              pick(others[Math.floor(Math.random() * others.length)]);
            }}
          >
            <i className="bi bi-shuffle"></i> Acak
          </Button>
        </div>
        <div className="preset-grid">
          {presets.filter((p) => group === "all" || p.group === group).map((p) => (
            <button key={p.name} type="button" className={`preset ${same(p) ? "active" : ""}`} aria-pressed={same(p)} onClick={() => pick(p)}>
              <span className="preset-swatch">
                <span style={{ background: p.sidebar }}></span>
                <span style={{ background: p.accent }}></span>
                <span style={{ background: p.accent2 }}></span>
              </span>
              {p.name}
              {same(p) && <i className="bi bi-check-circle-fill"></i>}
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
        <ThemeMockup theme={theme} profile={content.profile} template={{ ...resolveTemplate(content), font: f.heading }} />
        <Button variant="link" className="px-0 mt-2" onClick={() => pick(tpl.theme)}>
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
