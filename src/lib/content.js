import { supabase } from "./supabase";
import defaultContent from "../data/defaultContent";
import templates, { FONT_CHOICES, fonts, lookFonts, resolveTemplate } from "../data/templates";
import { safeUrl } from "../data/socials";
import { DASHBOARD, isSaas, ROOT_DOMAIN } from "./edition";
import { canonicalUrl, siteBase, tenantKey } from "./tenant";
import { DEFAULT_PLANS, catalogFrom, featuresOf, isLive, isPro, isVideo } from "./plans";

const TABLE = "site_content";
const ROW_ID = 1;
// SaaS tables (supabase/saas/schema.sql); self-host keeps its original names.
const T = isSaas
  ? { messages: "site_messages", visits: "site_visits", revisions: "site_revisions" }
  : { messages: "messages", visits: "visits", revisions: "revisions" };
export const BUCKET = "media";
export const AVATAR = "/avatar-placeholder.svg"; // shown until a profile photo is uploaded

// Lists added after the first release. A stored row that predates them starts with them empty,
// so demo items never leak onto a live site (demo content is only for installs with no row yet).
const LATER_LISTS = ["certificates", "awards", "languages", "testimonials"];

// Fill keys missing from a stored row (e.g. fields added after it was saved).
export function mergeContent(data) {
  if (!data || typeof data !== "object") return defaultContent;
  const empty = Object.fromEntries(LATER_LISTS.map((k) => [k, []]));
  const merged = {
    ...defaultContent,
    ...empty,
    ...data,
    profile: { ...defaultContent.profile, ...data.profile },
    contact: { ...defaultContent.contact, socials: [], ...data.contact },
    theme: { ...defaultContent.theme, ...data.theme },
    settings: { ...defaultContent.settings, ...data.settings },
  };
  // Keep the saved order, append any section ids that didn't exist when it was saved.
  const saved = Array.isArray(data.sections) ? data.sections.filter((s) => defaultContent.sections.some((d) => d.id === s.id)) : [];
  merged.sections = [...saved, ...defaultContent.sections.filter((d) => !saved.some((s) => s.id === d.id))];
  return merged;
}

// Preview: the dashboard writes its unsaved draft here and opens "/?preview=1" (same browser only).
export const PREVIEW_KEY = "portfolio-preview";
export const isPreview = () => new URLSearchParams(window.location.search).has("preview");

export function readPreview() {
  try {
    const raw = localStorage.getItem(PREVIEW_KEY);
    return raw ? mergeContent(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function writePreview(content) {
  try {
    localStorage.setItem(PREVIEW_KEY, JSON.stringify(content));
  } catch {
    // storage full/blocked: preview just shows the last draft that fit
  }
}

const CACHE_KEY = "cvcms-cache";
const TIMEOUT_MS = 8000;

// ---------- SaaS: the signed-in owner's site, and the site a visitor is looking at ----------
let mySite = null; // the site being edited: { id, owner_id, slug, custom_domain, plan, status, ... } once loaded
let mySites = []; // every site the user owns or was invited to edit (Agency: up to 10)
const SITE_KEY = "kawancv-site"; // last site picked in the switcher
let publicSiteId = null;
export const NOT_FOUND = "not-found"; // loadPublicContent: no published site at this address

export function currentSite() {
  return mySite;
}

export const mySiteList = () => mySites;

// Refreshes the user's sites and returns the one being edited (kept, else the last picked, else the oldest),
// or null if they have none yet.
export async function getMySite() {
  const roleLoad = isSaas ? loadAccess() : null;
  const { data, error } = await supabase
    .from("sites")
    .select("id,owner_id,slug,custom_domain,domain_verified_at,plan,pro_until,trial_used_at,trial_until,status,published_at,updated_at,showcase,showcase_ok,notify_email")
    .order("created_at")
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw new Error(error.message || "Supabase tidak dapat dihubungi");
  mySites = data;
  let want = mySite?.id;
  try {
    want = want || localStorage.getItem(SITE_KEY);
  } catch {
    // storage blocked: the oldest site
  }
  mySite = data.find((x) => x.id === want) || data[0] || null;
  if (mySite) mySite = { ...mySite, ...(await sitePlan(mySite)) };
  await roleLoad;
  return mySite;
}

// v21: the account's class ('operator', 'tester' or '') and features released to testers first.
let access = { role: "", flags: {} };
export async function loadAccess() {
  try {
    const [r, f] = await Promise.all([supabase.rpc("my_role"), supabase.from("feature_flags").select("key,status")]);
    access = { role: (!r.error && r.data) || "", flags: Object.fromEntries(((!f.error && f.data) || []).map((x) => [x.key, x.status])) };
  } catch {
    // older schema: no roles, every feature as released
  }
}
export const userRole = () => access.role;
// Templates the signed-in user (or a visitor, after loadAccess) may see.
export const shownTemplateCount = () => templates.filter((t) => featureOn(t.flag)).length;
// A feature without a flag row is on, so released features never vanish when the table is missing.
export function featureOn(key, a = access) {
  const s = a.flags[key];
  return s === undefined || s === "all" || (s === "testers" && (a.role === "tester" || a.role === "operator"));
}

// v16: { package, lifetime, credit, features } of a site (what its package allows; the SQL enforces it).
async function sitePlan(site) {
  const { data, error } = await supabase.rpc("site_plan", { p_site: site.id });
  const row = !error && Array.isArray(data) ? data[0] : null;
  return row ? { ...row, features: featuresOf(row.features) } : { package: isPro(site) ? "pro" : "trial", lifetime: false, credit: 0, features: featuresOf(isPro(site) ? DEFAULT_PLANS.pro.features : null) };
}
// What the site being edited may use (the trial's features before a site is loaded).
export const siteFeatures = (site = mySite) => site?.features || featuresOf();

// Site switcher: the dashboard reloads afterwards, so every view starts from the new site.
export function switchSite(id) {
  try {
    localStorage.setItem(SITE_KEY, id);
  } catch {
    // storage blocked: the switch lasts until the reload only
  }
  mySite = mySites.find((x) => x.id === id) || mySite;
}

export const SLUG_RE = /^[a-z0-9](-?[a-z0-9]){2,29}$/;

export async function createSite(slug) {
  const s = slug.trim().toLowerCase();
  if (!SLUG_RE.test(s)) throw new Error("Alamat 3–30 karakter: huruf kecil, angka, dan tanda hubung di tengah.");
  const { data: created, error } = await supabase.from("sites").insert({ slug: s }).select("id").single();
  if (error) {
    if (error.code === "23505") throw new Error("Alamat itu sudah dipakai. Coba yang lain.");
    if (error.code === "23514") throw new Error("Alamat itu tidak boleh dipakai. Coba yang lain.");
    if (error.code === "42501") throw new Error("Batas jumlah situs untuk paket Anda tercapai. Paket Agensi: hingga 10 situs.");
    throw error;
  }
  mySite = null;
  switchSite(created.id); // an agency's new site opens right away
  return getMySite();
}

// ---------- SaaS: Agency plan and client editors ----------
// The user's running Agency/Institution plan { until, max_sites, brand_name, brand_url }, or null.
export async function getAgency() {
  const { data, error } = await supabase.from("agencies").select("until,max_sites,kind,brand_name,brand_url").maybeSingle();
  if (error) throw error;
  return data && new Date(data.until) > new Date() ? data : null;
}

// White-label: the name (and https link) shown instead of "Dibuat dengan KawanCV" on the account's sites.
export async function saveBrand(name, url) {
  const { data: s } = await supabase.auth.getSession();
  const { error } = await supabase
    .from("agencies")
    .update({ brand_name: name.trim() || null, brand_url: url.trim() || null })
    .eq("user_id", s.session.user.id);
  if (error) throw new Error(error.code === "23514" ? "Nama maksimal 60 karakter, tautan harus diawali https://." : error.message);
}

// Institution tools.
export const sitesOverview = () => rpcOrThrow("my_sites_overview");
export const bulkCreateSites = (rows) => rpcOrThrow("bulk_create_sites", { p_rows: rows });
export const inviteUrl = (token) => `${window.location.origin}${DASHBOARD}?undangan=${token}`;
export const transferSite = (userId) => rpcOrThrow("transfer_site", { p_site: mySite.id, p_user: userId });
export const siteBrand = () => rpcOrThrow("site_brand", { p_site: mySite.id });

const rpcOrThrow = async (name, args) => {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
};
// One-time link (7 days) that lets a client edit the current site.
export const createInvite = async () => inviteUrl(await rpcOrThrow("create_invite", { p_site: mySite.id }));
export const listEditors = () => rpcOrThrow("list_editors", { p_site: mySite.id });
export const removeEditor = (userId) => rpcOrThrow("remove_editor", { p_site: mySite.id, p_user: userId });
// Called once after sign-in when the URL carries ?undangan=<token>; opens the invited site.
export async function acceptInvite(token) {
  switchSite(await rpcOrThrow("accept_invite", { p_token: token }));
  mySite = null;
  return getMySite();
}

// ---------- SaaS: the showcase gallery ----------

// ---------- SaaS v41: beta feedback and browser errors (the operator reads them in /admin, tab Masukan) ----------
const feedbackRow = (kind, page, message, detail) => ({
  kind,
  site_id: mySite?.id || null,
  page: String(page || "").slice(0, 200),
  message: String(message).trim().slice(0, 2000),
  detail: String(detail || "").slice(0, 4000),
});
export async function sendFeedback(message, page) {
  const { error } = await supabase.from("app_feedback").insert(feedbackRow("feedback", page, message, navigator.userAgent));
  if (error) throw new Error(error.hint === "rate_limit" ? "Terlalu banyak kiriman. Coba lagi beberapa menit lagi." : "Masukan gagal terkirim. Coba lagi.");
}
// Noise that says nothing about our code: cross-origin scripts (extensions), a harmless browser warning,
// and a dropped connection or timeout (the report would mostly fail too, and it isn't a bug).
const ERROR_NOISE = /^Script error\.?$|ResizeObserver loop|^Failed to fetch$|^Load failed$|^NetworkError when attempting|signal timed out|aborted/i;
const sentErrors = new Set();
// Fire and forget: at most 3 different errors per page load, never throws (it runs inside error handlers).
export function reportError(err, page) {
  const message = String(err?.message || err || "").trim().slice(0, 2000);
  if (!isSaas || !message || ERROR_NOISE.test(message) || sentErrors.has(message) || sentErrors.size >= 3) return;
  sentErrors.add(message);
  supabase
    .from("app_feedback")
    .insert(feedbackRow("error", page, message, `${err?.stack || ""}\n${navigator.userAgent}`))
    .then(() => {}, () => {});
}

// Owner-editable switches on the site row: { showcase } or { notify_email } (column grants in schema.sql).
export async function updateSite(patch) {
  const { error } = await supabase.from("sites").update(patch).eq("id", mySite.id);
  if (error) throw error;
  return getMySite();
}

// Package names, descriptions and prices (operator-edited plan_catalog), cached per page load.
let catalog = null;
export function planCatalog() {
  if (!supabase) return Promise.resolve(catalogFrom());
  catalog ||= supabase.from("plan_catalog").select("id,kind,name,description,price,max_sites,active,sort,features,months,days,subtitle,featured").then(({ data }) => catalogFrom(data), () => catalogFrom());
  return catalog;
}
export const resetPlanCatalog = () => (catalog = null);

// Approved sites for the landing page gallery (empty when Supabase is unreachable).
export async function listShowcase() {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("list_showcase");
  return error ? [] : data;
}

// Copy the saved draft to the public site.
export async function publishSite() {
  const { data, error } = await supabase.rpc("publish_site", { p_site: mySite.id });
  if (error) throw error;
  mySite = { ...mySite, published_at: data, updated_at: data };
  return mySite;
}

// SaaS: a visitor reports the site they are looking at to the operator.
export const REPORT_REASONS = [
  ["spam", "Spam atau iklan"],
  ["phishing", "Penipuan / meminta data pribadi"],
  ["impersonation", "Mengaku sebagai orang lain"],
  ["illegal", "Konten ilegal (judi, pornografi, dll.)"],
  ["other", "Lainnya"],
];
export async function submitReport({ reason, details, email }) {
  if (!publicSiteId) throw new Error("Situs tidak dikenal.");
  const row = { site_id: publicSiteId, reason, details: details.trim().slice(0, 2000), email: email.trim().slice(0, 200) || null };
  const { error } = await supabase.from("site_reports").insert(row);
  if (error) throw new Error(error.hint === "rate_limit" ? "Terlalu banyak laporan. Coba lagi nanti." : "Laporan gagal dikirim. Coba lagi.");
}

// SaaS serverless functions (api/*), called with the user's session.
async function callApi(path, method, body) {
  const { data } = await supabase.auth.getSession();
  const res = await fetch(mySite ? `${path}?site=${mySite.id}` : path, {
    method,
    headers: { Authorization: `Bearer ${data.session?.access_token || ""}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Server tidak dapat dihubungi.");
  return json;
}

// SaaS: deletes the account, its site, data and files (api/account.js holds the service key).
export async function deleteAccount() {
  await callApi("/api/account", "DELETE");
  mySite = null;
  await supabase.auth.signOut().catch(() => {}); // the session is already invalid server-side
}

// Custom domain: talks to api/domain.js (which holds the Vercel and service keys), then refreshes mySite.
export async function domainRequest(method, body) {
  const json = await callApi("/api/domain", method, body);
  await getMySite();
  return json;
}

// ---------- SaaS: Pro plan ----------
// Midtrans hosted payment page for a package (plan_catalog id), paid once.
export async function checkout(plan) {
  const { redirect_url } = await callApi("/api/billing", "POST", { plan });
  window.location.assign(redirect_url);
}

// ---------- SaaS: manual payment (QRIS / bank transfer set by the operator, schema v14) ----------
export const PROOF_BUCKET = "payment-proofs";
// v20: Midtrans can be switched off in the operator panel (manual methods have their own active flag).
export async function midtransEnabled() {
  const { data, error } = await supabase.from("payment_settings").select("midtrans_enabled").maybeSingle();
  if (error) throw error;
  return data?.midtrans_enabled !== false;
}
export async function paymentMethods() {
  const { data, error } = await supabase.from("payment_methods").select("*").order("sort").order("name");
  if (error) throw error;
  return data;
}
// -> { order_id, amount } (package price + the method's fee)
export async function createManualOrder(plan, method) {
  const { data, error } = await supabase.rpc("create_manual_order", { p_site: mySite.id, p_plan: plan, p_dur: "once", p_method: method });
  if (error) throw error;
  return data[0];
}
export async function submitPaymentProof(orderId, file) {
  if (file.size > 5 * 1048576) throw new Error("Berkas bukti maksimal 5 MB.");
  // The extension follows the file type (the bucket accepts only these), never the name the user gave it.
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" }[file.type];
  if (!ext) throw new Error("Bukti harus gambar (JPG, PNG, WebP) atau PDF.");
  const path = `${mySite.id}/${orderId}-${Date.now().toString(36)}.${ext}`;
  const up = await supabase.storage.from(PROOF_BUCKET).upload(path, file, { contentType: file.type });
  if (up.error) throw new Error(/mime|type/i.test(up.error.message) ? "Bukti harus gambar (JPG, PNG, WebP) atau PDF." : up.error.message);
  const { error } = await supabase.rpc("submit_payment_proof", { p_order: orderId, p_path: path });
  if (error) throw error;
}
// v33: the owner cancels a manual order whose proof hasn't been sent.
export async function cancelManualOrder(orderId) {
  const { error } = await supabase.rpc("cancel_manual_order", { p_order: orderId });
  if (error) throw error;
}
// Operator: bank logo or QRIS image (public, media/_payment/).
export async function uploadPaymentImage(file) {
  const ext = (file.name.split(".").pop() || "png").toLowerCase();
  const path = `_payment/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { cacheControl: "31536000", contentType: file.type });
  if (error) throw error;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}
// Operator or owner: a 10-minute link to a private proof.
export async function proofUrl(path) {
  const { data, error } = await supabase.storage.from(PROOF_BUCKET).createSignedUrl(path, 600);
  if (error) throw error;
  return data.signedUrl;
}

// AI assistant (api/ai.js holds the AI keys): improve, translate, ats, tailor, import; "test" for operators.
export const aiAssist = (task, body) => callApi("/api/ai", "POST", { task, ...body });

// v19: CVs tailored to a job posting, saved per site (table site_cvs, at most 20).
export async function listCvs() {
  const { data, error } = await supabase.from("site_cvs").select("id,title,data,created_at").eq("site_id", mySite.id).order("id", { ascending: false });
  if (error) throw error;
  return data;
}
export async function saveCv(title, data) {
  const { error } = await supabase.from("site_cvs").insert({ site_id: mySite.id, title: title.trim().slice(0, 120), data });
  if (error) throw new Error(error.code === "42501" ? "Batas 20 CV tersimpan tercapai. Hapus yang lama dulu." : error.message);
}
export async function deleteCv(id) {
  const { error } = await supabase.from("site_cvs").delete().eq("id", id);
  if (error) throw error;
}

// v42: cover letters, saved per site (table site_letters, at most 20; packages with feature "letters").
export async function listLetters() {
  const { data, error } = await supabase.from("site_letters").select("id,title,data,updated_at").eq("site_id", mySite.id).order("updated_at", { ascending: false });
  if (error) throw error;
  return data;
}
// Returns the letter's id (new or the same).
export async function saveLetter(id, title, data) {
  const row = { title: title.trim().slice(0, 120) || "Surat lamaran", data };
  const { data: saved, error } = id
    ? await supabase.from("site_letters").update({ ...row, updated_at: new Date().toISOString() }).eq("id", id).select("id").single()
    : await supabase.from("site_letters").insert({ ...row, site_id: mySite.id }).select("id").single();
  if (error) throw new Error(error.code === "42501" ? (id ? "Paket Anda tidak termasuk surat lamaran." : "Batas 20 surat tersimpan tercapai, atau paket Anda tidak termasuk surat lamaran.") : error.code === "23514" ? "Surat terlalu panjang." : error.message);
  return saved.id;
}
export async function deleteLetter(id) {
  const { error } = await supabase.from("site_letters").delete().eq("id", id);
  if (error) throw error;
}

export async function listPayments() {
  const { data, error } = await supabase
    .from("payments")
    .select("order_id,period,plan,amount,status,created_at,paid_at,method,method_id,method_name,fee,proof_at,note,months,days,held")
    .eq("site_id", mySite.id)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return data;
}

// "never" | "changes" (draft saved after the last publish) | "live"
export function publishState(site = mySite) {
  if (isSaas && site && !isLive(site)) return "offline"; // trial over, no Pro: not public whatever is published
  if (!site?.published_at) return "never";
  return new Date(site.updated_at) > new Date(site.published_at) ? "changes" : "live";
}

// One indexable address per site, even though it also answers at <root>/<slug> (and www.).
function setCanonical(href) {
  let link = document.querySelector('link[rel="canonical"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "canonical";
    document.head.appendChild(link);
  }
  link.href = href;
}

async function loadPublicSaas() {
  const key = tenantKey(window.location.host, ROOT_DOMAIN, window.location.search, window.location.pathname);
  if (!key) return NOT_FOUND;
  const cacheKey = `${CACHE_KEY}:${key}`;
  try {
    const { data, error } = await supabase.rpc("get_public_site", { p_key: key }).abortSignal(AbortSignal.timeout(TIMEOUT_MS));
    if (error) throw error;
    if (!data?.length) return NOT_FOUND;
    publicSiteId = data[0].id;
    setCanonical(canonicalUrl(window.location.host, ROOT_DOMAIN, window.location.pathname, data[0].data?._domain));
    const content = mergeContent(data[0].data);
    try {
      localStorage.setItem(cacheKey, JSON.stringify({ id: publicSiteId, content }));
    } catch {
      // no offline copy
    }
    return content;
  } catch (e) {
    console.error("Gagal memuat konten:", e.message);
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || "null");
      if (!cached) return null;
      publicSiteId = cached.id;
      return mergeContent(cached.content);
    } catch {
      return null;
    }
  }
}

// Editor: the stored row (or demo content on a fresh install). Throws if Supabase can't be reached.
// SaaS: the owner's draft (getMySite() must have run first).
export async function loadContent() {
  if (!supabase) return defaultContent;
  if (isSaas) {
    const { data, error } = await supabase.from("sites").select("draft").eq("id", mySite.id).abortSignal(AbortSignal.timeout(TIMEOUT_MS)).single();
    if (error) throw new Error(error.message || "Supabase tidak dapat dihubungi");
    return mergeContent(data.draft);
  }
  const { data, error } = await supabase
    .from(TABLE)
    .select("data")
    .eq("id", ROW_ID)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
    .maybeSingle();
  if (error) throw new Error(error.message || "Supabase tidak dapat dihubungi");
  return mergeContent(data?.data);
}

// Public site: like loadContent, but if Supabase is down it falls back to the last copy this
// browser saw, and returns null (-> maintenance page) rather than showing demo content.
export async function loadPublicContent() {
  if (isPreview()) {
    const draft = readPreview();
    if (draft) return draft;
  }
  if (isSaas && supabase) return loadPublicSaas();
  try {
    const content = await loadContent();
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(content));
    } catch {
      // storage full/blocked: no offline copy, nothing else to do
    }
    return content;
  } catch (e) {
    console.error("Gagal memuat konten:", e.message);
    try {
      const cached = localStorage.getItem(CACHE_KEY);
      return cached ? mergeContent(JSON.parse(cached)) : null;
    } catch {
      return null;
    }
  }
}

// SaaS: saves the draft only; publishSite() makes it public.
export async function saveContent(content) {
  if (isSaas) {
    const { data, error } = await supabase.from("sites").update({ draft: content }).eq("id", mySite.id).select("updated_at").single();
    if (error) throw error;
    mySite = { ...mySite, updated_at: data.updated_at };
    return;
  }
  const { error } = await supabase
    .from(TABLE)
    .upsert({ id: ROW_ID, data: content, updated_at: new Date().toISOString() });
  if (error) throw error;
}

// What the SaaS media bucket accepts (schema.sql, allowed_mime_types). No SVG: it can carry scripts.
export const IMAGE_TYPES = "image/jpeg,image/png,image/webp,image/gif,image/avif";
export const MEDIA_TYPES = `${IMAGE_TYPES},video/mp4,video/webm,video/quicktime,video/ogg,video/x-m4v,application/pdf`;

export async function uploadImage(file, folder) {
  if (isSaas && file.type.startsWith("video/") && !siteFeatures().video) throw new Error("video tidak termasuk paket Anda. Gunakan gambar atau PDF, atau pilih paket yang lebih lengkap.");
  const ext = file.name.split(".").pop().toLowerCase();
  const path = `${mediaRoot()}${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    cacheControl: "31536000",
    contentType: file.type,
  });
  // SaaS: the upload policy refuses files once the plan's storage quota is full (schema v10).
  if (error && /mime|content.?type/i.test(error.message)) throw new Error("tipe berkas ini tidak didukung. Gunakan JPG, PNG, WebP, GIF, video MP4/WebM/MOV, atau PDF.");
  if (error && isSaas && /row-level security/i.test(error.message))
    throw new Error("ditolak paket Anda: kuota penyimpanan penuh atau video tidak termasuk paket. Hapus berkas yang tidak dipakai di menu Basis data, atau tingkatkan paket.");
  if (error) throw error;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

// A font from FONT_CHOICES that index.html doesn't load already: add its Google Fonts stylesheet once.
export function loadFont(key) {
  const f = FONT_CHOICES.find((x) => x.key === key);
  if (!f?.google || document.getElementById(`font-${key}`)) return;
  const link = Object.assign(document.createElement("link"), { id: `font-${key}`, rel: "stylesheet", href: `https://fonts.googleapis.com/css2?family=${f.google}&display=swap` });
  document.head.appendChild(link);
}

// Colours go into CSS variables, where any text would be accepted (even url(...)): only #rgb / #rrggbb pass.
export const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const color = (v, fallback) => (HEX.test(v || "") ? v : fallback);
// "#abc" -> "#aabbcc": the form <input type="color"> accepts (anything else shows black there).
export const hex6 = (v) => (HEX.test(v || "") ? (v.length === 4 ? "#" + [...v.slice(1)].map((c) => c + c).join("") : v).toLowerCase() : "#000000");
// WCAG contrast ratio of two hex colours (1-21).
export function contrast(a, b) {
  const lum = (h) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex6(h).slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// Push the chosen template + colors onto the page (CSS vars and body data-* hooks).
export function applyLook(content, lang = "id") {
  const tpl = resolveTemplate(content, lang);
  const root = document.documentElement.style;
  const theme = content.theme || {};
  root.setProperty("--accent", color(theme.accent, tpl.theme.accent));
  root.setProperty("--accent-2", color(theme.accent2, tpl.theme.accent2));
  root.setProperty("--sidebar", color(theme.sidebar, tpl.theme.sidebar));
  const f = lookFonts(theme, tpl); // v40: the owner's fonts, else the template's
  loadFont(f.heading);
  loadFont(f.body);
  root.setProperty("--font-heading", fonts[f.heading]);
  root.setProperty("--font-body", fonts[f.body]);
  root.setProperty("--radius", tpl.radius + "px");
  Object.assign(document.body.dataset, { template: tpl.id, layout: tpl.layout, hero: tpl.hero });
  return tpl;
}

// Where "Unduh CV" points: the built-in printable page, or the owner's uploaded PDF (null = nothing to offer).
// Home of the public site being viewed: "/andi" on <root>/andi, "/" on its own domain.
export const siteHome = () => (isSaas && siteBase(window.location.host, ROOT_DOMAIN, window.location.pathname)) || "/";

export function cvHref(settings = {}, lang = "id") {
  if (settings.cvSource === "upload") return safeUrl((lang === "en" && settings.cvFileEn) || settings.cvFile) || null;
  return siteHome().replace(/\/$/, "") + "/cv" + (lang === "en" ? "?lang=en" : "");
}

// Portfolio file kind, from the URL's extension (Supabase public URLs keep it).
export function mediaKind(url = "") {
  const path = url.split(/[?#]/)[0].toLowerCase();
  if (path.endsWith(".pdf")) return "pdf";
  if (isVideo(path)) return "video";
  return "image";
}

const MEDIA_FOLDERS = ["profile", "portfolio", "testimonials", "cv", "hero"];
// SaaS files live under "<site id>/" (Storage policies enforce it).
const mediaRoot = () => (isSaas ? `${mySite.id}/` : "");

export async function getStatus() {
  const url = import.meta.env.REACT_APP_SUPABASE_URL || "";
  const t0 = performance.now();
  const { data, error } = isSaas
    ? await supabase.from("sites").select("updated_at").eq("id", mySite.id).maybeSingle()
    : await supabase.from(TABLE).select("updated_at").eq("id", ROW_ID).maybeSingle();
  return {
    host: url.replace(/^https?:\/\//, ""),
    ms: Math.round(performance.now() - t0),
    updatedAt: data?.updated_at || null,
    hasRow: !!data,
    error: error?.message || null,
  };
}

// SaaS: { used, quota } in bytes for the current site.
export async function storageUsage() {
  const { data, error } = await supabase.rpc("storage_usage", { p_site: mySite.id });
  if (error) throw error;
  return data[0];
}

export async function listMedia() {
  const results = await Promise.all(
    MEDIA_FOLDERS.map((folder) =>
      supabase.storage.from(BUCKET).list(mediaRoot() + folder, { limit: 1000, sortBy: { column: "created_at", order: "desc" } })
    )
  );
  const failed = results.find((r) => r.error);
  if (failed) throw failed.error;
  return results.flatMap(({ data }, i) =>
    data
      .filter((f) => f.id) // skip folder placeholders
      .map((f) => {
        const path = `${mediaRoot()}${MEDIA_FOLDERS[i]}/${f.name}`;
        return {
          path,
          name: f.name,
          folder: MEDIA_FOLDERS[i],
          size: f.metadata?.size || 0,
          createdAt: f.created_at,
          url: supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl,
        };
      })
  );
}

export async function deleteMedia(paths) {
  const { error } = await supabase.storage.from(BUCKET).remove(paths);
  if (error) throw error;
}

// Accepts a backup file's text; throws a readable error if it isn't one of ours.
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Berkas bukan JSON yang valid.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data) || !data.profile || !Array.isArray(data.portfolio)) {
    throw new Error("Format cadangan tidak dikenali.");
  }
  return mergeContent(data);
}

// ---------- First-run setup (used by the /admin wizard) ----------
export const EMAIL_RE = /^[^\s@'"\\]+@[^\s@'"\\]+\.[^\s@'"\\]+$/;

// Bump together with cvcms_version() in public/setup.sql whenever the SQL changes.
export const SCHEMA_VERSION = 2;
// SaaS: bump together with cvcms_saas_version() in supabase/saas/schema.sql.
export const SAAS_SCHEMA_VERSION = 42;

// "ready" | "setup" (missing or outdated SQL) | "credentials" (bad URL/key) | "error" (network etc.)
export async function checkSetup() {
  if (isSaas) {
    // End users never see a setup wizard: the operator runs supabase/saas/schema.sql.
    const { data, error } = await supabase.rpc("cvcms_saas_version");
    if (error) return { state: "error", error: "Basis data SaaS belum disiapkan: " + (error.message || error) };
    return data >= SAAS_SCHEMA_VERSION ? { state: "ready" } : { state: "error", error: `Versi basis data SaaS ${data}, dibutuhkan ${SAAS_SCHEMA_VERSION}.` };
  }
  const { data, error } = await supabase.rpc("cvcms_version");
  if (!error) {
    return data >= SCHEMA_VERSION ? { state: "ready" } : { state: "setup", upgrade: true, error: `Versi basis data ${data}, dibutuhkan ${SCHEMA_VERSION}.` };
  }
  const msg = error.message || String(error);
  if (/api key|apikey|jwt|unauthorized/i.test(msg) || error.code === "PGRST301") return { state: "credentials", error: msg };
  if (["PGRST202", "42883", "42P01", "PGRST205", "42501"].includes(error.code) || /could not find the function|does not exist|schema cache|permission denied/i.test(msg)) {
    // Function missing: either a fresh project or one set up before versioning (has site_content).
    const { error: tableError } = await supabase.from(TABLE).select("id").limit(1);
    return { state: "setup", upgrade: !tableError, error: msg };
  }
  return { state: "error", error: msg };
}

// setup.sql with the admin email filled in. EMAIL_RE already rejects quotes; escaping is a second guard.
export async function buildSetupSql(email) {
  if (!EMAIL_RE.test(email)) throw new Error("Email tidak valid.");
  const res = await fetch("/setup.sql");
  if (!res.ok) throw new Error("Gagal memuat setup.sql");
  return (await res.text()).split("{{ADMIN_EMAIL}}").join(email.replace(/'/g, "''"));
}

// "abcd1234" from https://abcd1234.supabase.co, for links into the Supabase dashboard.
export function projectRef() {
  const m = (import.meta.env.REACT_APP_SUPABASE_URL || "").match(/^https?:\/\/([^.]+)\.supabase\.co/);
  return m ? m[1] : null;
}

// ---------- Translation ----------
// Recursively drop each object's `en` field (useOverlay=false) or lay its non-empty values on top (true).
function overlay(v, useOverlay = true) {
  if (Array.isArray(v)) return v.map((x) => overlay(x, useOverlay));
  if (!v || typeof v !== "object") return v;
  const { en, ...rest } = v;
  const out = Object.fromEntries(Object.entries(rest).map(([k, x]) => [k, overlay(x, useOverlay)]));
  if (!useOverlay) return out;
  Object.entries(en || {}).forEach(([k, x]) => {
    if (typeof x === "string" ? x.trim() : Array.isArray(x) && x.some((y) => String(y).trim())) out[k] = x;
  });
  return out;
}

export function localize(content, lang) {
  if (lang !== "en" || !content.settings?.bilingual) return overlay(content, false);
  const out = overlay(content);
  if ((content.toolsEn || []).some((t) => t.trim())) out.tools = content.toolsEn;
  return out;
}

// ---------- Contact form, visits, revisions ----------
// SaaS: RLS already limits rows to the owner's sites; filter to the current one too.
const bySite = (q) => (isSaas ? q.eq("site_id", mySite.id) : q);
const MSG_KEY = "cvcms-last-message";

export async function submitMessage({ name, email, message }) {
  const last = Number(localStorage.getItem(MSG_KEY) || 0);
  if (Date.now() - last < 60_000) throw new Error("wait");
  const row = { name: name.trim().slice(0, 100), email: email.trim().slice(0, 200), message: message.trim().slice(0, 5000) };
  if (!row.name || !EMAIL_RE.test(row.email) || !row.message) throw new Error("invalid");
  if (isSaas) {
    if (!publicSiteId) throw new Error("invalid");
    row.site_id = publicSiteId;
  }
  const { error } = await supabase.from(T.messages).insert(row); // no .select(): visitors can't read messages
  if (error) throw error.hint === "rate_limit" ? new Error("wait") : error;
  localStorage.setItem(MSG_KEY, String(Date.now()));
}

export async function listMessages() {
  const { data, error } = await bySite(supabase.from(T.messages).select("*")).order("created_at", { ascending: false }).limit(500);
  if (error) throw error;
  return data;
}

export async function setMessageRead(id, read) {
  const { error } = await supabase.from(T.messages).update({ read }).eq("id", id);
  if (error) throw error;
}

export async function deleteMessage(id) {
  const { error } = await supabase.from(T.messages).delete().eq("id", id);
  if (error) throw error;
}

export async function countUnread() {
  const { count, error } = await bySite(supabase.from(T.messages).select("id", { count: "exact", head: true })).eq("read", false);
  return error ? 0 : count || 0;
}

// One count per browser session; failures are ignored (stats are best-effort).
export function trackVisit() {
  if (!supabase || isPreview()) return;
  try {
    if (sessionStorage.getItem("cvcms-visited")) return;
    sessionStorage.setItem("cvcms-visited", "1");
  } catch {
    return;
  }
  if (isSaas && !publicSiteId) return;
  supabase.rpc("track_visit", isSaas ? { p_site: publicSiteId } : undefined).then(() => {}, () => {});
  if (isSaas) trackEvent("source", visitSource());
}

// Where the visitor came from: the referring site's host, or "langsung" (typed, bookmark, app without referrer).
// base: "/andi" on <root>/andi, where a referrer elsewhere on the same host (the landing gallery) still counts.
export function visitSource(referrer = document.referrer, here = location.hostname, base = siteHome().replace(/^\/$/, "")) {
  try {
    const u = new URL(referrer);
    const host = u.hostname.replace(/^www\./, "");
    const own = host === here.replace(/^www\./, "") && (!base || u.pathname === base || u.pathname.startsWith(base + "/"));
    return host && !own ? host : "langsung";
  } catch {
    return "langsung";
  }
}

// SaaS: counts a CV download / contact click / visit source; best-effort like visits.
export function trackEvent(kind, source = "") {
  if (!isSaas || !supabase || !publicSiteId || isPreview()) return;
  const key = import.meta.env.REACT_APP_SUPABASE_ANON_KEY || "";
  // keepalive: the CV button navigates away right after the click, which would cancel a normal request.
  fetch(`${import.meta.env.REACT_APP_SUPABASE_URL}/rest/v1/rpc/track_event`, {
    method: "POST",
    keepalive: true,
    headers: { apikey: key, ...(key.startsWith("sb_") ? {} : { Authorization: `Bearer ${key}` }), "content-type": "application/json" }, // sb_ keys: apikey only
    body: JSON.stringify({ p_site: publicSiteId, p_kind: kind, p_source: source }),
  }).catch(() => {});
}

// Owner's stats: CV and contact clicks, and (Pro) top visit sources, over the last `days`.
export async function getEvents(days = 30) {
  const since = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10);
  const { data, error } = await bySite(supabase.from("site_events").select("kind,source,count")).gte("day", since);
  if (error) throw error;
  const sum = (kind) => data.filter((r) => r.kind === kind).reduce((n, r) => n + r.count, 0);
  const sources = {};
  data.filter((r) => r.kind === "source").forEach((r) => (sources[r.source] = (sources[r.source] || 0) + r.count));
  return { cv: sum("cv"), contact: sum("contact"), sources: Object.entries(sources).sort((a, b) => b[1] - a[1]).slice(0, 8) };
}

export async function getVisits(days = 30) {
  const since = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10);
  const { data, error } = await bySite(supabase.from(T.visits).select("day,count")).gte("day", since).order("day");
  if (error) throw error;
  const byDay = Object.fromEntries(data.map((r) => [r.day, r.count]));
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(Date.now() - (days - 1 - i) * 864e5).toISOString().slice(0, 10);
    return { day, count: byDay[day] || 0 };
  });
}

export async function listRevisions() {
  const { data, error } = await bySite(supabase.from(T.revisions).select("id,created_at,data")).order("id", { ascending: false }).limit(30);
  if (error) throw error;
  return data;
}

// ---------- Image compression ----------
// Downscale big photos before upload (max 1920px, WebP/JPEG). Falls back to the original on any failure.
export async function compressImage(file, maxSide = 1920, quality = 0.85) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 300 * 1024) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const type = file.type === "image/png" ? "image/webp" : file.type; // PNG photos are huge; WebP keeps transparency
    const blob = await new Promise((res) => canvas.toBlob(res, type, quality));
    if (!blob || blob.size >= file.size) return file;
    const ext = type === "image/webp" ? "webp" : "jpg";
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + "." + ext, { type });
  } catch {
    return file;
  }
}
