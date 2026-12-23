import { DEFAULT_PLANS, TRIAL_FEATURES, isPro } from "./plans";
import { handleMessageNotify } from "./notify";

const env = { supabaseUrl: "https://sb.test", serviceKey: "service", notifySecret: "s3cret", resendKey: "re_key", notifyFrom: "KawanCV <notifikasi@kawancv.web.id>", rootDomain: "kawancv.web.id" };
const later = new Date(Date.now() + 864e5).toISOString();

function world(site = { owner_id: "u1", slug: "andi", plan: "pro", pro_until: later }) {
  const state = { emails: [], log: [] };
  const res = (status, json) => ({ ok: status < 300, status, json: async () => json });
  const f = async (url, init = {}) => {
    const u = new URL(url);
    state.log.push({ host: u.host, auth: init.headers?.Authorization });
    if (u.pathname === "/rest/v1/sites") return res(200, site ? [site] : []);
    if (u.pathname === "/rest/v1/rpc/cvcms_site_features") return res(200, isPro(site) ? DEFAULT_PLANS.pro.features : TRIAL_FEATURES);

    if (u.pathname === "/auth/v1/admin/users/u1") return res(200, { email: "andi@contoh.com" });
    if (u.host === "api.resend.com") return state.emails.push(JSON.parse(init.body)), res(200, { id: "e1" });
    throw new Error(`unexpected ${url}`);
  };
  return { state, f };
}
const event = (record) => ({ type: "INSERT", table: "site_messages", record: { site_id: "s1", name: "Budi", email: "budi@contoh.com", message: "Halo", ...record } });

test("Pro owner gets the message by email, reply goes to the visitor", async () => {
  const { state, f } = world();
  const r = await handleMessageNotify({ secret: "s3cret", body: event() }, env, f);
  expect(r.json).toEqual({ sent: true });
  expect(state.emails[0]).toMatchObject({ to: ["andi@contoh.com"], reply_to: "budi@contoh.com", subject: "Pesan baru dari Budi di kawancv.web.id/andi" });
  expect(state.emails[0].text).toContain("Halo");
  expect(state.log.filter((l) => l.host === "api.resend.com").every((l) => l.auth === "Bearer re_key")).toBe(true);
});

test("wrong secret, free plan and expired Pro send nothing", async () => {
  const w = world();
  expect((await handleMessageNotify({ secret: "nope", body: event() }, env, w.f)).status).toBe(401);
  const free = world({ owner_id: "u1", slug: "andi", plan: "free", pro_until: null });
  expect((await handleMessageNotify({ secret: "s3cret", body: event() }, env, free.f)).json.skipped).toBe("not in package");
  const expired = world({ owner_id: "u1", slug: "andi", plan: "pro", pro_until: "2020-01-01T00:00:00Z" });
  await handleMessageNotify({ secret: "s3cret", body: event() }, env, expired.f);
  const off = world({ owner_id: "u1", slug: "andi", plan: "pro", pro_until: later, notify_email: false });
  expect((await handleMessageNotify({ secret: "s3cret", body: event() }, env, off.f)).json.skipped).toMatch(/off/);
  expect([...w.state.emails, ...free.state.emails, ...expired.state.emails, ...off.state.emails]).toEqual([]);
});

test("visitor input cannot inject headers", async () => {
  const { state, f } = world();
  await handleMessageNotify({ secret: "s3cret", body: event({ name: "Budi\r\nBcc: x@evil.co", email: "bad\nBcc: x@evil.co" }) }, env, f);
  expect(state.emails[0].subject).not.toMatch(/[\r\n]/);
  expect(state.emails[0].reply_to).toBeUndefined();
});
