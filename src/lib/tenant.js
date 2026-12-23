// Which site a request is for, in the SaaS edition. Pure (no browser/env access) so middleware.js can use it.
// Returns a slug ("andi"), a custom domain ("andi.com"), or null (the app/marketing domain: no site).
const APP_SUBDOMAINS = ["www", "app"];

export function tenantKey(host, root, search = "") {
  const h = String(host || "").toLowerCase().split(":")[0].replace(/\.$/, "");
  const r = String(root || "").toLowerCase();
  // ?site=slug lets the app domain (and local dev) show any published site.
  const forced = new URLSearchParams(search).get("site");
  if (forced && /^[a-z0-9-]{3,30}$/.test(forced.toLowerCase())) return forced.toLowerCase();
  if (!h) return null;
  const sub = (domain) => {
    if (!h.endsWith("." + domain)) return undefined;
    const label = h.slice(0, -domain.length - 1);
    return label.includes(".") || APP_SUBDOMAINS.includes(label) ? null : label;
  };
  if (r && (h === r || h === "www." + r)) return null;
  if (r && sub(r) !== undefined) return sub(r);
  if (sub("localhost") !== undefined) return sub("localhost"); // andi.localhost:3000 in dev
  if (h === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.endsWith(".vercel.app")) return null;
  return h.replace(/^www\./, ""); // custom domain
}

// Public address of a site.
export function siteUrl(slug, root, customDomain) {
  if (customDomain) return "https://" + customDomain;
  return root ? `https://${slug}.${root}` : `/?site=${slug}`;
}

// The dashboard lives on app.<root> (one auth origin, matching Supabase's redirect URLs).
// Elsewhere (custom domains, localhost, previews) stay on the same origin.
export function adminUrl(host, root) {
  const h = String(host || "").toLowerCase().split(":")[0];
  const r = String(root || "").toLowerCase();
  return r && (h === r || h.endsWith("." + r)) ? `https://app.${r}/admin` : "/admin";
}
