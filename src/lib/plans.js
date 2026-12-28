// SaaS plans. Shared by the browser, the serverless functions and (by a test) the SQL in
// supabase/saas/schema.sql, which enforces the same lists: change both together.

export const FREE_TEMPLATES = ["developer", "marketing", "designer", "education", "health", "student"];
export const FREE_CV_TEMPLATES = ["ats", "modern", "sidebar"];
// v30: Lite = the first 20 site templates (with all of Starter's) and the CV templates there are today; Pro = all.
export const LITE_TEMPLATES = ["developer", "marketing", "accounting", "sales", "designer", "hr", "education", "content", "health", "engineering", "legal", "admin", "photographer", "data", "itsupport", "pm", "architect", "culinary", "hospitality", "student"];
// v43: + the four resume ATS templates (schema v43 adds them to every package that had all 12 before).
export const ATS_CV_TEMPLATES = ["ats-modern", "ats-harvard", "ats-pro", "ats-compact"];
export const LITE_CV_TEMPLATES = ["ats", "modern", "sidebar", "dark", "creative", "elegant", "compact", "executive", "timeline", "swiss", "bold", "academic", ...ATS_CV_TEMPLATES];
export const FREE_PORTFOLIO = 6;
export const FREE_STATS_DAYS = 7;
// Video file extensions (portfolio videos are Pro only); the SQL cvcms_is_video() uses the same list.
export const VIDEO_EXT = "mp4|webm|ogg|ogv|mov|m4v";
export const isVideo = (url = "") => new RegExp(`\\.(${VIDEO_EXT})$`).test(String(url).split(/[?#]/)[0].toLowerCase());
// payments.period values (payments_period_check in the SQL): kind + once (v15: paid once, never ends);
// month/year only on orders from before v15.
export const PERIOD_LABEL = {
  month: "1 bulan", year: "1 tahun", "agency-month": "1 bulan", "agency-year": "1 tahun", "institution-month": "1 bulan", "institution-year": "1 tahun",
  once: "selamanya", "agency-once": "selamanya", "institution-once": "selamanya",
};
// v22: how long a package runs (plan_catalog.months, copied to payments.months); null = for good.
// v32: or d days (plan_catalog.days / payments.days), which wins when set.
export const durationLabel = (m, d) => (d ? `${d} hari` : !m ? "selamanya" : m % 12 === 0 ? `${m / 12} tahun` : `${m} bulan`);
// Under a price: "aktif 1 tahun" or "sekali bayar, aktif selamanya".
export const priceTerm = (m, d) => (m || d ? `aktif ${durationLabel(m, d)}` : "sekali bayar, aktif selamanya");
// Sites per account on these plans when a payment has no site count of its own (cvcms_apply_payment).
export const AGENCY_SITES = 10;
export const INSTITUTION_SITES = 300;
// Package kinds (sites per account). What a package allows is its features (v16, set per package in the panel).
export const PLAN_KINDS = { pro: "Perorangan (1 situs)", agency: "Agensi (banyak situs, undang klien)", institution: "Institusi (banyak situs, siswa)" };
// v16: features per package. A key a package doesn't set falls back to the trial's, the most limited.
// templates / cv_templates: list of ids, or null = all. portfolio: null = no limit. ai_per: "day" | "month".
// Same keys and values as cvcms_trial_features() in the SQL (a unit test checks).
export const TRIAL_FEATURES = {
  templates: FREE_TEMPLATES, cv_templates: FREE_CV_TEMPLATES, portfolio: FREE_PORTFOLIO, video: false, cv_upload: false,
  domain: false, bilingual: false, notify: false, hide_badge: false,
  storage_mb: 50, ai_quota: 1, ai_per: "month", revisions: 5, stats_days: FREE_STATS_DAYS, csv_import: false, letters: false,
};
const FULL = { templates: null, cv_templates: null, portfolio: null, video: true, cv_upload: true, letters: true, domain: true, bilingual: true, notify: true, hide_badge: true, ai_quota: 30, ai_per: "day", revisions: 30, stats_days: 365 };
// For the admin form and the comparison lists: [key, label, type].
export const FEATURE_FIELDS = [
  ["portfolio", "Item portofolio", "limit"],
  ["video", "Video di portofolio", "bool"],
  ["cv_upload", "Unggah CV PDF", "bool"],
  ["letters", "Surat lamaran", "bool"],
  ["domain", "Domain .my.id", "bool"],
  ["bilingual", "Dua bahasa", "bool"],
  ["notify", "Notifikasi email pesan masuk", "bool"],
  ["hide_badge", 'Sembunyikan "Dibuat dengan KawanCV"', "bool"],
  ["storage_mb", "Penyimpanan (MB)", "number"],
  ["ai_quota", "Kuota Asisten AI", "number"],
  ["revisions", "Riwayat revisi (versi)", "number"],
  ["stats_days", "Statistik (hari)", "number"],
  ["csv_import", "Impor CSV siswa", "bool"],
];
export const allowed = (list, id) => !Array.isArray(list) || list.includes(id);
export const featuresOf = (f) => ({ ...TRIAL_FEATURES, ...(f || {}) });
// "Semua 22 template situs", "6 item portofolio", ... for a package's card. total = how many templates exist.
// 50 -> "50 MB", 2048 -> "2 GB".
export const storageLabel = (v) => (v >= 1024 ? `${Math.round((v / 1024) * 10) / 10} GB` : `${v} MB`);

export function featureLines(f, { sites = null, templates = 0, cvTemplates = 0 } = {}, base = null) {
  const lines = (x, sites) => {
    const n = (list, all) => (Array.isArray(list) ? list.length : all);
    const all = x.templates == null && x.cv_templates == null;
    const days = x.stats_days;
    return [
      sites > 1 && `Hingga ${sites} situs dalam satu akun`,
      sites > 1 && "Undang pemilik situs sebagai editor",
      `${all ? "Semua " : ""}${n(x.templates, templates)} templat situs & ${n(x.cv_templates, cvTemplates)} templat CV`,
      x.portfolio == null ? "Portofolio tanpa batas" : `${x.portfolio} item portofolio`,
      x.video && "Video di portofolio",
      x.cv_upload && "Unggah CV PDF Anda sendiri",
      x.letters && "Surat lamaran kerja, simpan hingga 20",
      x.domain && "Domain .my.id (namaanda.my.id)",
      x.bilingual && "Situs dua bahasa (Indonesia & Inggris)",
      x.notify && "Email saat ada pesan masuk",
      x.hide_badge && 'Tanpa tulisan "Dibuat dengan KawanCV"',
      `Penyimpanan ${storageLabel(x.storage_mb)}`,
      `Asisten AI ${x.ai_quota} kali per ${x.ai_per === "day" ? "hari" : "bulan"}`,
      `Riwayat ${x.revisions} versi`,
      `Statistik pengunjung ${days % 365 === 0 ? `${days / 365} tahun` : `${days} hari`}`,
      x.csv_import && "Buat banyak situs sekaligus dari CSV",
    ].filter(Boolean);
  };
  const own = lines(featuresOf(f), sites);
  if (!base) return own;
  const had = new Set(lines(featuresOf(base.features), base.sites));
  return own.filter((l) => !had.has(l));
}
// At least as much as b in every feature (null list/limit = all, AI compared per month), so "Semua di b, plus:" is true.
const perMonth = (x) => x.ai_quota * (x.ai_per === "day" ? 30 : 1);
export function covers(f, b) {
  const x = featuresOf(f), y = featuresOf(b);
  const list = (a, c) => a == null || (c != null && c.every((id) => a.includes(id)));
  return list(x.templates, y.templates) && list(x.cv_templates, y.cv_templates) && (x.portfolio == null || (y.portfolio != null && x.portfolio >= y.portfolio))
    && ["video", "cv_upload", "letters", "domain", "bilingual", "notify", "hide_badge", "csv_import"].every((k) => x[k] || !y[k])
    && ["storage_mb", "revisions", "stats_days"].every((k) => x[k] >= y[k]) && perMonth(x) >= perMonth(y);
}
// The package a card can say "Semua di …, plus:" about: the nearest one before it (catalog order) that it covers.
export const planBase = (list, p) =>
  list.slice(0, list.indexOf(p)).reverse().find((b) => covers(p.features, b.features) && (p.max_sites || 1) >= (b.max_sites || 1)) || null;
// The seeded packages (as schema v27 leaves them); also the fallback when plan_catalog can't be read.
// v28: Trial (the trial row) = Starter's features, public for TRIAL_DAYS once per account, then build and preview only;
// Starter = those features, public, 6 months; Lite (all features, no own domain) and Pro (+ own domain) run 12 months.
const PRO_FEATURES = { ...FULL, storage_mb: 2048, csv_import: false };
export const DEFAULT_PLANS = {
  trial: { kind: "trial", name: "Trial", description: "Coba 15 hari: situs tampil publik dengan fitur dasar. Setelah itu pilih paket agar tetap tampil.", price: 0, max_sites: null, sort: 0, days: 15, features: TRIAL_FEATURES },
  starter: { kind: "pro", name: "Starter", description: "Situs tampil publik dengan fitur dasar untuk mulai.", price: 25000, max_sites: null, sort: 1, months: 3, features: { ...TRIAL_FEATURES, ai_quota: 3, letters: true } }, // v34: AI 3 a month (Trial 1); v42: cover letters from Starter up
  lite: { kind: "pro", name: "Lite", description: "Situs tampil publik dengan 20 templat situs, semua templat CV, dan fitur lengkap, tanpa domain sendiri.", price: 50000, max_sites: null, sort: 2, months: 6, features: { ...PRO_FEATURES, domain: false, templates: LITE_TEMPLATES, cv_templates: LITE_CV_TEMPLATES, ai_quota: 6, ai_per: "month" } },
  pro: { kind: "pro", name: "Pro", description: "Semua templat situs dan CV, ditambah domain .my.id, termasuk gratis namaanda.my.id dari KawanCV selama Pro aktif.", price: 100000, max_sites: null, sort: 3, months: 12, featured: true, features: { ...PRO_FEATURES, ai_quota: 10, ai_per: "month" } },
  agency: { kind: "agency", name: "Agensi", description: `Hingga ${AGENCY_SITES} situs Pro dalam satu akun, undang klien sebagai editor.`, price: 1490000, max_sites: AGENCY_SITES, sort: 4, features: { ...FULL, storage_mb: 5120, csv_import: true } },
  institution: { kind: "institution", name: "Institusi", description: `${INSTITUTION_SITES} situs siswa, impor daftar siswa dari CSV, dan merek institusi.`, price: 2500000, max_sites: INSTITUTION_SITES, sort: 5, features: { ...FULL, storage_mb: 5120, csv_import: true } },
};
// A package card: "Semua di <base>, plus:" and its lines. The trial row is never a base (it is public only for
// TRIAL_DAYS), so a package on top of it lists all its features plus "tampil publik". One place for the landing and the dashboard.
export function planCard(list, p, counts) {
  const shown = list.filter((x) => x.active && x.kind !== "trial");
  const base = p.kind === "trial" ? null : planBase(shown, p);
  const lines = featureLines(p.features, { sites: p.max_sites, ...counts }, base && { features: base.features, sites: base.max_sites });
  const live = base ? [] : [p.kind === "trial" ? `Situs tampil publik ${p.days || TRIAL_DAYS} hari di ${counts.root}/nama` : `Situs tampil publik di ${counts.root}/nama`];
  return { base, lines: [...live, ...lines] };
}
// Legacy payment period -> kind ("agency-year" -> agency). New payments also carry plan and sites.
export const planOf = (period = "") => (period.startsWith("institution") ? "institution" : period.startsWith("agency") ? "agency" : "pro");
// Kind + "once" (or an old "month"|"year") -> the payments.period value the SQL understands.
export const periodOf = (kind, dur) => (kind === "pro" || kind === "trial" ? dur : `${kind}-${dur}`);
// plan_catalog rows -> every package, defaults for the seeded ones filled in, sorted. Hidden ones
// (active false) stay in the list so old payments keep their names; pages show only active ones.
export function catalogFrom(rows) {
  const list = Array.isArray(rows) && rows.length ? rows : Object.entries(DEFAULT_PLANS).map(([id, d]) => ({ id, ...d, active: true }));
  return list
    .map((r) => {
      const d = DEFAULT_PLANS[r.id] || {};
      const kind = r.kind || d.kind || "pro";
      return { ...d, ...r, kind, features: featuresOf(r.features && Object.keys(r.features).length ? r.features : d.features), price: r.price ?? r.price_year ?? d.price ?? 0, name: r.name || d.name || r.id, description: r.description ?? d.description ?? "", active: r.active !== false, max_sites: kind === "pro" || kind === "trial" ? null : r.max_sites || d.max_sites || (kind === "institution" ? INSTITUTION_SITES : AGENCY_SITES) };
    })
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.price - b.price);
}
// "Pro 1 tahun" (v22: the order's own months), "Agensi selamanya", or an old order's period, for a payment row.
export function paymentLabel(p = {}, list = catalogFrom()) {
  const plan = list.find((x) => x.id === (p.plan || planOf(p.period))) || DEFAULT_PLANS[planOf(p.period)];
  return `${plan.name} ${p.months || p.days ? durationLabel(p.months, p.days) : PERIOD_LABEL[p.period] || p.period || ""}`.trim();
}
// No free-forever plan: one TRIAL_DAYS trial per account with the trial package's features (trial_until, set by the SQL).
export const TRIAL_DAYS = 15; // v31 (was 30); v32: the fallback, the trial package's days rule
export const trialDays = (list = catalogFrom()) => list.find((x) => x.kind === "trial")?.days || TRIAL_DAYS;
// v32: the card the landing page highlights: the one the operator marked, else the last one shown.
export const featuredId = (cards) => (cards.find((x) => x.featured) || cards[cards.length - 1])?.id;

// plan "free" | "pro" | "business"; pro_until null on a paid plan = no end (lifetime purchase or set by the operator).
// Agency/Institution bought once end on 9999-12-31 (agencies.until can't be null).
export const isForever = (d) => !d || new Date(d).getFullYear() >= 9999;
export const isPro = (site) => ["pro", "business"].includes(site?.plan) && (!site.pro_until || new Date(site.pro_until) > new Date());

// Publicly visible: on Pro, or still in the trial (the SQL cvcms_live decides; this is for the dashboard).
export const isLive = (site) => isPro(site) || (!!site?.trial_until && new Date(site.trial_until) > new Date());

export const rupiah = (n) => "Rp" + Number(n).toLocaleString("id-ID");

// What in this content the package doesn't allow (publish_site refuses it; cvcms_violations in the SQL). Empty = fine.
export function violations(c = {}, features) {
  const f = featuresOf(features);
  const s = c.settings || {};
  const out = [];
  if (c.template && !allowed(f.templates, c.template)) out.push("templat situs ini");
  if (s.cvTemplate && !allowed(f.cv_templates, s.cvTemplate)) out.push("templat CV ini");
  if (s.cvSource === "upload" && !f.cv_upload) out.push("CV PDF unggahan");
  if (f.portfolio != null && (c.portfolio || []).length > f.portfolio) out.push(`lebih dari ${f.portfolio} item portofolio`);
  if (!f.video && (c.portfolio || []).some((p) => isVideo(p?.file))) out.push("video di portofolio");
  if (s.bilingual && !f.bilingual) out.push("dua bahasa");
  return out;
}
