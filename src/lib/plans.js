// SaaS plans. Shared by the browser, the serverless functions and (by a test) the SQL in
// supabase/saas/schema.sql, which enforces the same lists: change both together.

export const FREE_TEMPLATES = ["developer", "marketing", "designer", "education", "health", "student"];
export const FREE_CV_TEMPLATES = ["ats", "modern", "sidebar"];
export const FREE_PORTFOLIO = 6;
export const FREE_STATS_DAYS = 7;
// Video file extensions (portfolio videos are Pro only); the SQL cvcms_is_video() uses the same list.
export const VIDEO_EXT = "mp4|webm|ogg|ogv|mov|m4v";
export const isVideo = (url = "") => new RegExp(`\\.(${VIDEO_EXT})$`).test(String(url).split(/[?#]/)[0].toLowerCase());
// payments.period values (payments_period_check in the SQL): kind + month/year.
export const PERIOD_LABEL = { month: "1 bulan", year: "1 tahun", "agency-month": "1 bulan", "agency-year": "1 tahun", "institution-month": "1 bulan", "institution-year": "1 tahun" };
// Sites per account on these plans when a payment has no site count of its own (cvcms_apply_payment).
export const AGENCY_SITES = 10;
export const INSTITUTION_SITES = 300;
// What a package grants. The operator adds packages of these kinds (table plan_catalog, panel Harga);
// the features of a kind live in the SQL, only name, description, prices and site count vary.
export const PLAN_KINDS = { pro: "Pro (1 situs)", agency: "Agensi (banyak situs, undang klien)", institution: "Institusi (banyak situs, impor CSV siswa)" };
// The seeded packages; also the fallback when plan_catalog can't be read. price_month null = yearly only.
export const DEFAULT_PLANS = {
  pro: { kind: "pro", name: "Pro", description: "Semua template, domain sendiri, dua bahasa, dan statistik 1 tahun.", price_month: 29000, price_year: 249000, max_sites: null, sort: 1 },
  agency: { kind: "agency", name: "Agensi", description: `Hingga ${AGENCY_SITES} situs Pro dalam satu akun, undang klien sebagai editor.`, price_month: 149000, price_year: 1490000, max_sites: AGENCY_SITES, sort: 2 },
  institution: { kind: "institution", name: "Institusi", description: `${INSTITUTION_SITES} situs siswa, impor daftar siswa dari CSV, dan merek institusi.`, price_month: null, price_year: 2500000, max_sites: INSTITUTION_SITES, sort: 3 },
};
// Legacy payment period -> kind ("agency-year" -> agency). New payments also carry plan and sites.
export const planOf = (period = "") => (period.startsWith("institution") ? "institution" : period.startsWith("agency") ? "agency" : "pro");
// Kind + "month"|"year" -> the payments.period value the SQL understands.
export const periodOf = (kind, dur) => (kind === "pro" ? dur : `${kind}-${dur}`);
// plan_catalog rows -> every package, defaults for the seeded ones filled in, sorted. Hidden ones
// (active false) stay in the list so old payments keep their names; pages show only active ones.
export function catalogFrom(rows) {
  const list = Array.isArray(rows) && rows.length ? rows : Object.entries(DEFAULT_PLANS).map(([id, d]) => ({ id, ...d, active: true }));
  return list
    .map((r) => {
      const d = DEFAULT_PLANS[r.id] || {};
      const kind = r.kind || d.kind || "pro";
      return { ...d, ...r, kind, name: r.name || d.name || r.id, description: r.description ?? d.description ?? "", active: r.active !== false, max_sites: kind === "pro" ? null : r.max_sites || d.max_sites || (kind === "institution" ? INSTITUTION_SITES : AGENCY_SITES) };
    })
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.price_year - b.price_year);
}
// "Pro 1 tahun" for a payment row { plan, period }.
export function paymentLabel(p = {}, list = catalogFrom()) {
  const plan = list.find((x) => x.id === (p.plan || planOf(p.period))) || DEFAULT_PLANS[planOf(p.period)];
  return `${plan.name} ${PERIOD_LABEL[p.period] || p.period || ""}`.trim();
}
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
