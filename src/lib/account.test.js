import { handleDeleteAccount } from "./account";

const env = { supabaseUrl: "https://sb.test", anonKey: "anon", serviceKey: "service", vercelToken: "vt", vercelProject: "prj_1" };

// Fake Supabase (auth, rest, storage, admin) + Vercel. Files live in a nested tree under the site id.
function world({ customDomain = null, files = ["media/s1/profile/a.jpg", "media/s1/cv/cv.pdf", "media/s1/portfolio/x/y.png", "payment-proofs/s1/kcv-1.jpg"], adminFails = false } = {}) {
  const state = { files: new Set(files), userDeleted: false, onVercel: new Set(customDomain ? [customDomain] : []), log: [] };
  const site = { id: "s1", slug: "andi", custom_domain: customDomain, domain_verified_at: null, status: "active" };
  const res = (status, json) => ({ ok: status < 300, status, json: async () => json });
  const f = async (url, init = {}) => {
    const method = init.method || "GET";
    const body = init.body ? JSON.parse(init.body) : undefined;
    const u = new URL(url);
    state.log.push({ method, path: u.pathname, auth: init.headers?.Authorization });
    if (u.pathname === "/auth/v1/user") return init.headers.Authorization === "Bearer good" ? res(200, { id: "u1" }) : res(401, {});
    if (u.pathname === "/rest/v1/sites" && method === "GET") return res(200, [{ owner_id: "u1", ...site }]);
    if (u.pathname === "/rest/v1/sites" && method === "PATCH") return res(204, null);
    if (u.pathname.startsWith("/storage/v1/object/list/")) {
      const pre = `${u.pathname.split("/").pop()}/${body.prefix}/`;
      const kids = new Map();
      for (const p of state.files) {
        if (!p.startsWith(pre)) continue;
        const [head, ...rest] = p.slice(pre.length).split("/");
        kids.set(head, rest.length ? null : "file-id");
      }
      return res(200, [...kids].map(([name, id]) => ({ name, id })));
    }
    if (u.pathname.startsWith("/storage/v1/object/") && method === "DELETE") {
      body.prefixes.forEach((p) => state.files.delete(`${u.pathname.split("/").pop()}/${p}`));
      return res(200, []);
    }
    if (u.pathname === "/auth/v1/admin/users/u1" && method === "DELETE") {
      if (adminFails) return res(500, {});
      state.userDeleted = true;
      return res(200, {});
    }
    if (u.pathname.startsWith("/v9/projects/prj_1/domains/") && method === "DELETE") {
      state.onVercel.delete(decodeURIComponent(u.pathname.split("/").pop()));
      return res(200, {});
    }
    throw new Error(`unexpected ${method} ${url}`);
  };
  return { state, f };
}

test("needs a valid session and configured server", async () => {
  const { f } = world();
  expect((await handleDeleteAccount({ token: "" }, env, f)).status).toBe(401);
  expect((await handleDeleteAccount({ token: "bad" }, env, f)).status).toBe(401);
  expect((await handleDeleteAccount({ token: "good" }, { ...env, serviceKey: "" }, f)).status).toBe(503);
});

test("deletes every file (nested folders too) and payment proofs, then the user", async () => {
  const { state, f } = world();
  const r = await handleDeleteAccount({ token: "good" }, env, f);
  expect(r.status).toBe(200);
  expect(state.files.size).toBe(0);
  expect(state.userDeleted).toBe(true);
  // service key only goes to Supabase, never to Vercel
  expect(state.log.filter((l) => l.path.startsWith("/v")).every((l) => l.auth !== "Bearer service")).toBe(true);
});

test("frees the custom domain on Vercel", async () => {
  const { state, f } = world({ customDomain: "andi.com" });
  await handleDeleteAccount({ token: "good" }, env, f);
  expect(state.onVercel.has("andi.com")).toBe(false);
  expect(state.userDeleted).toBe(true);
});

test("reports failure when the user can't be deleted", async () => {
  const { f } = world({ adminFails: true });
  expect((await handleDeleteAccount({ token: "good" }, env, f)).status).toBe(502);
});
