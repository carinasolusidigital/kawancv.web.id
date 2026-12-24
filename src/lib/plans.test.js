import fs from "fs";
import templates from "../data/templates";
import { cvTemplates } from "../components/CvPage";
import { AGENCY_SITES, INSTITUTION_SITES, FREE_CV_TEMPLATES, FREE_TEMPLATES, PERIOD_LABEL, DEFAULT_PLANS, TRIAL_FEATURES, catalogFrom, covers, featureLines, planBase, featuresOf, isForever, paymentLabel, periodOf, VIDEO_EXT, isPro, isVideo, violations } from "./plans";

const sql = fs.readFileSync("supabase/saas/schema.sql", "utf8"); // vitest runs from the repo root
const sqlArray = (fn) => {
  const m = sql.match(new RegExp(`${fn}\\(\\) returns text\\[\\]\\s*language sql immutable as \\$\\$ select array\\[([^\\]]*)\\]`));
  return m[1].split(",").map((x) => x.trim().replace(/'/g, ""));
};

test("free lists in plans.js match the SQL that enforces them, and name real templates", () => {
  expect(sqlArray("cvcms_free_templates")).toEqual(FREE_TEMPLATES);
  expect(sqlArray("cvcms_free_cv_templates")).toEqual(FREE_CV_TEMPLATES);
  expect(sql).toContain(`'\\.(${VIDEO_EXT})([?#].*)?$'`);
  // cvcms_trial_features(): the scalar keys, in the same order, with the same values as TRIAL_FEATURES
  const body = sql.match(/cvcms_trial_features\(\) returns jsonb\s*language sql immutable as \$\$([\s\S]*?)\$\$/)[1];
  const pairs = [...body.matchAll(/'(\w+)', ('?)(\w+)\2(?=[,)])/g)].map(([, k, q, v]) => [k, q ? v : v === "true" ? true : v === "false" ? false : Number(v)]);
  expect(Object.fromEntries(pairs)).toEqual(Object.fromEntries(Object.entries(TRIAL_FEATURES).filter(([k]) => !k.endsWith("templates"))));
  FREE_TEMPLATES.forEach((id) => expect(templates.some((t) => t.id === id)).toBe(true));
  FREE_CV_TEMPLATES.forEach((id) => expect(cvTemplates.some((t) => t.id === id)).toBe(true));
});

test("agency site limit and payment periods match the SQL", () => {
  expect(sql).toContain(`then ${INSTITUTION_SITES} else ${AGENCY_SITES} end`);
  const periods = sql.match(/payments_period_check check \(period in \(([^)]*)\)\)/)[1].split(",").map((x) => x.trim().replace(/'/g, ""));
  expect(periods).toEqual(Object.keys(PERIOD_LABEL));
  ["pro", "agency", "institution"].forEach((k) => ["once", "month", "year"].forEach((d) => expect(periods).toContain(periodOf(k, d))));
});

test("isPro", () => {
  const later = new Date(Date.now() + 864e5).toISOString();
  const before = new Date(Date.now() - 1000).toISOString();
  expect(isPro({ plan: "free" })).toBe(false);
  expect(isPro({ plan: "pro", pro_until: later })).toBe(true);
  expect(isPro({ plan: "pro", pro_until: before })).toBe(false);
  expect(isPro({ plan: "pro", pro_until: null })).toBe(true); // operator, no end
  expect(isPro(null)).toBe(false);
  expect(isPro({})).toBe(false); // missing plan is never Pro
});

test("plan catalog seeds in the SQL match the JS defaults; rows override them", () => {
  const list = catalogFrom([]);
  expect(list.map((x) => x.id)).toEqual(["trial", "pro", "agency", "institution"]);
  expect(sql).toContain("('trial', 'trial', 'Masa coba', 'Gratis 30 hari untuk mencoba.', 0, null, 0, public.cvcms_trial_features())");
  for (const [id, d] of Object.entries(DEFAULT_PLANS).filter(([id]) => id !== "trial")) {
    expect(sql).toContain(`('${id}', '${d.kind}', '${d.name}', '${d.description}', ${d.price}, ${d.max_sites ?? "null"}, ${d.sort})`);
  }
  const c = catalogFrom([
    { id: "pro", name: "Premium", description: "", price: 399000, sort: 1 },
    { id: "agensi-besar", kind: "agency", name: "Agensi Besar", price: 2900000, max_sites: 25, active: false, sort: 2 },
    { id: "lama", name: "Lama", price_year: 249000, sort: 3 }, // row from before v15
  ]);
  expect(c.map((x) => [x.id, x.kind, x.max_sites, x.active, x.price])).toEqual([
    ["pro", "pro", null, true, 399000], ["agensi-besar", "agency", 25, false, 2900000], ["lama", "pro", null, true, 249000],
  ]);
  expect(paymentLabel({ period: "once" }, c)).toBe("Premium selamanya");
  expect(paymentLabel({ period: "year" }, c)).toBe("Premium 1 tahun"); // order from before v15
  expect(paymentLabel({ plan: "agensi-besar", period: "agency-once" }, c)).toBe("Agensi Besar selamanya");
  expect(paymentLabel({ period: "institution-year" }, c)).toBe("Institusi 1 tahun"); // package not in the list
});

test("isForever: no end date, or the 9999-12-31 of a lifetime Agency", () => {
  expect(isForever(null)).toBe(true);
  expect(isForever("9999-12-31T00:00:00+00:00")).toBe(true);
  expect(isForever("2027-01-01T00:00:00Z")).toBe(false);
});

test("violations: what the content uses that the package doesn't include", () => {
  expect(violations({ template: "developer", settings: { cvTemplate: "ats" }, portfolio: [1, 2] })).toEqual([]); // trial
  expect(violations({ template: "legal", settings: { cvTemplate: "ats", cvSource: "upload", bilingual: true }, portfolio: Array(7).fill(0) }))
    .toEqual(["templat situs ini", "CV PDF unggahan", "lebih dari 6 item portofolio", "dua bahasa"]);
  expect(violations({ portfolio: [{ file: "https://x/a.jpg" }, { file: "https://x/b.MP4?v=1" }] })).toEqual(["video di portofolio"]);
  expect(violations({ template: "legal", settings: { cvSource: "upload", bilingual: true }, portfolio: Array(50).fill({ file: "a.mp4" }) }, DEFAULT_PLANS.pro.features)).toEqual([]);
  const narrow = { templates: ["developer"], cv_templates: ["modern"], portfolio: 1 }; // the rest falls back to the trial
  expect(violations({ template: "marketing", settings: { cvTemplate: "ats" }, portfolio: [1, 2] }, narrow))
    .toEqual(["templat situs ini", "templat CV ini", "lebih dari 1 item portofolio"]);
  expect(featuresOf(narrow).video).toBe(false);
  expect([isVideo("a.webm"), isVideo("a.mp4.jpg"), isVideo()]).toEqual([true, false, false]);
});

test("featureLines describes a package", () => {
  expect(featureLines(TRIAL_FEATURES, { templates: 22, cvTemplates: 9 })).toEqual([
    "6 templat situs & 3 templat CV", "6 item portofolio", "Penyimpanan 50 MB", "Asisten AI 5 kali per bulan", "Riwayat 5 versi", "Statistik pengunjung 7 hari",
  ]);
  const a = featureLines(DEFAULT_PLANS.agency.features, { sites: 10, templates: 22, cvTemplates: 9 });
  expect(a).toContain("Hingga 10 situs dalam satu akun");
  expect(a).toContain("Semua 22 templat situs & 9 templat CV"); // counts as passed in
  expect(a).toContain("Penyimpanan 5 GB");
  expect(a).toContain("Statistik pengunjung 1 tahun");
  expect(a).toContain("Buat banyak situs sekaligus dari CSV");
});

test("a card lists only what it adds to the package it covers", () => {
  const list = catalogFrom();
  const [trial, pro, agency, institution] = ["trial", "pro", "agency", "institution"].map((id) => list.find((p) => p.id === id));
  expect(planBase(list, trial)).toBe(null);
  expect(planBase(list, pro)).toBe(trial);
  expect(planBase(list, agency)).toBe(pro);
  expect(planBase(list, institution)).toBe(agency);
  const plus = (p, b) => featureLines(p.features, { sites: p.max_sites, templates: 22, cvTemplates: 9 }, { features: b.features, sites: b.max_sites });
  expect(plus(agency, pro)).toEqual(["Hingga 10 situs dalam satu akun", "Undang pemilik situs sebagai editor", "Penyimpanan 5 GB", "Buat banyak situs sekaligus dari CSV"]);
  expect(plus(institution, agency)).toEqual(["Hingga 300 situs dalam satu akun"]);
  expect(plus(pro, trial)).toEqual(featureLines(pro.features, { templates: 22, cvTemplates: 9 })); // differs from the trial in every line
  // a cheaper package with less storage than Pro does not claim "Semua di Pro"
  const lite = { ...pro, id: "lite", features: { ...pro.features, storage_mb: 512 } };
  expect(planBase([trial, pro, lite], lite)).toBe(trial);
  expect(covers({ ai_quota: 100, ai_per: "month" }, { ai_quota: 5, ai_per: "day" })).toBe(false); // 100/month < 150/month
});
