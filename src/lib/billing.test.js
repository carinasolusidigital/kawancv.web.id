import { catalogFrom } from "./plans";
import { createHash } from "node:crypto";
import { handleCheckout, handleMidtrans } from "./billing";

const env = { supabaseUrl: "https://sb.test", anonKey: "anon", serviceKey: "service", midtransServerKey: "SB-Mid-server-xyz" };

function world({ site = { id: "1234567890ab", slug: "andi", status: "active" }, snapOk = true, catalog = [], midtrans = true, pending = 0 } = {}) {
  const state = { payments: [], snap: null, rpc: null, log: [] };
  const res = (status, json) => ({ ok: status < 300, status, json: async () => json });
  const f = async (url, init = {}) => {
    const u = new URL(url);
    const method = init.method || "GET";
    const body = init.body ? JSON.parse(init.body) : undefined;
    state.log.push({ host: u.host, auth: init.headers?.Authorization });
    if (u.pathname === "/auth/v1/user") return init.headers.Authorization === "Bearer good" ? res(200, { id: "u1", email: "andi@contoh.com" }) : res(401, {});
    if (u.pathname === "/rest/v1/sites") return res(200, site ? [{ owner_id: "u1", ...site }] : []);
    if (u.pathname === "/rest/v1/rpc/cvcms_quote") {
      // like the SQL: the active package's price minus the credit (0 here)
      const c = catalogFrom(catalog).find((x) => x.id === body.p_plan && x.active && x.kind !== "trial");
      return c ? res(200, [{ price: c.price, kind: c.kind, sites: c.max_sites, name: c.name, months: c.months ?? null, credit: 0 }]) : res(400, { code: "P0001", message: "Paket ini tidak tersedia. Muat ulang halaman lalu pilih lagi." });
    }
    if (u.pathname === "/rest/v1/payments" && method === "POST") return state.payments.push(body), res(201, null);
    if (u.pathname === "/rest/v1/payments") return res(200, Array.from({ length: pending }, (_, i) => ({ order_id: `p${i}` })));
    if (u.pathname === "/rest/v1/payment_settings") return res(200, [{ midtrans_enabled: midtrans }]);
    if (u.host === "app.sandbox.midtrans.com") {
      state.snap = { body, auth: init.headers.Authorization };
      return snapOk ? res(201, { token: "t", redirect_url: "https://app.sandbox.midtrans.com/snap/v4/redirection/t" }) : res(500, {});
    }
    if (u.pathname === "/rest/v1/rpc/cvcms_apply_payment") return (state.rpc = body), res(200, "paid");
    throw new Error(`unexpected ${method} ${url}`);
  };
  return { state, f };
}

test("checkout: pending payment row, then the Midtrans payment page", async () => {
  const { state, f } = world();
  const r = await handleCheckout({ token: "good", body: { plan: "pro" }, origin: "https://app.kawancv.web.id" }, env, f);
  expect(r.status).toBe(200);
  expect(r.json.redirect_url).toContain("midtrans.com");
  expect(state.payments).toEqual([{ order_id: r.json.order_id, site_id: "1234567890ab", period: "once", plan: "pro", sites: null, amount: 100000, months: 12, days: null, credit: 0 }]);
  expect(state.snap.body.transaction_details).toEqual({ order_id: r.json.order_id, gross_amount: 100000 });
  expect(state.snap.body.callbacks.finish).toBe("https://app.kawancv.web.id/users?bayar=selesai");
  expect(state.snap.auth).toBe("Basic " + btoa("SB-Mid-server-xyz:"));
  expect(r.json.order_id.length).toBeLessThanOrEqual(50); // Midtrans limit
  // each secret only goes to its own service
  expect(state.log.filter((l) => l.host.includes("midtrans")).every((l) => l.auth !== "Bearer service")).toBe(true);
});

test("checkout charges the operator's price and name; falls back to the defaults", async () => {
  const set = world({ catalog: [{ id: "pro", name: "Premium", price: 399000 }] });
  await handleCheckout({ token: "good", body: { plan: "pro" }, origin: "https://app.kawancv.web.id" }, env, set.f);
  expect(set.state.payments[0].amount).toBe(399000);
  expect(set.state.snap.body.item_details[0]).toMatchObject({ price: 399000, name: "KawanCV Premium 1 tahun" });
  const seeded = world({ catalog: [] });
  await handleCheckout({ token: "good", body: { plan: "agency" }, origin: "https://app.kawancv.web.id" }, env, seeded.f);
  expect(seeded.state.payments[0]).toMatchObject({ amount: 1490000, period: "agency-once", sites: 10 });
});

test("checkout of an operator-added package records its kind and site count; hidden packages can't be bought", async () => {
  const catalog = [
    { id: "agensi-besar", kind: "agency", name: "Agensi Besar", price: 2900000, max_sites: 25, active: true },
    { id: "pro-lama", kind: "pro", name: "Pro Lama", price: 190000, active: false },
  ];
  const w = world({ catalog });
  const r = await handleCheckout({ token: "good", body: { plan: "agensi-besar" }, origin: "https://x.id" }, env, w.f);
  expect(r.status).toBe(200);
  expect(w.state.payments[0]).toMatchObject({ period: "agency-once", plan: "agensi-besar", sites: 25, amount: 2900000 });
  expect(w.state.snap.body.item_details[0].name).toBe("KawanCV Agensi Besar selamanya");
  expect((await handleCheckout({ token: "good", body: { plan: "pro-lama" } }, env, w.f)).status).toBe(400);
  expect(w.state.payments).toHaveLength(1);
});

test("checkout refuses bad input and unconfigured server", async () => {
  const { f } = world();
  expect((await handleCheckout({ token: "bad", body: { plan: "pro" } }, env, f)).status).toBe(401);
  expect((await handleCheckout({ token: "good", body: { period: "year" } }, env, f)).status).toBe(400); // no package named
  expect((await handleCheckout({ token: "good", body: { plan: "pro" } }, { ...env, midtransServerKey: "" }, f)).status).toBe(503);
  const suspended = world({ site: { id: "1234567890ab", slug: "andi", status: "suspended" } });
  expect((await handleCheckout({ token: "good", body: { plan: "pro" } }, env, suspended.f)).status).toBe(403);
});

const signed = (n, key = env.midtransServerKey) => ({
  ...n,
  signature_key: createHash("sha512").update(n.order_id + n.status_code + n.gross_amount + key).digest("hex"),
});

test("notification with a valid signature applies the payment", async () => {
  const { state, f } = world();
  const n = signed({ order_id: "kcv-1", status_code: "200", gross_amount: "29000.00", transaction_status: "settlement" });
  const r = await handleMidtrans(n, env, f);
  expect(r.status).toBe(200);
  expect(state.rpc).toMatchObject({ p_order: "kcv-1", p_status: "paid", p_amount: 29000 });
});

test("forged or tampered notifications are refused", async () => {
  const { state, f } = world();
  const forged = signed({ order_id: "kcv-1", status_code: "200", gross_amount: "29000.00", transaction_status: "settlement" }, "guess");
  expect((await handleMidtrans(forged, env, f)).status).toBe(401);
  const tampered = { ...signed({ order_id: "kcv-1", status_code: "200", gross_amount: "1.00", transaction_status: "settlement" }), gross_amount: "29000.00" };
  expect((await handleMidtrans(tampered, env, f)).status).toBe(401);
  expect((await handleMidtrans({ order_id: "kcv-1" }, env, f)).status).toBe(400);
  expect(state.rpc).toBeNull();
});

test.each([
  ["capture", "accept", "paid"],
  ["capture", "challenge", null],
  ["pending", undefined, null],
  ["expire", undefined, "expired"],
  ["deny", undefined, "failed"],
])("status %s/%s -> %s", async (transaction_status, fraud_status, want) => {
  const { state, f } = world();
  await handleMidtrans(signed({ order_id: "kcv-1", status_code: "200", gross_amount: "29000.00", transaction_status, fraud_status }), env, f);
  expect(state.rpc?.p_status ?? null).toBe(want);
});

test("checkout is refused when the operator switched Midtrans off, and after 5 unpaid orders in an hour", async () => {
  const off = world({ midtrans: false });
  const r = await handleCheckout({ token: "good", body: { plan: "pro" }, origin: "https://app.kawancv.web.id" }, env, off.f);
  expect(r.status).toBe(403);
  expect(r.json.error).toContain("dinonaktifkan");
  expect(off.state.payments).toEqual([]);
  const busy = world({ pending: 5 });
  const r2 = await handleCheckout({ token: "good", body: { plan: "pro" }, origin: "https://app.kawancv.web.id" }, env, busy.f);
  expect(r2.status).toBe(429);
  expect(busy.state.snap).toBeNull(); // Midtrans not called
  expect((await handleCheckout({ token: "good", body: { plan: "pro" }, origin: "https://app.kawancv.web.id" }, env, world({ pending: 4 }).f)).status).toBe(200);
});
