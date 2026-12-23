// Public read-only API (SaaS): a published site's profile as JSON, for job portals and integrations.
// Uses only the anon key and get_public_site, so it returns exactly what the public site shows
// (Pro features stripped on the free plan, nothing for suspended or unpublished sites).
import { keyHeaders } from "./server.js";
import { siteUrl } from "./tenant.js";

const KEY_RE = /^[a-z0-9.-]{3,253}$/;
const pick = (list, fields) => (Array.isArray(list) ? list.map((x) => Object.fromEntries(fields.map((f) => [f, x?.[f] ?? ""]))) : []);

// Shape of the response; versioned by the /api/v1 path, so only add fields here.
export function toProfile(slug, c, root, domain) {
  const p = c.profile || {};
  const url = siteUrl(slug, root, domain);
  return {
    slug,
    url,
    cv_url: `${url}/cv`,
    name: p.name || "",
    role: p.role || "",
    about: p.about || "",
    photo: /^https:\/\//.test(p.photo || "") ? p.photo : "",
    location: c.contact?.address || "",
    email: c.contact?.email || "", // shown on the public site anyway; phone numbers are left out
    socials: pick(c.contact?.socials, ["platform", "url"]),
    skills: pick(c.skills, ["title", "desc"]),
    tools: Array.isArray(c.tools) ? c.tools : [],
    experience: pick(c.experience, ["title", "place", "period", "tasks"]),
    education: pick(c.education, ["title", "place", "period"]),
    certificates: pick(c.certificates, ["title", "issuer", "year", "link"]),
    languages: pick(c.languages, ["name", "level"]),
  };
}

// shortcut: Indonesian text only (no ?lang=en overlay) and no API keys; add both if portals need them.
export async function handleProfile({ site }, env, f = fetch) {
  if (!env.supabaseUrl || !env.anonKey) return { status: 503, json: { error: "API belum dikonfigurasi." } };
  const key = String(site || "").toLowerCase();
  if (!KEY_RE.test(key)) return { status: 400, json: { error: "Parameter site wajib: alamat (mis. andi) atau domain situs." } };
  const res = await f(`${env.supabaseUrl}/rest/v1/rpc/get_public_site`, {
    method: "POST",
    headers: { ...keyHeaders(env.anonKey), "content-type": "application/json" },
    body: JSON.stringify({ p_key: key }),
  });
  if (!res.ok) return { status: 502, json: { error: "Coba lagi sebentar." } };
  const rows = await res.json();
  if (!rows.length) return { status: 404, json: { error: "Situs tidak ditemukan atau belum terbit." } };
  const slug = key.includes(".") ? null : key;
  return { status: 200, json: toProfile(slug || key, rows[0].data || {}, env.rootDomain, slug ? null : key) };
}
