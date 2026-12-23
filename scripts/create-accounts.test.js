import { setupAccounts } from "./accounts.mjs";

function world({ existing = [], site = null } = {}) {
  const log = [];
  const res = (status, json) => ({ ok: status < 300, status, text: async () => (json === null ? "" : JSON.stringify(json)) });
  const f = async (url, init = {}) => {
    const u = new URL(url);
    const body = init.body ? JSON.parse(init.body) : null;
    log.push({ method: init.method || "GET", path: u.pathname, search: u.search, body, auth: init.headers.Authorization, apikey: init.headers.apikey });
    if (u.pathname === "/auth/v1/admin/users" && !init.method) return res(200, { users: existing });
    if (u.pathname === "/auth/v1/admin/users") return res(200, { id: body.email.startsWith("admin") ? "ua" : "ut" });
    if (u.pathname.startsWith("/auth/v1/admin/users/")) return res(200, { id: u.pathname.split("/").pop() });
    if (u.pathname === "/rest/v1/sites" && !init.method) return res(200, site ? [site] : []);
    if (u.pathname === "/rest/v1/sites" && init.method === "POST") return res(201, [{ id: "s1", slug: body.slug }]);
    return res(204, null);
  };
  return { log, f };
}
const args = { url: "https://sb.test", key: "service", adminEmail: "admin@x.id", testerEmail: "tester@x.id" };

test("creates the operator and a tester with a site on a year of Agency", async () => {
  const { log, f } = world();
  const { admin, tester } = await setupAccounts(args, f, () => "pw");
  expect(admin).toMatchObject({ id: "ua", password: "pw", created: true });
  const created = log.filter((l) => l.method === "POST" && l.path === "/auth/v1/admin/users").map((l) => l.body);
  expect(created).toEqual([
    { email: "admin@x.id", password: "pw", email_confirm: true, app_metadata: { role: "operator" } },
    { email: "tester@x.id", password: "pw", email_confirm: true, app_metadata: { role: "tester" } },
  ]);
  expect(log.find((l) => l.path === "/rest/v1/sites" && l.method === "POST").body).toEqual({ owner_id: "ut", slug: "uji-coba" });
  expect(log.find((l) => l.path === "/rest/v1/agencies").body.user_id).toBe("ut");
  expect(log.find((l) => l.method === "PATCH").body.plan).toBe("business");
  expect(tester.until > new Date(Date.now() + 360 * 864e5).toISOString()).toBe(true);
  expect(log.every((l) => l.auth === "Bearer service")).toBe(true);
});

test("running again resets passwords of existing users and keeps their site", async () => {
  const { log, f } = world({ existing: [{ id: "ua", email: "ADMIN@x.id" }, { id: "ut", email: "tester@x.id" }], site: { id: "s1", slug: "lama" } });
  const { admin, tester } = await setupAccounts(args, f, () => "baru");
  expect(admin.created).toBe(false);
  expect(tester.slug).toBe("lama");
  expect(log.filter((l) => l.method === "PUT").map((l) => [l.path, l.body.password])).toEqual([
    ["/auth/v1/admin/users/ua", "baru"],
    ["/auth/v1/admin/users/ut", "baru"],
  ]);
  expect(log.some((l) => l.path === "/rest/v1/sites" && l.method === "POST")).toBe(false);
});

test("new-style secret keys go in apikey only, never as a Bearer token", async () => {
  const { log, f } = world();
  await setupAccounts({ ...args, key: "sb_secret_abc" }, f, () => "pw");
  expect(log.every((l) => l.apikey === "sb_secret_abc" && l.auth === undefined)).toBe(true);
});
