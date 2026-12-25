// Pro payments via Midtrans Snap (SaaS): logic behind api/billing.js (checkout) and api/midtrans.js
// (payment notification). Each package is paid once; it runs for its months (v22) or for good.
// env: { supabaseUrl, anonKey, serviceKey, midtransServerKey, midtransProduction }
import { createHash, timingSafeEqual } from "node:crypto";
import { durationLabel, periodOf } from "./plans.js";
import { reply, supabaseAdmin } from "./server.js";

const snapUrl = (env) => `https://app${env.midtransProduction ? "" : ".sandbox"}.midtrans.com/snap/v1/transactions`;

// Signed-in owner picks a period -> a pending payment row -> Midtrans hosted payment page URL.
export async function handleCheckout({ token, body = {}, origin, site: siteId }, env, f = fetch) {
  if (!env.serviceKey || !env.midtransServerKey) return reply(503, { error: "Pembayaran belum dikonfigurasi oleh operator." });
  const { sb, getUser, findSite } = supabaseAdmin(env, f);
  const user = await getUser(token);
  if (!user) return reply(401, { error: "Sesi berakhir. Silakan masuk lagi." });
  const planId = typeof body.plan === "string" ? body.plan : "";
  if (!planId) return reply(400, { error: "Pilih paket." });
  // v20: the operator can switch Midtrans off (orders already made still settle through handleMidtrans).
  const set = await sb("/rest/v1/payment_settings?select=midtrans_enabled");
  if (set.ok && (await set.json())[0]?.midtrans_enabled === false) return reply(403, { error: "Pembayaran otomatis sedang dinonaktifkan. Pilih metode transfer manual." });
  const site = await findSite(user, siteId, "id,slug,status");
  if (!site) return reply(404, { error: "Buat situs terlebih dahulu." });
  if (site.status === "suspended") return reply(403, { error: "Situs sedang dinonaktifkan." });
  // Each checkout calls Midtrans and leaves a pending row: at most 5 unpaid ones per site in an hour.
  const since = new Date(Date.now() - 3600e3).toISOString();
  const open = await sb(`/rest/v1/payments?site_id=eq.${site.id}&method=eq.midtrans&status=eq.pending&created_at=gte.${since}&select=order_id`);
  if (!open.ok) return reply(502, { error: "Gagal memeriksa pesanan. Coba lagi." });
  if ((await open.json()).length >= 5) return reply(429, { error: "Terlalu banyak pesanan yang belum dibayar. Selesaikan salah satunya atau coba lagi nanti." });

  // v16: the price after the upgrade credit, from the SQL (cvcms_quote): a lower or equal package is refused.
  const q = await sb("/rest/v1/rpc/cvcms_quote", { method: "POST", body: JSON.stringify({ p_site: site.id, p_plan: planId }) });
  const quote = q.ok ? (await q.json())[0] : null;
  if (!quote) {
    const why = q.ok ? null : await q.json().catch(() => null);
    return reply(400, { error: why?.code === "P0001" ? why.message : "Paket ini tidak tersedia. Muat ulang halaman lalu pilih lagi." });
  }
  const amount = quote.price;
  const period = periodOf(quote.kind, "once");
  const plan = { id: planId, max_sites: quote.sites };
  const orderId = `kcv-${site.id.slice(0, 8)}-${Date.now().toString(36)}`;
  const saved = await sb("/rest/v1/payments", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ order_id: orderId, site_id: site.id, period, plan: plan.id, sites: plan.max_sites, amount, months: quote.months ?? null, days: quote.days ?? null, credit: quote.credit || 0 }),
  });
  if (!saved.ok) return reply(502, { error: "Gagal membuat tagihan. Coba lagi." });

  const snap = await f(snapUrl(env), {
    method: "POST",
    headers: { Authorization: "Basic " + btoa(env.midtransServerKey + ":"), Accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({
      transaction_details: { order_id: orderId, gross_amount: amount },
      item_details: [{ id: plan.id, price: amount, quantity: 1, name: `KawanCV ${quote.name} ${quote.credit ? "(upgrade)" : durationLabel(quote.months, quote.days)}`.slice(0, 50) }],
      customer_details: { email: user.email },
      callbacks: { finish: `${origin}/users?bayar=selesai` },
    }),
  });
  if (!snap.ok) return reply(502, { error: "Midtrans tidak dapat dihubungi. Coba lagi." });
  const { redirect_url } = await snap.json();
  return reply(200, { redirect_url, order_id: orderId });
}

const sha512 = (s) => createHash("sha512").update(s).digest("hex");
const sameHex = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// Midtrans transaction_status -> our payment status. Others (pending, refund, ...) change nothing.
function statusOf(n) {
  if (n.transaction_status === "settlement") return "paid";
  if (n.transaction_status === "capture") return n.fraud_status === "accept" ? "paid" : null; // "challenge": wait
  if (n.transaction_status === "expire") return "expired";
  if (["deny", "cancel", "failure"].includes(n.transaction_status)) return "failed";
  return null;
}

// Midtrans HTTP notification. Trusted only if the signature (which includes our server key) matches.
export async function handleMidtrans(n = {}, env, f = fetch) {
  if (!env.serviceKey || !env.midtransServerKey) return reply(503, { error: "not configured" });
  const { order_id, status_code, gross_amount, signature_key } = n;
  if (![order_id, status_code, gross_amount, signature_key].every((v) => typeof v === "string")) return reply(400, { error: "bad request" });
  if (!sameHex(sha512(order_id + status_code + gross_amount + env.midtransServerKey), signature_key)) return reply(401, { error: "bad signature" });

  const status = statusOf(n);
  if (!status) return reply(200, { ok: true, ignored: n.transaction_status });
  const { sb } = supabaseAdmin(env, f);
  const res = await sb("/rest/v1/rpc/cvcms_apply_payment", {
    method: "POST",
    body: JSON.stringify({ p_order: order_id, p_status: status, p_amount: Math.round(Number(gross_amount)), p_raw: n }),
  });
  if (!res.ok) return reply(500, { error: "db" }); // Midtrans retries non-2xx
  return reply(200, { ok: true, result: await res.json() });
}
