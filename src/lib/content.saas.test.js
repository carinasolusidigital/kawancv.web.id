// Data layer in the SaaS edition, against a fake Supabase client that records every call.
vi.mock("./edition", () => ({ isSaas: true, ROOT_DOMAIN: "kawancv.web.id", DASHBOARD: "/users" }));

const log = [];
let respond = () => ({ data: null, error: null });

vi.mock("./supabase", () => {
  // Chainable query: every method call is recorded; awaiting it asks respond(target, ops).
  const query = (target) => {
    const ops = [];
    log.push({ target, ops });
    const p = new Proxy(() => {}, {
      get(_, prop) {
        if (prop === "then") return (res, rej) => Promise.resolve(respond(target, ops)).then(res, rej);
        return (...args) => {
          ops.push([prop, ...args]);
          return p;
        };
      },
    });
    return p;
  };
  return {
    supabase: {
      from: (table) => query(table),
      rpc: (name, args) => {
        const q = query("rpc:" + name);
        log[log.length - 1].args = args;
        return q;
      },
      storage: {
        from: () => ({
          upload: async (path) => {
            log.push({ target: "upload", path });
            return { error: null };
          },
          getPublicUrl: (path) => ({ data: { publicUrl: "https://cdn.test/" + path } }),
        }),
      },
    },
  };
});

const content = await import("./content");
const { NOT_FOUND, createSite, getMySite, loadPublicContent, publishState, saveContent, submitMessage, trackVisit, uploadImage } = content;

beforeEach(() => {
  log.length = 0;
  respond = () => ({ data: null, error: null });
  localStorage.clear();
  sessionStorage.clear();
});

test("publishState: never, live, unpublished changes, or offline after the trial", () => {
  const trial = { trial_until: new Date(Date.now() + 864e5).toISOString() };
  expect(publishState({ ...trial, published_at: null, updated_at: "2026-01-01" })).toBe("never");
  expect(publishState({ ...trial, published_at: "2026-01-02T00:00:00Z", updated_at: "2026-01-02T00:00:00Z" })).toBe("live");
  expect(publishState({ ...trial, published_at: "2026-01-02T00:00:00Z", updated_at: "2026-01-03T00:00:00Z" })).toBe("changes");
  expect(publishState({ trial_until: "2026-01-01T00:00:00Z", published_at: "2026-01-02T00:00:00Z", updated_at: "2026-01-02T00:00:00Z" })).toBe("offline");
  expect(publishState({ plan: "pro", pro_until: null, trial_until: "2026-01-01T00:00:00Z", published_at: "2026-01-02T00:00:00Z", updated_at: "2026-01-02T00:00:00Z" })).toBe("live");
});

test("app domain without a site is NOT_FOUND and asks the database nothing", async () => {
  window.history.replaceState(null, "", "/");
  expect(await loadPublicContent()).toBe(NOT_FOUND);
  expect(log).toHaveLength(0);
});

test("visitor flow: load by slug, then messages and visits carry that site's id", async () => {
  window.history.replaceState(null, "", "/?site=andi");
  respond = (target) =>
    target === "rpc:get_public_site" ? { data: [{ id: "site-andi", data: { profile: { name: "Andi" } } }], error: null } : { data: null, error: null };

  const c = await loadPublicContent();
  expect(log[0]).toMatchObject({ target: "rpc:get_public_site", args: { p_key: "andi" } });
  expect(c.profile.name).toBe("Andi");

  await submitMessage({ name: "Tamu", email: "tamu@contoh.com", message: "Halo" });
  const insert = log.find((l) => l.target === "site_messages");
  expect(insert.ops[0]).toEqual(["insert", { name: "Tamu", email: "tamu@contoh.com", message: "Halo", site_id: "site-andi" }]);

  trackVisit();
  expect(log.find((l) => l.target === "rpc:track_visit").args).toEqual({ p_site: "site-andi" });
});

test("unknown slug is NOT_FOUND", async () => {
  window.history.replaceState(null, "", "/?site=tidak-ada");
  respond = () => ({ data: [], error: null });
  expect(await loadPublicContent()).toBe(NOT_FOUND);
});

test("owner flow: draft saves go to their site row, uploads into their site folder", async () => {
  respond = (target, ops) => {
    if (target === "sites" && ops.some(([m]) => m === "update")) return { data: { updated_at: "2026-02-01T00:00:00Z" }, error: null };
    if (target === "sites") return { data: [{ id: "site-andi", slug: "andi", published_at: null, updated_at: "2026-01-01" }], error: null };
    return { data: null, error: null };
  };
  await getMySite();

  await saveContent({ profile: { name: "Andi" } });
  const upd = log.find((l) => l.target === "sites" && l.ops.some(([m]) => m === "update"));
  expect(upd.ops).toContainEqual(["update", { draft: { profile: { name: "Andi" } } }]);
  expect(upd.ops).toContainEqual(["eq", "id", "site-andi"]);
  expect(content.currentSite().updated_at).toBe("2026-02-01T00:00:00Z");

  const url = await uploadImage(new File(["x"], "foto.JPG", { type: "image/jpeg" }), "portfolio");
  const up = log.find((l) => l.target === "upload");
  expect(up.path).toMatch(/^site-andi\/portfolio\/\d+-[a-z0-9]+\.jpg$/);
  expect(url).toBe("https://cdn.test/" + up.path);
});

test("createSite validates the slug locally and explains database rejections", async () => {
  await expect(createSite("A")).rejects.toThrow(/3–30 karakter/);
  expect(log).toHaveLength(0);
  respond = () => ({ data: null, error: { code: "23505", message: "duplicate key" } });
  await expect(createSite("andi")).rejects.toThrow(/sudah dipakai/);
  respond = () => ({ data: null, error: { code: "23514", message: "check" } });
  await expect(createSite("admin")).rejects.toThrow(/tidak boleh dipakai/);
});
