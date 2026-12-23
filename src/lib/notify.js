// Email the site owner about a new contact message (Pro), via Resend. Called by a Supabase
// Database Webhook on INSERT into site_messages (api/notify.js), which sends our shared secret.
// env: { supabaseUrl, serviceKey, notifySecret, resendKey, notifyFrom, rootDomain }
import { timingSafeEqual } from "node:crypto";
import { reply, supabaseAdmin } from "./server.js";

const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
export const sameSecret = (a = "", b = "") => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const oneLine = (s, max) => String(s || "").replace(/[\r\n]+/g, " ").slice(0, max);

export async function handleMessageNotify({ secret, body = {} }, env, f = fetch) {
  if (!env.notifySecret || !sameSecret(secret, env.notifySecret)) return reply(401, { error: "unauthorized" });
  if (!env.resendKey || !env.notifyFrom || !env.serviceKey) return reply(503, { error: "not configured" });
  const m = body.record;
  if (body.type !== "INSERT" || body.table !== "site_messages" || !m?.site_id) return reply(200, { skipped: "not a new message" });

  const { sb, features } = supabaseAdmin(env, f);
  const sites = await (await sb(`/rest/v1/sites?id=eq.${encodeURIComponent(m.site_id)}&select=owner_id,slug,plan,pro_until,notify_email`)).json();
  const site = Array.isArray(sites) ? sites[0] : null;
  if (!site) return reply(200, { skipped: "no site" });
  if (!(await features(m.site_id)).notify) return reply(200, { skipped: "not in package" });
  if (site.notify_email === false) return reply(200, { skipped: "owner turned emails off" });
  const owner = await sb(`/auth/v1/admin/users/${encodeURIComponent(site.owner_id)}`);
  const to = owner.ok ? (await owner.json()).email : null;
  if (!to) return reply(200, { skipped: "no owner email" });

  const root = env.rootDomain || "kawancv.web.id";
  const name = oneLine(m.name, 100);
  const sent = await f("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.resendKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: env.notifyFrom,
      to: [to],
      ...(EMAIL_RE.test(m.email || "") ? { reply_to: m.email } : {}),
      subject: `Pesan baru dari ${name} di ${root}/${site.slug}`,
      text:
        `${name} <${oneLine(m.email, 200)}> mengirim pesan lewat situs Anda:\n\n${String(m.message || "").slice(0, 5000)}\n\n` +
        `Balas email ini untuk menjawab langsung, atau buka https://app.${root}/users\n`,
    }),
  });
  if (!sent.ok) return reply(502, { error: "email failed" }); // the webhook may retry
  return reply(200, { sent: true });
}
