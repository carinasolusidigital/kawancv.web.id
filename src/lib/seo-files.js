// robots.txt and sitemap.xml for whichever host asks (api/seo.js): the root domain lists every published
// site at <root>/<slug>; a custom domain lists its own site; the dashboard domain is not indexed at all.
// env: { supabaseUrl, anonKey, rootDomain } (anon key only: the same data the public sites show).
import { keyHeaders } from "./server.js";
import { siteUrl } from "./tenant.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const PAGE = 1000; // Supabase's default max rows per request
const MAX_SITES = 24000; // shortcut: one sitemap file holds 50,000 URLs (2 per site); split into a sitemap index past that

const xml = (urls) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  urls.map((u) => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${esc(u.lastmod.slice(0, 10))}</lastmod>` : ""}</url>`).join("\n") +
  `\n</urlset>\n`;
const text = (status, body, type = "text/plain; charset=utf-8") => ({ status, type, body });

export async function handleSeoFile({ host, file }, env, f = fetch) {
  const h = String(host || "").toLowerCase().split(":")[0].replace(/\.$/, "").replace(/^www\./, "");
  const root = String(env.rootDomain || "").toLowerCase();
  if (!h) return text(400, "bad host");
  if (root && h === "app." + root) return file === "robots" ? text(200, "User-agent: *\nDisallow: /\n") : text(404, "not found");
  if (file === "robots") return text(200, `User-agent: *\nDisallow: /admin\nDisallow: /users\nDisallow: /api/\n\nSitemap: https://${h}/sitemap.xml\n`);

  const rpc = (name, body, q = "") =>
    f(`${env.supabaseUrl}/rest/v1/rpc/${name}${q}`, { method: "POST", headers: { ...keyHeaders(env.anonKey), "content-type": "application/json" }, body: JSON.stringify(body) });
  const own = (when) => [{ loc: `https://${h}/`, lastmod: when }, { loc: `https://${h}/cv`, lastmod: when }];

  if (!root) return text(200, xml(own()), "application/xml; charset=utf-8"); // self-host: the one site
  if (h !== root) {
    const r = await rpc("get_public_site", { p_key: h });
    const rows = r.ok ? await r.json() : [];
    return rows.length ? text(200, xml(own()), "application/xml; charset=utf-8") : text(404, "not found");
  }
  const urls = ["/", "/syarat", "/privasi"].map((p) => ({ loc: `https://${root}${p}` }));
  for (let offset = 0; offset < MAX_SITES; offset += PAGE) {
    const r = await rpc("sitemap_sites", {}, `?limit=${PAGE}&offset=${offset}`);
    if (!r.ok) return text(502, "sitemap unavailable");
    const rows = await r.json();
    // A site with an active custom domain is indexed there (its own sitemap), not at <root>/<slug>.
    for (const s of rows.filter((x) => !x.domain)) {
      const url = siteUrl(s.slug, root);
      urls.push({ loc: url, lastmod: s.published_at }, { loc: `${url}/cv`, lastmod: s.published_at });
    }
    if (rows.length < PAGE) break;
  }
  return text(200, xml(urls), "application/xml; charset=utf-8");
}
