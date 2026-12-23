import { featuresOf } from "./plans.js";
// Shared by the serverless functions (api/*): Supabase calls with the service key, and "who is asking".
// env: { supabaseUrl, anonKey, serviceKey, ... }; f: fetch (injected so tests can fake it).

export const reply = (status, json) => ({ status, json });

// Project key headers. New-style keys (sb_secret_…, sb_publishable_…) aren't JWTs: Supabase wants them in
// `apikey` only. Legacy JWT keys (eyJ…) also go in Authorization, as before.
export const keyHeaders = (key = "") => (key.startsWith("sb_") ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` });

export function supabaseAdmin(env, f) {
  const sb = (path, init = {}) =>
    f(`${env.supabaseUrl}${path}`, {
      ...init,
      headers: { ...keyHeaders(env.serviceKey), "content-type": "application/json", ...init.headers },
    });
  // The signed-in user behind a browser access token, or null.
  const getUser = async (token) => {
    if (!token) return null;
    const who = await f(`${env.supabaseUrl}/auth/v1/user`, { headers: { apikey: env.anonKey, Authorization: `Bearer ${token}` } });
    return who.ok ? who.json() : null;
  };
  // The caller's site: `siteId` (from the dashboard's site switcher) or, without one, their first own site.
  // Owners always; invited editors only when `editors` (content work such as AI, never billing or domains).
  const findSite = async (user, siteId, cols, editors = false) => {
    const q = siteId ? `id=eq.${encodeURIComponent(siteId)}` : `owner_id=eq.${encodeURIComponent(user.id)}&order=created_at`;
    const rows = await (await sb(`/rest/v1/sites?${q}&select=${cols},owner_id&limit=1`)).json();
    const site = Array.isArray(rows) ? rows[0] : null;
    if (!site || site.owner_id === user.id) return site;
    if (!editors) return null;
    const ed = await (await sb(`/rest/v1/site_editors?site_id=eq.${site.id}&user_id=eq.${encodeURIComponent(user.id)}&select=site_id`)).json();
    return Array.isArray(ed) && ed.length ? site : null;
  };
  // v16: what the site's package allows (trial features if it can't be read).
  const features = async (siteId) => {
    const r = await sb("/rest/v1/rpc/cvcms_site_features", { method: "POST", body: JSON.stringify({ p_site: siteId }) });
    return featuresOf(r.ok ? await r.json() : null);
  };
  return { sb, getUser, findSite, features };
}
