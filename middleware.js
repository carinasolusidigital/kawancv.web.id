// Vercel Edge Middleware: give link-preview bots real title/description/og tags for "/".
// Browsers skip it entirely; any failure falls through to the static page.
import { BOT_RE, injectMeta } from "./src/lib/seo.js";
import { canonicalUrl, tenantKey } from "./src/lib/tenant.js";
import { keyHeaders } from "./src/lib/server.js";

export const config = { matcher: ["/", "/:slug"] }; // a site: own domain "/", or <root>/<slug>

// Self-host: the single row. SaaS: the published site for this hostname (null = no site here).
async function siteContent(url, key, request) {
  const headers = { ...keyHeaders(key), "content-type": "application/json" }; // new sb_publishable_ keys: apikey only
  const signal = AbortSignal.timeout(2500);
  if (process.env.VITE_EDITION === "saas") {
    const u = new URL(request.url);
    const site = tenantKey(u.host, process.env.VITE_SAAS_ROOT_DOMAIN, u.search, u.pathname);
    if (!site) return null;
    const rows = await fetch(`${url}/rest/v1/rpc/get_public_site`, { method: "POST", headers, body: JSON.stringify({ p_key: site }), signal }).then((r) => r.json());
    return rows?.[0]?.data || null;
  }
  const rows = await fetch(`${url}/rest/v1/site_content?id=eq.1&select=data`, { headers, signal }).then((r) => r.json());
  return rows?.[0]?.data || null;
}

export default async function middleware(request) {
  const url = process.env.REACT_APP_SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.REACT_APP_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key || !BOT_RE.test(request.headers.get("user-agent") || "")) return;
  try {
    const origin = new URL(request.url).origin;
    const [page, content] = await Promise.all([
      fetch(origin + "/index.html", { signal: AbortSignal.timeout(2500) }).then((r) => r.text()),
      siteContent(url, key, request),
    ]);
    if (!content) return;
    const u = new URL(request.url);
    const url = process.env.VITE_EDITION === "saas" ? canonicalUrl(u.host, process.env.VITE_SAAS_ROOT_DOMAIN, u.pathname, content._domain) : origin + u.pathname;
    return new Response(injectMeta(page, content, origin, url), {
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=0, s-maxage=300" },
    });
  } catch {
    return;
  }
}
