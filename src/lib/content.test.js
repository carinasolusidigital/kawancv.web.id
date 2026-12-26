import { buildSetupSql, cvHref, featureOn, mediaKind, parseBackup, readPreview, visitSource, writePreview } from "./content";

test("mediaKind detects pdf, video and image from URL", () => {
  expect(mediaKind("https://x.supabase.co/storage/v1/object/public/media/portfolio/a.PDF")).toBe("pdf");
  expect(mediaKind("/v/demo.mp4?token=1")).toBe("video");
  expect(mediaKind("/v/demo.mov#t=2")).toBe("video");
  expect(mediaKind("/portofolio-img/mtq.png")).toBe("image");
  expect(mediaKind("")).toBe("image");
});

test("preview draft round-trips through localStorage and fills missing keys", () => {
  writePreview({ profile: { name: "Uji" }, template: "sales" });
  const draft = readPreview();
  expect(draft.profile.name).toBe("Uji");
  expect(draft.template).toBe("sales");
  expect(draft.contact.email).toBeTruthy();
});

test("parseBackup validates and merges", () => {
  expect(() => parseBackup("not json")).toThrow("JSON");
  expect(() => parseBackup('{"a":1}')).toThrow("Format");
  const c = parseBackup(JSON.stringify({ profile: { name: "B" }, portfolio: [] }));
  expect(c.profile.name).toBe("B");
  expect(c.theme.accent).toBeTruthy();
});

test("buildSetupSql fills the admin email and rejects unsafe input", async () => {
  global.fetch = vi.fn(() => Promise.resolve({ ok: true, text: () => Promise.resolve("a = '{{ADMIN_EMAIL}}' and '{{ADMIN_EMAIL}}'") }));
  await expect(buildSetupSql("admin@contoh.com")).resolves.toBe("a = 'admin@contoh.com' and 'admin@contoh.com'");
  await expect(buildSetupSql("x'; drop table t;--@a.com")).rejects.toThrow("Email");
  await expect(buildSetupSql("bukan-email")).rejects.toThrow("Email");
});

test("mergeContent: old rows get new lists empty (no demo leak) and new sections appended", async () => {
  const { mergeContent } = await import("./content");
  const old = mergeContent({ profile: { name: "Lama" }, portfolio: [], contact: { email: "a@b.co" }, sections: [{ id: "contact", visible: false }] });
  expect(old.certificates).toEqual([]);
  expect(old.contact.socials).toEqual([]);
  expect(old.sections[0]).toEqual({ id: "contact", visible: false });
  expect(old.sections.map((s) => s.id)).toContain("testimonials");
  expect(mergeContent(null).certificates.length).toBeGreaterThan(0); // fresh install keeps demo
});

test("localize overlays English only when bilingual is on, falling back to Indonesian", async () => {
  const { localize } = await import("./content");
  const c = {
    settings: { bilingual: true },
    profile: { name: "A", about: "Tentang", en: { about: "About", role: " " } , role: "Peran"},
    experience: [{ title: "Staf", tasks: ["Tugas"], en: { title: "Staff", tasks: ["", ""] } }],
    tools: ["X"],
    toolsEn: [],
  };
  const en = localize(c, "en");
  expect(en.profile.about).toBe("About");
  expect(en.profile.role).toBe("Peran");
  expect(en.experience[0].title).toBe("Staff");
  expect(en.experience[0].tasks).toEqual(["Tugas"]);
  expect(en.experience[0].en).toBeUndefined();
  expect(localize({ ...c, settings: { bilingual: false } }, "en").profile.about).toBe("Tentang");
});

test("cvHref: built-in page, uploaded PDF, or nothing", () => {
  expect(cvHref({}, "id")).toBe("/cv");
  expect(cvHref({ cvSource: "builtin" }, "en")).toBe("/cv?lang=en");
  expect(cvHref({ cvSource: "upload", cvFile: "https://x.supabase.co/cv/a.pdf" }, "en")).toBe("https://x.supabase.co/cv/a.pdf");
  expect(cvHref({ cvSource: "upload", cvFile: "https://x/a.pdf", cvFileEn: "https://x/en.pdf" }, "en")).toBe("https://x/en.pdf");
  expect(cvHref({ cvSource: "upload", cvFile: "" })).toBeNull();
  expect(cvHref({ cvSource: "upload", cvFile: "javascript:alert(1)" })).toBeNull();
});

test("visit source is the referring host, or langsung for none or the site itself", () => {
  expect(visitSource("https://www.linkedin.com/feed/", "andi.kawancv.web.id")).toBe("linkedin.com");
  expect(visitSource("", "andi.kawancv.web.id")).toBe("langsung");
  expect(visitSource("https://andi.kawancv.web.id/cv", "andi.kawancv.web.id")).toBe("langsung");
  expect(visitSource("https://kawancv.web.id/andi/cv", "kawancv.web.id", "/andi")).toBe("langsung");
  expect(visitSource("https://kawancv.web.id/", "kawancv.web.id", "/andi")).toBe("kawancv.web.id"); // landing gallery
  expect(visitSource("https://kawancv.web.id/andika", "kawancv.web.id", "/andi")).toBe("kawancv.web.id");
});

test("featureOn: released for all, testers and admins only while testing, unknown keys stay on", () => {
  const flags = { a: "all", t: "testers", o: "off" };
  const as = (role) => ({ role, flags });
  expect(featureOn("a", as(""))).toBe(true);
  expect(featureOn("t", as(""))).toBe(false);
  expect(featureOn("t", as("tester"))).toBe(true);
  expect(featureOn("t", as("operator"))).toBe(true);
  expect(featureOn("o", as("tester"))).toBe(false);
  expect(featureOn("missing", as(""))).toBe(true);
  expect(featureOn(undefined, as(""))).toBe(true);
});

import { applyLook } from "./content";
import defaultContent from "../data/defaultContent";

test("v40 applyLook: owner fonts loaded once from Google Fonts, colours that are not hex fall back to the template's", () => {
  document.head.querySelectorAll("link[id^=font-]").forEach((l) => l.remove());
  const content = { ...defaultContent, template: "writer", theme: { accent: "url(https://x.test/t.png)", accent2: "#be123c", sidebar: "#1c1917", font: "playfair", bodyFont: "inter" } };
  applyLook(content);
  applyLook(content);
  const root = document.documentElement.style;
  expect(root.getPropertyValue("--accent")).toBe("#b45309"); // writer's default, not the url
  expect(root.getPropertyValue("--accent-2")).toBe("#be123c");
  expect(root.getPropertyValue("--font-heading")).toContain("Playfair Display");
  expect(root.getPropertyValue("--font-body")).toContain("Inter");
  const links = [...document.head.querySelectorAll("link[id^=font-]")].map((l) => l.href);
  expect(links).toEqual(["https://fonts.googleapis.com/css2?family=Playfair+Display:wght@500;600;700;800&display=swap", "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap"]);
  applyLook({ ...content, theme: { ...content.theme, font: undefined, bodyFont: undefined } });
  expect(document.head.querySelectorAll("link[id^=font-]").length).toBe(2); // template fonts come with index.html
});

test("hex6 and contrast", async () => {
  const { contrast, hex6 } = await import("./content");
  expect(hex6("#ABC")).toBe("#aabbcc");
  expect(hex6("red")).toBe("#000000");
  expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 0);
  expect(contrast("#2563eb", "#ffffff")).toBeCloseTo(5.17, 1);
});
