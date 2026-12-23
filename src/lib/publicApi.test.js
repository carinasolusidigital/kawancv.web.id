import { handleProfile } from "./publicApi";

const env = { supabaseUrl: "https://sb.test", anonKey: "anon", rootDomain: "kawancv.web.id" };
const data = {
  profile: { name: "Andi", role: "Developer", about: "Halo", photo: "javascript:alert(1)", stats: [] },
  contact: { email: "a@b.c", whatsapp: "62811", address: "Bandung", socials: [{ platform: "linkedin", url: "https://linkedin.com/in/andi" }] },
  experience: [{ title: "Dev", place: "PT X", period: "2020", tasks: ["API"], en: { tasks: ["x"] } }],
  settings: { cvTemplate: "ats" },
};
const fake = (rows) => {
  const calls = [];
  return { calls, f: async (url, init) => (calls.push({ url, init }), { ok: true, json: async () => rows }) };
};

test("returns the public profile with the anon key, no phone or internal settings", async () => {
  const { calls, f } = fake([{ id: "s1", data }]);
  const r = await handleProfile({ site: "Andi" }, env, f);
  expect(r.status).toBe(200);
  expect(JSON.parse(calls[0].init.body)).toEqual({ p_key: "andi" });
  expect(calls[0].init.headers.Authorization).toBe("Bearer anon");
  expect(r.json).toMatchObject({ slug: "andi", url: "https://andi.kawancv.web.id", cv_url: "https://andi.kawancv.web.id/cv", name: "Andi", photo: "", location: "Bandung" });
  expect(r.json.experience).toEqual([{ title: "Dev", place: "PT X", period: "2020", tasks: ["API"] }]);
  expect(JSON.stringify(r.json)).not.toMatch(/62811|cvTemplate|settings/);
});

test("custom domain key, unknown site, bad input", async () => {
  expect((await handleProfile({ site: "cv.andi.com" }, env, fake([{ data }]).f)).json.url).toBe("https://cv.andi.com");
  expect((await handleProfile({ site: "nobody" }, env, fake([]).f)).status).toBe(404);
  expect((await handleProfile({ site: "<script>" }, env, fake([]).f)).status).toBe(400);
  expect((await handleProfile({}, env, fake([]).f)).status).toBe(400);
});
