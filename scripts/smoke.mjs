import { keyHeaders } from "../src/lib/server.js";

// Read-only checks against the live SaaS (Supabase + Vercel), for the beta launch checklist.
// Uses only public values (Supabase URL + anon key); writes nothing, sends no email, makes no payment.
// Each check: { group, name, ok, detail }.

const SECRET_RE = /sb_secret_[A-Za-z0-9_-]{8,}|SB-Mid-server-[A-Za-z0-9_-]{8,}|sk-ant-[A-Za-z0-9_-]{8,}|SUPABASE_SERVICE_ROLE|MIDTRANS_SERVER_KEY|RESEND_API_KEY|CRON_SECRET/;
// Tables anon must never read (RLS / grants in schema.sql).
const HIDDEN = ["sites", "payments", "site_messages", "site_revisions", "agencies", "site_editors", "site_invites", "ai_usage", "trial_starts"];

// A JWT in the bundle whose payload says service_role = the server key leaked.
export function leakedServiceJwt(js) {
  for (const [, payload] of js.matchAll(/eyJ[\w-]+\.(eyJ[\w-]+)\.[\w-]+/g)) {
    try {
      if (JSON.parse(Buffer.from(payload, "base64url").toString()).role === "service_role") return true;
    } catch {
      // not a JWT after all
    }
  }
  return false;
}

export async function smoke({ root, supabaseUrl, anonKey, schemaVersion, slug }, f = fetch) {
  const out = [];
  const app = `https://app.${root}`;
  const site = `https://${root}`;
  const check = async (group, name, run) => {
    try {
      const r = await run();
      out.push({ group, name, ok: r === true || r?.ok === true, detail: typeof r === "object" ? r.detail || "" : "" });
    } catch (e) {
      out.push({ group, name, ok: false, detail: e.message });
    }
  };
  const get = async (url, init) => {
    const r = await f(url, { redirect: "follow", ...init });
    return { status: r.status, text: await r.text() };
  };
  const sb = (path, init = {}) => get(`${supabaseUrl}${path}`, { ...init, headers: { ...keyHeaders(anonKey), "content-type": "application/json", ...init.headers } });
  const status = (want, r) => ({ ok: r.status === want, detail: `HTTP ${r.status}` });

  // ---------- Supabase ----------
  await check("Supabase", `skema versi ${schemaVersion}`, async () => {
    const r = await sb("/rest/v1/rpc/cvcms_saas_version", { method: "POST", body: "{}" });
    const v = r.status === 200 ? Number(r.text) : null;
    return { ok: v === schemaVersion, detail: v == null ? `HTTP ${r.status}: jalankan supabase/saas/schema.sql` : `terpasang versi ${v}` };
  });
  await check("Supabase", "pendaftar wajib verifikasi email", async () => {
    const r = await sb("/auth/v1/settings");
    const s = JSON.parse(r.text);
    return { ok: s.mailer_autoconfirm === false, detail: s.mailer_autoconfirm ? "Auth → Email: nyalakan Confirm email" : "" };
  });
  for (const t of HIDDEN) {
    await check("Supabase", `tabel ${t} tertutup untuk publik`, async () => {
      const r = await sb(`/rest/v1/${t}?select=*&limit=1`);
      return { ok: r.status >= 400 || r.text.trim() === "[]", detail: r.status < 400 && r.text.trim() !== "[]" ? "DATA TERBACA tanpa login" : "" };
    });
  }
  await check("Supabase", "katalog paket terbaca, ada masa coba dan paket berbayar", async () => {
    const rows = JSON.parse((await sb("/rest/v1/plan_catalog?select=id,kind,price,active")).text);
    const paid = rows.filter((x) => x.active && x.kind !== "trial" && x.price >= 1000);
    return { ok: rows.some((x) => x.id === "trial") && paid.length > 0, detail: `${paid.length} paket berbayar aktif` };
  });

  // ---------- Vercel: pages, SEO ----------
  await check("Halaman", `${site} terbuka`, async () => {
    const r = await get(site);
    return { ok: r.status === 200 && r.text.includes("KawanCV"), detail: `HTTP ${r.status}` };
  });
  await check("Halaman", `${app}/users terbuka`, async () => status(200, await get(`${app}/users`)));
  await check("Halaman", `${app}/admin terbuka`, async () => status(200, await get(`${app}/admin`)));
  await check("SEO", "robots.txt situs menyebut sitemap", async () => {
    const r = await get(`${site}/robots.txt`);
    return { ok: r.status === 200 && r.text.includes(`Sitemap: ${site}/sitemap.xml`), detail: `HTTP ${r.status}` };
  });
  await check("SEO", "robots.txt dashboard menutup semuanya", async () => {
    const r = await get(`${app}/robots.txt`);
    return { ok: r.status === 200 && /^Disallow: \/$/m.test(r.text), detail: `HTTP ${r.status}` };
  });
  await check("SEO", "sitemap.xml", async () => {
    const r = await get(`${site}/sitemap.xml`);
    return { ok: r.status === 200 && r.text.includes("<urlset"), detail: `HTTP ${r.status}, ${(r.text.match(/<loc>/g) || []).length} alamat` };
  });
  if (slug) {
    await check("Situs tester", `${site}/${slug}`, async () => {
      const r = await sb("/rest/v1/rpc/get_public_site", { method: "POST", body: JSON.stringify({ p_key: slug }) });
      return { ok: r.status === 200 && r.text.trim() !== "[]", detail: r.text.trim() === "[]" ? "belum terbit, masa coba habis, atau dinonaktifkan" : `HTTP ${r.status}` };
    });
    await check("Situs tester", `${site}/${slug}/cv terbuka`, async () => status(200, await get(`${site}/${slug}/cv`)));
    await check("Situs tester", "API profil", async () => {
      const r = await get(`${site}/api/v1/profile?site=${encodeURIComponent(slug)}`);
      return { ok: r.status === 200 && JSON.parse(r.text).slug === slug, detail: `HTTP ${r.status}` };
    });
  }

  // ---------- Vercel: server settings (503 = a variable is missing; no request here is authorized) ----------
  const configured = (path, method, okStatuses, what) =>
    check("Server", `${what} dikonfigurasi`, async () => {
      const r = await get(`${app}${path}`, { method, headers: { "content-type": "application/json" }, body: method === "POST" ? "{}" : undefined });
      return { ok: okStatuses.includes(r.status), detail: r.status === 503 ? `HTTP 503: variabel Vercel belum diisi (${JSON.parse(r.text).error})` : `HTTP ${r.status}` };
    });
  await configured("/api/billing", "POST", [401], "pembayaran Midtrans");
  await configured("/api/midtrans", "POST", [400], "notifikasi Midtrans");
  await configured("/api/ai", "POST", [400, 401], "asisten AI");
  await configured("/api/domain", "GET", [401, 405], "domain sendiri");

  // ---------- Browser bundle ----------
  await check("Keamanan", "tidak ada kunci rahasia di JavaScript browser", async () => {
    const html = (await get(`${app}/users`)).text;
    const files = [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map((m) => m[1]))];
    if (!files.length) return { ok: false, detail: "tidak menemukan file JavaScript" };
    for (const path of files) {
      const js = (await get(`${app}${path}`)).text;
      const m = js.match(SECRET_RE);
      if (m || leakedServiceJwt(js)) return { ok: false, detail: `${path}: ${m ? m[0].slice(0, 16) + "…" : "JWT service_role"}` };
    }
    return { ok: true, detail: `${files.length} file diperiksa` };
  });
  return out;
}
