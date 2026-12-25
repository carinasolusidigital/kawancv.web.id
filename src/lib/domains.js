// Custom domains (SaaS): server-side logic behind api/domain.js. Pure apart from the injected fetch,
// so it is unit-tested with a fake. Holds no secrets itself: env is passed in by the caller.
//
// env: { supabaseUrl, anonKey, serviceKey, vercelToken, vercelProject, vercelTeam?, rootDomain }

import { reply, supabaseAdmin } from "./server.js";

const LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
const DOMAIN_RE = new RegExp(`^(?:${LABEL}\\.)+[a-z]{2,63}$`);

// "https://www.Andi.com/cv" -> "andi.com". Returns null when it isn't a usable domain.
// www. is dropped: the site lives on the bare name and www redirects to it (tenantKey also drops www.).
export function normalizeDomain(input, rootDomain = "") {
  const d = String(input || "")
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .split(/[/?#:]/)[0]
    .replace(/\.$/, "")
    .replace(/^www\./, "");
  if (d.length > 253 || !DOMAIN_RE.test(d)) return null;
  const root = String(rootDomain || "").toLowerCase();
  if (root && (d === root || d.endsWith("." + root))) return null; // use the free address for that
  if (/(^|\.)(vercel\.app|vercel\.com|supabase\.co|localhost)$/.test(d)) return null;
  return d;
}

// v29: own domains are .my.id only (namaanda.my.id or cv.namaanda.my.id); domains connected before stay.
export const myId = (d) => !!d && d.endsWith(".my.id");

export async function handleDomain({ method, token, body = {}, site: siteId }, env, f = fetch) {
  if (!env.serviceKey || !env.vercelToken || !env.vercelProject || !env.supabaseUrl) {
    return reply(503, { error: "Fitur domain sendiri belum dikonfigurasi oleh operator." });
  }
  const { sb, getUser, findSite, features } = supabaseAdmin(env, f);
  const team = env.vercelTeam ? `teamId=${encodeURIComponent(env.vercelTeam)}` : "";
  const vc = (path, init = {}) =>
    f(`https://api.vercel.com${path}${team ? (path.includes("?") ? "&" : "?") + team : ""}`, {
      ...init,
      headers: { Authorization: `Bearer ${env.vercelToken}`, "content-type": "application/json", ...init.headers },
    });
  const project = encodeURIComponent(env.vercelProject);

  // Who is asking (their Supabase session), and which site is theirs.
  const user = await getUser(token);
  if (!user) return reply(401, { error: "Sesi berakhir. Silakan masuk lagi." });
  const site = await findSite(user, siteId, "id,slug,custom_domain,domain_verified_at,status,plan,pro_until");
  if (!site) return reply(404, { error: "Buat situs terlebih dahulu." });
  const setSite = (patch) => sb(`/rest/v1/sites?id=eq.${site.id}`, { method: "PATCH", body: JSON.stringify(patch), headers: { Prefer: "return=minimal" } });
  const removeFromVercel = (d) =>
    vc(`/v9/projects/${project}/domains/${encodeURIComponent(d)}`, { method: "DELETE", body: JSON.stringify({ removeRedirects: true }) });

  // DNS/ownership status of the site's domain; marks it verified (live) once Vercel is happy.
  const status = async () => {
    const domain = site.custom_domain;
    if (!domain) return reply(200, { domain: null });
    const pd = await vc(`/v9/projects/${project}/domains/${encodeURIComponent(domain)}`);
    if (!pd.ok) return reply(200, { domain, ready: false, verified: false, configured: false, records: [], error: "Domain tidak ditemukan di proyek. Hubungkan ulang." });
    let info = await pd.json();
    if (!info.verified) {
      const v = await vc(`/v9/projects/${project}/domains/${encodeURIComponent(domain)}/verify`, { method: "POST" });
      if (v.ok) info = { ...info, ...(await v.json()) };
    }
    const cfg = await (await vc(`/v6/domains/${encodeURIComponent(domain)}/config?projectIdOrName=${project}`)).json();
    const configured = cfg.misconfigured === false;
    const verified = !!info.verified;
    const ready = verified && configured;
    const best = (list) => (list || []).slice().sort((a, b) => a.rank - b.rank)[0]?.value;
    const apex = !info.apexName || info.apexName === domain;
    const records = apex
      ? [{ type: "A", name: "@", value: [].concat(best(cfg.recommendedIPv4) || "76.76.21.21")[0] }]
      : [{ type: "CNAME", name: domain.slice(0, -(info.apexName.length + 1)), value: best(cfg.recommendedCNAME) || "cname.vercel-dns.com" }];
    if (apex) records.push({ type: "CNAME", name: "www", value: best(cfg.recommendedCNAME) || "cname.vercel-dns.com" });
    // DNS panels add the domain to a name themselves: "_vercel", not "_vercel.namaanda.my.id" (that would become doubled).
    const zone = info.apexName || domain;
    const rel = (n = "") => (n === zone ? "@" : n.endsWith("." + zone) ? n.slice(0, -(zone.length + 1)) : n);
    for (const v of info.verification || []) records.push({ type: v.type, name: rel(v.domain), value: v.value });
    let verifiedAt = site.domain_verified_at;
    if (ready && !verifiedAt) {
      verifiedAt = new Date().toISOString();
      await setSite({ domain_verified_at: verifiedAt });
    }
    return reply(200, { domain, ready, verified, configured, verifiedAt, records });
  };

  if (method === "GET") return status();

  if (method === "DELETE") {
    if (site.custom_domain) await removeFromVercel(site.custom_domain); // already gone on Vercel is fine
    await setSite({ custom_domain: null });
    return reply(200, { domain: null });
  }

  if (method === "POST") {
    if (site.status === "suspended") return reply(403, { error: "Situs sedang dinonaktifkan." });
    if (!(await features(site.id)).domain) return reply(402, { error: "Domain sendiri tidak termasuk paket Anda." });
    const domain = normalizeDomain(body.domain, env.rootDomain);
    if (!domain) return reply(400, { error: "Domain tidak valid. Contoh: namaanda.my.id atau cv.namaanda.my.id" });
    if (!myId(domain)) return reply(400, { error: "Paket Pro khusus domain .my.id, misalnya namaanda.my.id." });
    if (domain === site.custom_domain) return status();
    const taken = await (await sb(`/rest/v1/sites?custom_domain=eq.${encodeURIComponent(domain)}&select=id`)).json();
    if (Array.isArray(taken) && taken.some((t) => t.id !== site.id)) return reply(409, { error: "Domain ini sudah dipakai situs lain." });

    const add = await vc(`/v10/projects/${project}/domains`, { method: "POST", body: JSON.stringify({ name: domain }) });
    const fresh = add.ok; // only a domain this request added may be removed again on failure
    let added = add.ok ? await add.json() : null;
    if (!add.ok) {
      // 409 also means "already on this project" (e.g. a retry): fine if we can read it back.
      const back = add.status === 409 ? await vc(`/v9/projects/${project}/domains/${encodeURIComponent(domain)}`) : null;
      if (!back?.ok) {
        const msg = add.status === 409 ? "Domain ini sudah terhubung ke layanan lain. Lepaskan dulu di sana." : "Vercel menolak domain ini. Coba lagi nanti.";
        return reply(add.status === 409 ? 409 : 502, { error: msg });
      }
      added = await back.json();
    }
    if (added.apexName === domain) {
      // www.domain -> domain. Ignore failures: the bare domain still works.
      await vc(`/v10/projects/${project}/domains`, { method: "POST", body: JSON.stringify({ name: "www." + domain, redirect: domain, redirectStatusCode: 308 }) });
    }
    const saved = await setSite({ custom_domain: domain });
    if (!saved.ok) {
      // Taken by another site in the meantime: undo only our own add (a 409 read-back may be that site's live domain).
      if (fresh) await removeFromVercel(domain);
      return reply(409, { error: "Domain ini sudah dipakai situs lain." });
    }
    if (site.custom_domain) await removeFromVercel(site.custom_domain); // the old one goes only once the new one is saved
    site.custom_domain = domain;
    site.domain_verified_at = null;
    return status();
  }

  return reply(405, { error: "Metode tidak didukung." });
}
