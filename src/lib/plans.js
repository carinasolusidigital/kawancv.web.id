// SaaS plans. Shared by the browser, the serverless functions and (by a test) the SQL in
// supabase/saas/schema.sql, which enforces the same lists: change both together.

export const FREE_TEMPLATES = ["developer", "marketing", "designer", "education", "health", "student"];
export const FREE_CV_TEMPLATES = ["ats", "modern", "sidebar"];
export const FREE_PORTFOLIO = 6;
export const FREE_STATS_DAYS = 7;
// Video file extensions (portfolio videos are Pro only); the SQL cvcms_is_video() uses the same list.
export const VIDEO_EXT = "mp4|webm|ogg|ogv|mov|m4v";
export const isVideo = (url = "") => new RegExp(`\\.(${VIDEO_EXT})$`).test(String(url).split(/[?#]/)[0].toLowerCase());
export const PRICES = { month: 29000, year: 249000, "agency-month": 149000, "agency-year": 1490000, "institution-year": 2500000 };
export const PERIOD_LABEL = { month: "1 bulan", year: "1 tahun", "agency-month": "1 bulan", "agency-year": "1 tahun", "institution-year": "1 tahun" };
// Sites per account on these plans; the SQL (cvcms_apply_payment) sets the same numbers.
export const AGENCY_SITES = 10;
export const INSTITUTION_SITES = 300;
// Package names, descriptions and prices are edited by the operator (table plan_catalog, panel Harga).
// These defaults are what the SQL seeds, and the fallback when the table can't be read.
export const DEFAULT_PLANS = {
  pro: { name: "Pro", description: "Semua template, domain sendiri, dua bahasa, dan statistik 1 tahun." },
  agency: { name: "Agensi", description: `Hingga ${AGENCY_SITES} situs Pro dalam satu akun, undang klien sebagai editor.` },
  institution: { name: "Institusi", description: `${INSTITUTION_SITES} situs siswa, impor daftar siswa dari CSV, dan merek institusi.` },
};
export const planOf = (period = "") => (period.startsWith("institution") ? "institution" : period.startsWith("agency") ? "agency" : "pro");
// plan_catalog rows -> { plans: {pro: {name, description}, ...}, prices: {month: 29000, ...} }, defaults filled in.
export function catalogFrom(rows) {
  const byId = Object.fromEntries((Array.isArray(rows) ? rows : []).map((r) => [r.id, r]));
  const plans = Object.fromEntries(
    Object.entries(DEFAULT_PLANS).map(([id, d]) => [id, { name: byId[id]?.name || d.name, description: byId[id]?.description ?? d.description }]),
  );
  const prices = Object.fromEntries(
    Object.entries(PRICES).map(([period, p]) => {
      const v = byId[planOf(period)]?.[period.endsWith("year") ? "price_year" : "price_month"];
      return [period, v > 0 ? v : p];
    }),
  );
  return { plans, prices };
}
export const planName = (period = "", plans = DEFAULT_PLANS) => plans[planOf(period)].name;
// No free-forever plan: one 30-day trial per account with the free features (trial_until, set by the SQL).
export const TRIAL_DAYS = 30;
// AI requests per site: free per calendar month, Pro per day (cvcms_ai_take). shortcut: move to per-plan
// credits if AI cost per user gets too high.
export const AI_QUOTA = { free: 5, pro: 30 };
export const AI_PER = { free: "bulan", pro: "hari" };
// Published versions kept for "Riwayat revisi"; the SQL (cvcms_snapshot_site) keeps the same numbers.
export const REVISIONS = { free: 5, pro: 30 };

// Storage per site in MB; the SQL (cvcms_storage_quota) enforces the same numbers. business = Agency/Institution.
export const STORAGE_MB = { free: 50, pro: 2048, business: 5120 };

// plan "free" | "pro" | "business"; pro_until null on a paid plan = no end (set by the operator).
export const isPro = (site) => ["pro", "business"].includes(site?.plan) && (!site.pro_until || new Date(site.pro_until) > new Date());

// Publicly visible: on Pro, or still in the trial (the SQL cvcms_live decides; this is for the dashboard).
export const isLive = (site) => isPro(site) || (!!site?.trial_until && new Date(site.trial_until) > new Date());

export const rupiah = (n) => "Rp" + Number(n).toLocaleString("id-ID");

// What in this content needs Pro (publish_site refuses it on the free plan). Empty = fine for free.
export function proViolations(c = {}) {
  const s = c.settings || {};
  const out = [];
  if (c.template && !FREE_TEMPLATES.includes(c.template)) out.push("template situs ini");
  if (s.cvTemplate && !FREE_CV_TEMPLATES.includes(s.cvTemplate)) out.push("template CV ini");
  if (s.cvSource === "upload") out.push("CV PDF unggahan");
  if ((c.portfolio || []).length > FREE_PORTFOLIO) out.push(`lebih dari ${FREE_PORTFOLIO} item portofolio`);
  if ((c.portfolio || []).some((p) => isVideo(p?.file))) out.push("video di portofolio");
  if (s.bilingual) out.push("dua bahasa");
  return out;
}
