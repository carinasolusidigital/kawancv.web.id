import fs from "fs";
import templates from "../data/templates";
import { cvTemplates } from "../components/CvPage";
import { ATS_CV_TEMPLATES, LITE_TEMPLATES, LITE_CV_TEMPLATES, AGENCY_SITES, INSTITUTION_SITES, FREE_CV_TEMPLATES, FREE_TEMPLATES, PERIOD_LABEL, DEFAULT_PLANS, TRIAL_FEATURES, catalogFrom, covers, featureLines, planBase, planCard, featuresOf, isForever, paymentLabel, periodOf, VIDEO_EXT, isPro, isVideo, violations, durationLabel, priceTerm, trialDays, featuredId } from "./plans";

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
  expect(list.map((x) => x.id)).toEqual(["trial", "starter", "lite", "pro", "agency", "institution"]);
  // Agency and Institution as seeded; Lite and Pro as the one-time v25 block leaves them; the base row, Starter and the order as v27 does.
  const D = DEFAULT_PLANS;
  for (const id of ["agency", "institution"]) {
    expect(sql).toContain(`('${id}', '${D[id].kind}', '${D[id].name}', '${D[id].description}', ${D[id].price}, ${D[id].max_sites}, `);
    expect(sql).toContain(`set sort = ${D[id].sort} where id = '${id}'`);
  }
  expect(sql).toContain(`set name = '${D.trial.name}', description = '`);
  expect(sql).toContain(`set description = '${D.trial.description}' where id = 'trial'`); // v31
  expect([D.starter.months, D.lite.months, D.pro.months]).toEqual([3, 6, 12]); // v31
  expect(sql).toContain(`set price = ${D.pro.price}, months = ${D.pro.months}, sort = 2, active = true,\n           description = '`);
  expect(sql).toContain(`set description = '${D.pro.description}'`); // v29: .my.id only
  expect(sql).toContain(`values ('lite', 'pro', '${D.lite.name}', '`);
  expect(sql).toContain(`set description = '${D.lite.description}'`); // v30
  expect(sql).toContain(`values ('starter', 'pro', '${D.starter.name}', '${D.starter.description}', ${D.starter.price}, null, true, ${D.starter.sort},`);
  expect(sql).toContain(`'trial'), public.cvcms_trial_features()), 6)`); // v27 sold it for 6 months; v31 makes it 3
  for (const id of ["lite", "pro"]) expect(sql).toContain(`set sort = ${D[id].sort} where kind = 'pro' and lower(btrim(name)) = '${id}'`);
  expect(D.starter.features).toEqual({ ...D.trial.features, ai_quota: 3, letters: true }); // Starter = the basic features, public; v34: AI 3 vs Trial's 1; v42: + letters
  expect(sql).toContain(`update public.plan_catalog set features = features || '{"letters": true}' where kind <> 'trial';`); // v42: every paid package
  // v34: AI quota per month: Trial 1, Starter 3, Lite 6, Pro 10; the migration sets the same numbers
  expect([D.trial, D.starter, D.lite, D.pro].map((p) => [p.features.ai_quota, p.features.ai_per || "month"])).toEqual([[1, "month"], [3, "month"], [6, "month"], [10, "month"]]);
  for (const [n, q] of [["starter", 3], ["lite", 6], ["pro", 10]]) expect(sql).toContain(`'{"ai_quota": ${q}, "ai_per": "month"}' where kind = 'pro' and lower(btrim(name)) = '${n}'`);
  // v30: Lite = Pro without the own domain, with 20 site templates (all of Starter's) and today's CV templates
  expect(D.lite.features).toEqual({ ...D.pro.features, domain: false, templates: LITE_TEMPLATES, cv_templates: LITE_CV_TEMPLATES, ai_quota: 6 });
  expect(LITE_TEMPLATES).toHaveLength(20);
  expect(D.starter.features.templates.every((t) => LITE_TEMPLATES.includes(t))).toBe(true);
  expect(LITE_TEMPLATES.every((t) => templates.some((x) => x.id === t))).toBe(true);
  expect([...LITE_CV_TEMPLATES].sort()).toEqual(cvTemplates.map((x) => x.id).sort());
  const asSql = (a) => `'${JSON.stringify(a).replace(/,/g, ", ")}'`;
  expect(sql).toContain(`lite constant jsonb := ${asSql(LITE_TEMPLATES)};`);
  const old = LITE_CV_TEMPLATES.filter((t) => !ATS_CV_TEMPLATES.includes(t));
  expect(sql).toContain(`cvs constant jsonb := ${asSql(old)};`); // v30's list, as it ran
  expect(sql).toContain(`old constant jsonb := ${asSql(old)};`); // v43: a package with all of those gets the ATS ones
  expect(sql).toContain(`ats constant jsonb := ${asSql(ATS_CV_TEMPLATES)};`);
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
    "6 templat situs & 3 templat CV", "6 item portofolio", "Penyimpanan 50 MB", "Asisten AI 1 kali per bulan", "Riwayat 5 versi", "Statistik pengunjung 7 hari",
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
  const [trial, starter, lite, pro, agency, institution] = ["trial", "starter", "lite", "pro", "agency", "institution"].map((id) => list.find((p) => p.id === id));
  expect(planBase(list, trial)).toBe(null);
  expect(planBase(list, starter)).toBe(trial);
  expect(planBase(list, lite)).toBe(starter);
  expect(planBase(list, pro)).toBe(lite);
  expect(planBase(list, agency)).toBe(pro);
  expect(planBase(list, institution)).toBe(agency);
  const plus = (p, b) => featureLines(p.features, { sites: p.max_sites, templates: 22, cvTemplates: 9 }, { features: b.features, sites: b.max_sites });
  expect(plus(agency, pro)).toEqual(["Hingga 10 situs dalam satu akun", "Undang pemilik situs sebagai editor", "Penyimpanan 5 GB", "Asisten AI 30 kali per hari", "Buat banyak situs sekaligus dari CSV"]);
  expect(plus(institution, agency)).toEqual(["Hingga 300 situs dalam satu akun"]);
  expect(plus(lite, starter)).toEqual(featureLines(lite.features, { templates: 22, cvTemplates: 9 }).filter((l) => !l.startsWith("Surat lamaran"))); // differs from Starter in every line but cover letters (v42)
  expect(plus(pro, lite)).toEqual(["Semua 22 templat situs & 9 templat CV", "Domain .my.id (namaanda.my.id)", "Asisten AI 10 kali per bulan"]); // v30: Pro unlocks every template; v34: more AI
  // the unpaid base is never a card: Starter lists all its lines, after "tampil publik"; Lite builds on Starter
  const counts = { templates: 22, cvTemplates: 9, root: "kawancv.web.id" };
  expect(planCard(list, starter, counts)).toEqual({ base: null, lines: ["Situs tampil publik di kawancv.web.id/nama", ...featureLines(starter.features, counts)] });
  expect(planCard(list, lite, counts).base).toBe(starter);
  expect(planCard(list, trial, counts)).toEqual({ base: null, lines: ["Situs tampil publik 15 hari di kawancv.web.id/nama", ...featureLines(trial.features, counts)] }); // v28
  expect(planCard(list, pro, { templates: 22, cvTemplates: 9, root: "kawancv.web.id" })).toMatchObject({ base: lite, lines: ["Semua 22 templat situs & 9 templat CV", "Domain .my.id (namaanda.my.id)", "Asisten AI 10 kali per bulan"] });
  // a cheaper package with less storage than Pro does not claim "Semua di Pro"
  const small = { ...pro, id: "kecil", features: { ...pro.features, storage_mb: 512 } };
  expect(planBase([trial, pro, small], small)).toBe(trial);
  expect(planCard([trial, pro, small], small, counts).base).toBe(null);
  expect(covers({ ai_quota: 100, ai_per: "month" }, { ai_quota: 5, ai_per: "day" })).toBe(false); // 100/month < 150/month
});

test("production's catalog after v27 ('pro' row is Lite, Pro is 'pro-domain'): Starter, then Lite, then Pro on top", () => {
  const lite = { ...DEFAULT_PLANS.pro.features, domain: false };
  const list = catalogFrom([
    { id: "trial", kind: "trial", name: "Tanpa paket", price: 0, active: true, sort: 0, features: TRIAL_FEATURES },
    { id: "starter", kind: "pro", name: "Starter", price: 25000, active: true, sort: 1, months: 6, features: TRIAL_FEATURES },
    { id: "pro", kind: "pro", name: "Lite", price: 50000, active: true, sort: 2, months: 12, features: lite },
    { id: "pro-domain", kind: "pro", name: "Pro", price: 100000, active: true, sort: 3, months: 12, features: { ...lite, domain: true } },
    { id: "agency", kind: "agency", name: "Agensi", price: 1490000, max_sites: 10, active: false, sort: 4 },
  ]);
  const cards = list.filter((x) => x.active && x.kind === "pro").map((x) => x.name); // as the landing picks them
  expect(cards).toEqual(["Starter", "Lite", "Pro"]);
  expect(planCard(list, list.find((x) => x.id === "pro"), { root: "kawancv.web.id" }).base).toMatchObject({ name: "Starter" });
  const pro = list.find((x) => x.id === "pro-domain");
  expect(planCard(list, pro, { templates: 22, cvTemplates: 9, root: "kawancv.web.id" })).toMatchObject({ base: { name: "Lite" }, lines: ["Domain .my.id (namaanda.my.id)"] });
});

test("v32: runs in days, months or years; the trial length and the highlighted card come from the catalog", () => {
  expect([durationLabel(3), durationLabel(24), durationLabel(null, 45), durationLabel(12, 30), durationLabel()]).toEqual(["3 bulan", "2 tahun", "45 hari", "30 hari", "selamanya"]);
  expect([priceTerm(null, 7), priceTerm(null, null)]).toEqual(["aktif 7 hari", "sekali bayar, aktif selamanya"]);
  expect(trialDays(catalogFrom([{ id: "trial", kind: "trial", days: 7 }]))).toBe(7);
  expect(trialDays(catalogFrom())).toBe(15);
  expect(paymentLabel({ plan: "pro", period: "once", days: 30 })).toBe("Pro 30 hari");
  expect(featuredId([{ id: "a" }, { id: "b", featured: true }, { id: "c" }])).toBe("b");
  expect(featuredId([{ id: "a" }, { id: "c" }])).toBe("c"); // none marked: the last card, as before
});

// Supabase loads pg-safeupdate for API calls: an UPDATE/DELETE without WHERE inside an RPC fails there
// ("UPDATE requires a WHERE clause") though it passes in the SQL editor and the local test database.
test("schema: every UPDATE and DELETE has a WHERE clause", () => {
  const code = sql.replace(/--[^\n]*/g, ""); // a ";" inside a comment would cut a statement short
  const bare = [...code.matchAll(/\b(update|delete from)\s+public\.\w+[^;]*;/gi)].map((m) => m[0]).filter((st) => !/\bwhere\b/i.test(st));
  expect(bare).toEqual([]);
});
