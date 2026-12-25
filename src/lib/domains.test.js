import { DEFAULT_PLANS, TRIAL_FEATURES, isPro } from "./plans";
import { handleDomain, normalizeDomain } from "./domains";

const ROOT = "kawancv.web.id";
const env = {
  supabaseUrl: "https://sb.test",
  anonKey: "anon",
  serviceKey: "service",
  vercelToken: "vt",
  vercelProject: "prj_1",
  rootDomain: ROOT,
};

test.each([
  ["andi.com", "andi.com"],
  ["https://www.Andi.com/cv?x=1", "andi.com"],
  ["cv.andi.co.id", "cv.andi.co.id"],
  ["andi.web.id.", "andi.web.id"],
  ["xn--bcher-kva.example", "xn--bcher-kva.example"],
  ["andi", null],
  ["-andi.com", null],
  ["andi..com", null],
  ["andi.kawancv.web.id", null],
  ["kawancv.web.id", null],
  ["evil.vercel.app", null],
  ["javascript:alert(1)", null],
  ["", null],
])("normalizeDomain(%s) = %s", (input, want) => {
  expect(normalizeDomain(input, ROOT)).toBe(want);
});

// Fake Supabase + Vercel. `state` is the world; every request is logged.
const apexOf = (n) => n.split(".").slice(n.endsWith(".my.id") ? -3 : -2).join("."); // my.id is a public suffix
function world({ site = { id: "s1", slug: "andi", custom_domain: null, domain_verified_at: null, status: "active", plan: "pro", pro_until: null }, takenBy = null, vercel = {} } = {}) {
  const state = { site: { ...site }, onVercel: new Set(site.custom_domain ? [site.custom_domain] : []), log: [] };
  const res = (status, json) => ({ ok: status < 300, status, json: async () => json });
  const f = async (url, init = {}) => {
    const method = init.method || "GET";
    const body = init.body ? JSON.parse(init.body) : undefined;
    state.log.push({ method, url, body, auth: init.headers?.Authorization });
    const u = new URL(url);
    if (u.pathname === "/auth/v1/user") return init.headers.Authorization === "Bearer good" ? res(200, { id: "u1" }) : res(401, {});
    if (u.pathname === "/rest/v1/rpc/cvcms_site_features") return res(200, isPro(site) ? DEFAULT_PLANS.pro.features : TRIAL_FEATURES);
    if (u.pathname === "/rest/v1/sites" && method === "GET") {
      if (u.searchParams.get("owner_id")) return res(200, [{ owner_id: "u1", ...state.site }]);
      return res(200, takenBy ? [{ id: takenBy }] : []);
    }
    if (u.pathname === "/rest/v1/sites" && method === "PATCH") {
      if (vercel.dbConflict) return res(409, {});
      if ("custom_domain" in body && body.custom_domain !== state.site.custom_domain) state.site.domain_verified_at = null;
      Object.assign(state.site, body);
      return res(204, null);
    }
    const m = u.pathname.match(/^\/v\d+\/projects\/prj_1\/domains(?:\/([^/]+))?(\/verify)?$/);
    if (m && method === "POST" && !m[1]) {
      if (vercel.elsewhere) return res(409, { error: { message: "in use" } });
      state.onVercel.add(body.name);
      return res(200, { name: body.name, apexName: apexOf(body.name), verified: !!vercel.verified });
    }
    if (m && method === "DELETE") {
      state.onVercel.delete(decodeURIComponent(m[1]));
      return res(200, {});
    }
    if (m && m[1]) {
      const name = decodeURIComponent(m[1]);
      if (!state.onVercel.has(name)) return res(404, {});
      const info = {
        name,
        apexName: apexOf(name),
        verified: !!vercel.verified,
        verification: vercel.verified ? [] : [{ type: "TXT", domain: "_vercel." + name, value: "vc-domain-verify=abc" }],
      };
      return res(200, m[2] ? { ...info, verified: !!vercel.verified } : info);
    }
    if (u.pathname.startsWith("/v6/domains/")) {
      return res(200, { misconfigured: !vercel.dnsOk, recommendedIPv4: [{ rank: 1, value: ["76.76.21.21"] }], recommendedCNAME: [{ rank: 1, value: "cname.vercel-dns.com." }] });
    }
    throw new Error("unexpected request " + method + " " + url);
  };
  return { state, f };
}

test("not configured -> 503; no token or bad token -> 401", async () => {
  const { f } = world();
  expect((await handleDomain({ method: "GET", token: "good" }, { ...env, vercelToken: "" }, f)).status).toBe(503);
  expect((await handleDomain({ method: "GET", token: "" }, env, f)).status).toBe(401);
  expect((await handleDomain({ method: "GET", token: "bad" }, env, f)).status).toBe(401);
});

test("connect a domain: added to Vercel with www redirect, saved unverified, DNS records returned", async () => {
  const { state, f } = world();
  const r = await handleDomain({ method: "POST", token: "good", body: { domain: "https://www.Andi.my.id" } }, env, f);
  expect(r.status).toBe(200);
  expect(r.json).toMatchObject({ domain: "andi.my.id", ready: false });
  expect(state.site.custom_domain).toBe("andi.my.id");
  expect(state.site.domain_verified_at).toBeNull();
  expect([...state.onVercel].sort()).toEqual(["andi.my.id", "www.andi.my.id"]);
  expect(state.log.find((l) => l.body?.name === "www.andi.my.id").body).toMatchObject({ redirect: "andi.my.id", redirectStatusCode: 308 });
  expect(r.json.records).toEqual([
    { type: "A", name: "@", value: "76.76.21.21" },
    { type: "CNAME", name: "www", value: "cname.vercel-dns.com." },
    { type: "TXT", name: "_vercel", value: "vc-domain-verify=abc" }, // relative: DNS panels append the domain
  ]);
  // Secrets go only to their own service.
  for (const l of state.log) {
    if (l.url.startsWith("https://api.vercel.com")) expect(l.auth).toBe("Bearer vt");
    if (l.url.includes("/rest/v1/")) expect(l.auth).toBe("Bearer service");
  }
});

test("subdomain gets a CNAME record and no www redirect", async () => {
  const { state, f } = world();
  const r = await handleDomain({ method: "POST", token: "good", body: { domain: "cv.andi.my.id" } }, env, f);
  expect(r.json.records[0]).toEqual({ type: "CNAME", name: "cv", value: "cname.vercel-dns.com." });
  expect(state.onVercel.has("www.cv.andi.my.id")).toBe(false);
});

test("status marks the domain live only when verified AND DNS is configured", async () => {
  const site = { id: "s1", slug: "andi", custom_domain: "andi.my.id", domain_verified_at: null, status: "active" };
  let w = world({ site, vercel: { verified: true, dnsOk: false } });
  let r = await handleDomain({ method: "GET", token: "good" }, env, w.f);
  expect(r.json).toMatchObject({ ready: false, verified: true, configured: false });
  expect(w.state.site.domain_verified_at).toBeNull();

  w = world({ site, vercel: { verified: true, dnsOk: true } });
  r = await handleDomain({ method: "GET", token: "good" }, env, w.f);
  expect(r.json.ready).toBe(true);
  expect(w.state.site.domain_verified_at).toBeTruthy();
});

test("rejects invalid, own-root, non-.my.id and already-taken domains without touching Vercel", async () => {
  for (const domain of ["bukan domain", "andi.kawancv.web.id", "andi.com", "my.id"]) {
    const { state, f } = world();
    expect((await handleDomain({ method: "POST", token: "good", body: { domain } }, env, f)).status).toBe(400);
    expect(state.log.some((l) => l.url.startsWith("https://api.vercel.com"))).toBe(false);
  }
  const { state, f } = world({ takenBy: "other-site" });
  const r = await handleDomain({ method: "POST", token: "good", body: { domain: "andi.my.id" } }, env, f);
  expect(r.status).toBe(409);
  expect(state.log.some((l) => l.url.startsWith("https://api.vercel.com"))).toBe(false);
});

test("domain used by another Vercel project -> 409 and nothing saved", async () => {
  const { state, f } = world({ vercel: { elsewhere: true } });
  const r = await handleDomain({ method: "POST", token: "good", body: { domain: "andi.my.id" } }, env, f);
  expect(r.status).toBe(409);
  expect(state.site.custom_domain).toBeNull();
});

test("database conflict after adding -> domain removed from Vercel again", async () => {
  const { state, f } = world({ vercel: { dbConflict: true } });
  const r = await handleDomain({ method: "POST", token: "good", body: { domain: "andi.my.id" } }, env, f);
  expect(r.status).toBe(409);
  expect(state.onVercel.has("andi.my.id")).toBe(false);
});

test("a race lost to another site never removes that site's domain, nor our old one", async () => {
  const old = { id: "s1", slug: "andi", custom_domain: "lama.my.id", domain_verified_at: "2026-01-01", status: "active", plan: "pro", pro_until: null };
  const { state, f } = world({ site: old, vercel: { elsewhere: true, dbConflict: true } });
  state.onVercel.add("andi.my.id"); // already on the project: the other site's, connected a moment ago
  const r = await handleDomain({ method: "POST", token: "good", body: { domain: "andi.my.id" } }, env, f);
  expect(r.status).toBe(409);
  expect(state.onVercel.has("andi.my.id")).toBe(true);
  expect(state.onVercel.has("lama.my.id")).toBe(true);
  expect(state.site.custom_domain).toBe("lama.my.id");
});

test("a subdomain's verification record is named relative to its zone", async () => {
  const { f } = world();
  const r = await handleDomain({ method: "POST", token: "good", body: { domain: "cv.andi.my.id" } }, env, f);
  expect(r.json.records.at(-1)).toEqual({ type: "TXT", name: "_vercel.cv", value: "vc-domain-verify=abc" });
});

test("switching domains removes the old one; DELETE disconnects", async () => {
  const { state, f } = world({ site: { id: "s1", slug: "andi", custom_domain: "lama.com", domain_verified_at: "2026-01-01", status: "active", plan: "pro", pro_until: null } });
  await handleDomain({ method: "POST", token: "good", body: { domain: "baru.my.id" } }, env, f);
  expect(state.onVercel.has("lama.com")).toBe(false);
  expect(state.site).toMatchObject({ custom_domain: "baru.my.id", domain_verified_at: null });

  const r = await handleDomain({ method: "DELETE", token: "good" }, env, f);
  expect(r.json).toEqual({ domain: null });
  expect(state.site.custom_domain).toBeNull();
  expect(state.onVercel.has("baru.my.id")).toBe(false);
});

test("suspended site cannot connect a domain", async () => {
  const { f } = world({ site: { id: "s1", slug: "andi", custom_domain: null, domain_verified_at: null, status: "suspended", plan: "pro", pro_until: null } });
  expect((await handleDomain({ method: "POST", token: "good", body: { domain: "andi.my.id" } }, env, f)).status).toBe(403);
});

test("free plan cannot connect a domain", async () => {
  const { state, f } = world({ site: { id: "s1", slug: "andi", custom_domain: null, status: "active", plan: "free", pro_until: null } });
  const r = await handleDomain({ method: "POST", token: "good", body: { domain: "andi.my.id" } }, env, f);
  expect(r.status).toBe(402);
  expect(state.onVercel.size).toBe(0);
});
