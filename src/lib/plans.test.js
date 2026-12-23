import fs from "fs";
import templates from "../data/templates";
import { cvTemplates } from "../components/CvPage";
import { AGENCY_SITES, INSTITUTION_SITES, FREE_CV_TEMPLATES, FREE_PORTFOLIO, FREE_TEMPLATES, PERIOD_LABEL, REVISIONS, DEFAULT_PLANS, catalogFrom, paymentLabel, periodOf, STORAGE_MB, VIDEO_EXT, isPro, isVideo, proViolations } from "./plans";

const sql = fs.readFileSync("supabase/saas/schema.sql", "utf8"); // vitest runs from the repo root
const sqlArray = (fn) => {
  const m = sql.match(new RegExp(`${fn}\\(\\) returns text\\[\\]\\s*language sql immutable as \\$\\$ select array\\[([^\\]]*)\\]`));
  return m[1].split(",").map((x) => x.trim().replace(/'/g, ""));
};

test("free lists in plans.js match the SQL that enforces them, and name real templates", () => {
  expect(sqlArray("cvcms_free_templates")).toEqual(FREE_TEMPLATES);
  expect(sqlArray("cvcms_free_cv_templates")).toEqual(FREE_CV_TEMPLATES);
  expect(sql).toContain(`> ${FREE_PORTFOLIO} then`);
  expect(sql).toContain(`'\\.(${VIDEO_EXT})([?#].*)?$'`);
  expect(sql).toContain(`then ${REVISIONS.pro} else ${REVISIONS.free} end); -- REVISIONS`);
  expect(sql).toContain(`then ${STORAGE_MB.free} when s.plan = 'business' then ${STORAGE_MB.business} else ${STORAGE_MB.pro} end`);
  FREE_TEMPLATES.forEach((id) => expect(templates.some((t) => t.id === id)).toBe(true));
  FREE_CV_TEMPLATES.forEach((id) => expect(cvTemplates.some((t) => t.id === id)).toBe(true));
});

test("agency site limit and payment periods match the SQL", () => {
  expect(sql).toContain(`then ${INSTITUTION_SITES} else ${AGENCY_SITES} end`);
  const periods = sql.match(/payments_period_check check \(period in \(([^)]*)\)\)/)[1].split(",").map((x) => x.trim().replace(/'/g, ""));
  expect(periods).toEqual(Object.keys(PERIOD_LABEL));
  ["pro", "agency", "institution"].forEach((k) => ["month", "year"].forEach((d) => expect(periods).toContain(periodOf(k, d))));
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
  expect(list.map((x) => x.id)).toEqual(["pro", "agency", "institution"]);
  for (const [id, d] of Object.entries(DEFAULT_PLANS)) {
    expect(sql).toContain(`('${id}', '${d.name}', '${d.description}', ${d.price_month ?? "null"}, ${d.price_year})`);
  }
  const c = catalogFrom([
    { id: "pro", name: "Premium", description: "", price_month: 39000, price_year: 349000, sort: 1 },
    { id: "agensi-besar", kind: "agency", name: "Agensi Besar", price_month: null, price_year: 2900000, max_sites: 25, active: false, sort: 2 },
  ]);
  expect(c.map((x) => [x.id, x.kind, x.max_sites, x.active])).toEqual([["pro", "pro", null, true], ["agensi-besar", "agency", 25, false]]);
  expect(paymentLabel({ period: "year" }, c)).toBe("Premium 1 tahun");
  expect(paymentLabel({ plan: "agensi-besar", period: "agency-year" }, c)).toBe("Agensi Besar 1 tahun");
  expect(paymentLabel({ period: "institution-year" }, c)).toBe("Institusi 1 tahun"); // old row, package not in the list
});

test("proViolations lists what needs Pro", () => {
  expect(proViolations({ template: "developer", settings: { cvTemplate: "ats" }, portfolio: [1, 2] })).toEqual([]);
  expect(proViolations({ template: "legal", settings: { cvTemplate: "ats", cvSource: "upload", bilingual: true }, portfolio: Array(7).fill(0) }))
    .toEqual(["template situs ini", "CV PDF unggahan", "lebih dari 6 item portofolio", "dua bahasa"]);
  expect(proViolations({ portfolio: [{ file: "https://x/a.jpg" }, { file: "https://x/b.MP4?v=1" }] })).toEqual(["video di portofolio"]);
  expect([isVideo("a.webm"), isVideo("a.mp4.jpg"), isVideo()]).toEqual([true, false, false]);
});
