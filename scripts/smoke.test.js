import { leakedServiceJwt, smoke } from "./smoke.mjs";

const jwt = (payload) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.sig`;
const opts = { root: "kawancv.web.id", supabaseUrl: "https://sb.test", anonKey: "anon", schemaVersion: 18, slug: "andi" };

// A healthy production; `broken` overrides one URL's response.
function world(broken = {}) {
  const seen = [];
  const f = async (url, init = {}) => {
    const u = new URL(url);
    const key = `${init.method || "GET"} ${u.host}${u.pathname}`;
    seen.push({ key, auth: init.headers?.Authorization });
    const [status, text] = broken[key] || healthy(u, key);
    return { status, text: async () => text };
  };
  return { f, seen };
}
function healthy(u, key) {
  const p = u.pathname;
  if (key === "POST sb.test/rest/v1/rpc/cvcms_saas_version") return [200, "18"];
  if (p === "/auth/v1/settings") return [200, JSON.stringify({ mailer_autoconfirm: false })];
  if (p === "/rest/v1/plan_catalog") return [200, JSON.stringify([{ id: "trial", kind: "trial", price: 0, active: true }, { id: "pro", kind: "pro", price: 249000, active: true }])];
  if (p === "/rest/v1/rpc/get_public_site") return [200, '[{"data":{}}]'];
  if (u.host === "sb.test") return [401, '{"code":"42501"}'];
  if (p === "/robots.txt") return [200, u.host.startsWith("app.") ? "User-agent: *\nDisallow: /\n" : "User-agent: *\nDisallow: /admin\n\nSitemap: https://kawancv.web.id/sitemap.xml\n"];
  if (p === "/sitemap.xml") return [200, "<urlset><url><loc>x</loc></url></urlset>"];
  if (p === "/api/v1/profile") return [200, '{"slug":"andi"}'];
  if (p === "/api/billing") return [401, "{}"];
  if (p === "/api/midtrans" || p === "/api/ai") return [400, "{}"];
  if (p === "/api/domain") return [401, "{}"];
  if (p.startsWith("/assets/")) return [200, `const k="${jwt({ role: "anon" })}";`];
  return [200, '<title>KawanCV</title><script type="module" src="/assets/index-abc.js"></script>'];
}
const failed = (r) => r.filter((x) => !x.ok).map((x) => x.name);

test("a healthy production passes every check, and only the public anon key is sent", async () => {
  const w = world();
  const r = await smoke(opts, w.f);
  expect(failed(r)).toEqual([]);
  expect(r.length).toBeGreaterThan(20);
  expect(w.seen.filter((x) => x.auth).every((x) => x.auth === "Bearer anon")).toBe(true);
  expect(w.seen.every((x) => /^(GET|POST) /.test(x.key))).toBe(true); // nothing deleted or changed
});

test("each problem shows up as a failed check", async () => {
  const r = await smoke(opts, world({
    "POST sb.test/rest/v1/rpc/cvcms_saas_version": [200, "17"],
    "GET sb.test/rest/v1/payments": [200, '[{"order_id":"x"}]'],
    "POST app.kawancv.web.id/api/billing": [503, '{"error":"Pembayaran belum dikonfigurasi oleh operator."}'],
    "GET app.kawancv.web.id/robots.txt": [200, "User-agent: *\nDisallow: /admin\n"],
    "GET app.kawancv.web.id/assets/index-abc.js": [200, 'x="sb_secret_abcdefghijkl"'],
  }).f);
  expect(failed(r)).toEqual([
    "skema versi 18", "tabel payments tertutup untuk publik", "robots.txt dashboard menutup semuanya",
    "pembayaran Midtrans dikonfigurasi", "tidak ada kunci rahasia di JavaScript browser",
  ]);
  expect(r.find((x) => x.name === "pembayaran Midtrans dikonfigurasi").detail).toContain("belum dikonfigurasi");
});

test("a service_role JWT in the bundle counts as a leak, the anon one does not", () => {
  expect(leakedServiceJwt(`a="${jwt({ role: "service_role" })}"`)).toBe(true);
  expect(leakedServiceJwt(`a="${jwt({ role: "anon" })}" b="eyJx.eyJnot-json.y"`)).toBe(false);
});

test("a new sb_publishable_ key goes in apikey only: Supabase refuses it as a Bearer token", async () => {
  const w = world();
  await smoke({ ...opts, anonKey: "sb_publishable_abc" }, w.f);
  expect(w.seen.filter((s) => s.key.includes("sb.test")).every((s) => s.auth === undefined)).toBe(true);
});
