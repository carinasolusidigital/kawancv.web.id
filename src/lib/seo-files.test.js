import { handleSeoFile } from "./seo-files";

const env = { supabaseUrl: "https://sb.test", anonKey: "anon", rootDomain: "kawancv.web.id" };
const res = (status, json) => ({ ok: status < 300, status, json: async () => json });

function fake(sites, domains = []) {
  const calls = [];
  const f = async (url, init) => {
    calls.push(url);
    const u = new URL(url);
    if (u.pathname.endsWith("/sitemap_sites")) {
      const off = +u.searchParams.get("offset");
      return res(200, sites.slice(off, off + +u.searchParams.get("limit")));
    }
    if (u.pathname.endsWith("/get_public_site")) return res(200, domains.includes(JSON.parse(init.body).p_key) ? [{ id: "x" }] : []);
    throw new Error(url);
  };
  return { f, calls };
}

test("robots: points to this host's sitemap; the dashboard domain is not indexed", async () => {
  expect((await handleSeoFile({ host: "www.kawancv.web.id", file: "robots" }, env)).body).toContain("Sitemap: https://kawancv.web.id/sitemap.xml");
  expect((await handleSeoFile({ host: "andi.com", file: "robots" }, env)).body).toContain("Disallow: /admin");
  expect((await handleSeoFile({ host: "app.kawancv.web.id", file: "robots" }, env)).body).toBe("User-agent: *\nDisallow: /\n");
});

test("root sitemap lists published sites at <root>/<slug>, skips those on their own domain, pages through", async () => {
  const sites = Array.from({ length: 1001 }, (_, i) => ({ slug: `s${i}x`, domain: null, published_at: "2026-12-01T05:00:00Z" }));
  sites[0] = { slug: "andi", domain: "andi.com", published_at: "2026-12-01T05:00:00Z" };
  sites[1] = { slug: "a&b", domain: null, published_at: null };
  const { f, calls } = fake(sites);
  const r = await handleSeoFile({ host: "kawancv.web.id", file: "sitemap" }, env, f);
  expect(r.type).toMatch(/xml/);
  expect(r.body).toContain("<loc>https://kawancv.web.id/syarat</loc>");
  expect(r.body).toContain("<url><loc>https://kawancv.web.id/s2x</loc><lastmod>2026-12-01</lastmod></url>");
  expect(r.body).toContain("<loc>https://kawancv.web.id/s1000x/cv</loc>"); // second page
  expect(r.body).toContain("a&amp;b");
  expect(r.body).not.toContain("/andi");
  expect(calls.length).toBe(2);
});

test("custom domain sitemap has its own site, unknown hosts get 404", async () => {
  const { f } = fake([], ["andi.com"]);
  const r = await handleSeoFile({ host: "www.andi.com", file: "sitemap" }, env, f);
  expect(r.body).toContain("<loc>https://andi.com/cv</loc>");
  expect((await handleSeoFile({ host: "nope.com", file: "sitemap" }, env, f)).status).toBe(404);
  expect((await handleSeoFile({ host: "app.kawancv.web.id", file: "sitemap" }, env, f)).status).toBe(404);
});

test("self-host: the one site", async () => {
  const r = await handleSeoFile({ host: "andi.id", file: "sitemap" }, { ...env, rootDomain: "" });
  expect(r.body).toContain("<loc>https://andi.id/</loc>");
});
