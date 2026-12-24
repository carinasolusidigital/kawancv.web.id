// Daily cron (api/cron.js, Vercel Cron): emails owners 7 days and 1 day before the 30-day trial, Pro, or an
// Agency/Institution plan ends, and the one-time v23 notice that a lifetime Pro became 12 months. Each reminder is recorded in reminders_sent so it goes out once.
// env: { supabaseUrl, serviceKey, cronSecret, resendKey, notifyFrom, rootDomain }
import { sameSecret } from "./notify.js";
import { reply, supabaseAdmin } from "./server.js";

const when = { "7d": "dalam 7 hari", "1d": "besok" };
const fmt = (d) => new Date(d).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });

export function reminderEmail(r, root) {
  if (r.kind === "change") return changeEmail(r, root);
  const agency = r.key.startsWith("agency:");
  const plan = agency ? `Paket ${r.subject}` : r.key.startsWith("trial:") ? "Masa coba gratis" : r.trial ? "Masa coba Pro" : "Pro";
  const what = agency ? "akun Anda" : `${root}/${r.subject}`;
  return {
    subject: `${plan} untuk ${what} berakhir ${when[r.kind]}`,
    text:
      `${plan} untuk ${what} berakhir ${when[r.kind]} (${fmt(r.ends_at)}).\n\n` +
      `Setelah itu ${agency ? "situs-situs Anda" : "situs Anda"} tidak bisa dibuka publik sampai dibayar. Isinya tidak dihapus dan langsung tampil lagi setelah pembayaran.\n\n` +
      `${agency || !r.key.startsWith("trial:") ? "Perpanjang" : "Bayar Pro"} di https://app.${root}/users (menu Paket).\n\nSalam,\nKawanCV\n`,
  };
}

// v23: once per site whose "for good" Pro became 12 months (v22); ends_at already includes the 30-day grace.
function changeEmail(r, root) {
  return {
    subject: `Perubahan paket Pro untuk ${root}/${r.subject}`,
    text:
      `Paket Pro sekarang berlaku 1 tahun sejak pembayaran, tidak lagi selamanya. Paket Pro untuk ${root}/${r.subject} aktif sampai ${fmt(r.ends_at)}.\n\n` +
      `Setelah tanggal itu situs Anda tidak bisa dibuka publik sampai diperpanjang. Isinya tidak dihapus dan langsung tampil lagi setelah pembayaran. ` +
      `Tidak ada tagihan otomatis. Kami akan mengingatkan Anda lagi 7 hari dan 1 hari sebelum masa aktif berakhir.\n\n` +
      `Perpanjang di https://app.${root}/users (menu Paket). Ada pertanyaan? Balas email ini.\n\nSalam,\nKawanCV\n`,
  };
}

export async function handleReminders({ secret }, env, f = fetch) {
  if (!env.cronSecret || !sameSecret(secret, env.cronSecret)) return reply(401, { error: "unauthorized" });
  if (!env.serviceKey || !env.resendKey || !env.notifyFrom) return reply(503, { error: "not configured" });
  const { sb } = supabaseAdmin(env, f);
  const due = await sb("/rest/v1/rpc/cvcms_due_reminders", { method: "POST", body: "{}" });
  if (!due.ok) return reply(502, { error: `due ${due.status}` });
  const root = env.rootDomain || "kawancv.web.id";
  let sent = 0;
  let failed = 0;
  for (const r of await due.json()) {
    const mail = await f("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.resendKey}`, "content-type": "application/json" },
      body: JSON.stringify({ from: env.notifyFrom, to: [r.email], ...reminderEmail(r, root) }),
    });
    if (!mail.ok) {
      failed++; // not recorded: tomorrow's run tries again while it's still due
      continue;
    }
    await sb("/rest/v1/reminders_sent", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify({ key: r.key }) });
    sent++;
  }
  return reply(200, { sent, failed });
}
