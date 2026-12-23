// Which site a request is for, in the SaaS edition. Pure (no browser/env access) so middleware.js can use it.
// Returns a slug ("andi"), a custom domain ("andi.com"), or null (the app/marketing domain: no site).
// Sites live at <root>/<slug> (kawancv.web.id/andi, /andi/cv); custom domains at their own host.
const APP_SUBDOMAINS = ["www", "app"];
// First path segments the app itself uses; schema.sql reserves them as slugs too.
export const APP_PATHS = ["admin", "users", "cv", "syarat", "privasi", "api"];

export function pathSlug(path = "") {
  const seg = String(path).split("/")[1]?.toLowerCase() || "";
  return /^[a-z0-9-]{3,30}$/.test(seg) && !APP_PATHS.includes(seg) ? seg : null;
}

export function tenantKey(host, root, search = "", path = "") {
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
  if (r && (h === r || h === "www." + r)) return pathSlug(path);
  if (r && sub(r) !== undefined) return sub(r); // old address andi.<root>: index.jsx redirects it (legacyUrl)
  if (sub("localhost") !== undefined) return sub("localhost"); // andi.localhost:3000 in dev
  if (h === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.endsWith(".vercel.app")) return pathSlug(path);
  return h.replace(/^www\./, ""); // custom domain
}

// "/andi" when this page's site comes from its path, else "": the prefix for in-site links (home, /cv).
export function siteBase(host, root, path = "") {
  const s = pathSlug(path);
  return s && tenantKey(host, root, "", path) === s ? "/" + s : "";
}

// Where the old subdomain address andi.<root> now lives (null = not an old site address).
export function legacyUrl(host, root) {
  const h = String(host || "").toLowerCase().split(":")[0];
  const r = String(root || "").toLowerCase();
  const label = r && h.endsWith("." + r) ? h.slice(0, -r.length - 1) : "";
  return label && !label.includes(".") && !APP_SUBDOMAINS.includes(label) ? `https://${r}/${label}` : null;
}

// Public address of a site.
export function siteUrl(slug, root, customDomain) {
  if (customDomain) return "https://" + customDomain;
  return root ? `https://${root}/${slug}` : `/${slug}`;
}

// The one address search engines should index for this page: the site's active custom domain when it has
// one (domain from get_public_site's _domain), else <root>/<slug>, else this host. Keeps the sub-path (/cv).
export function canonicalUrl(host, root, path = "/", domain) {
  const base = siteBase(host, root, path);
  const sub = String(path).slice(base.length).replace(/\/+$/, "");
  if (domain) return `https://${domain}${sub || "/"}`;
  if (base && root) return siteUrl(base.slice(1), root) + sub;
  return `https://${String(host).toLowerCase().split(":")[0].replace(/^www\./, "")}${sub || "/"}`;
}

// The address as people read it: "kawancv.web.id/andi" or "andi.com".
export const siteLabel = (slug, root, customDomain) => customDomain || `${root}/${slug}`;

// Where site owners manage their site. SaaS: /users on app.<root> (one auth origin, matching Supabase's
// redirect URLs; /admin there is the KawanCV operator panel). Self-host (no root): /admin, the owner's own.
export function dashboardUrl(host, root) {
  const h = String(host || "").toLowerCase().split(":")[0];
  const r = String(root || "").toLowerCase();
  return r && (h === r || h.endsWith("." + r)) ? `https://app.${r}/users` : r ? "/users" : "/admin";
}
