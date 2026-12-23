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
export const planName = (period = "") => (period.startsWith("institution") ? "Institusi" : period.startsWith("agency") ? "Agensi" : "Pro");
export const TRIAL_DAYS = 14;
// shortcut: flat daily AI allowance per site; move to per-plan credits if AI cost per user gets too high.
export const AI_DAILY = { free: 3, pro: 30 };
// Storage per site in MB; the SQL (cvcms_storage_quota) enforces the same numbers. business = Agency/Institution.
export const STORAGE_MB = { free: 200, pro: 2048, business: 5120 };

// plan "free" | "pro" | "business"; pro_until null on a paid plan = no end (set by the operator).
export const isPro = (site) => ["pro", "business"].includes(site?.plan) && (!site.pro_until || new Date(site.pro_until) > new Date());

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
