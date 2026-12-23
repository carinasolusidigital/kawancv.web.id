// Account deletion (SaaS): server-side logic behind api/account.js. Same shape as domains.js:
// pure apart from the injected fetch, env passed in by the caller.
import { handleDomain } from "./domains.js";
import { reply, supabaseAdmin } from "./server.js";

// Site files, and payment proofs (bank details): both go with the account.
const BUCKETS = ["media", "payment-proofs"];

export async function handleDeleteAccount({ token }, env, f = fetch) {
  if (!env.serviceKey || !env.supabaseUrl) return reply(503, { error: "Hapus akun belum dikonfigurasi oleh operator." });
  const { sb, getUser } = supabaseAdmin(env, f);
  const user = await getUser(token);
  if (!user) return reply(401, { error: "Sesi berakhir. Silakan masuk lagi." });
  const sites = await (await sb(`/rest/v1/sites?owner_id=eq.${encodeURIComponent(user.id)}&select=id,custom_domain`)).json();

  for (const site of Array.isArray(sites) ? sites : []) {
    // Free the custom domain on Vercel so someone else can use it.
    if (site.custom_domain && env.vercelToken && env.vercelProject) await handleDomain({ method: "DELETE", token, site: site.id }, env, f);

    // Every file under "<site id>/" (folders come back with id null).
    for (const BUCKET of BUCKETS) {
      const files = [];
      const walk = async (prefix) => {
        for (let offset = 0; ; offset += 1000) {
          const res = await sb(`/storage/v1/object/list/${BUCKET}`, { method: "POST", body: JSON.stringify({ prefix, limit: 1000, offset }) });
          if (!res.ok) throw new Error(`storage list ${res.status}`);
          const items = await res.json();
          for (const it of items) {
            if (it.id === null) await walk(`${prefix}/${it.name}`);
            else files.push(`${prefix}/${it.name}`);
          }
          if (items.length < 1000) return;
        }
      };
      await walk(site.id);
      for (let i = 0; i < files.length; i += 1000) {
        const res = await sb(`/storage/v1/object/${BUCKET}`, { method: "DELETE", body: JSON.stringify({ prefixes: files.slice(i, i + 1000) }) });
        if (!res.ok) throw new Error(`storage delete ${res.status}`);
      }
    }
  }

  // Deleting the user cascades to sites, messages, visits, revisions and reports.
  const del = await sb(`/auth/v1/admin/users/${encodeURIComponent(user.id)}`, { method: "DELETE" });
  if (!del.ok) return reply(502, { error: "Akun gagal dihapus. Coba lagi." });
  return reply(200, { deleted: true });
}
