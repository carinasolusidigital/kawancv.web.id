// Read-only beta checks against production (docs/SAAS-SETUP.md section 6). Public values only, no secrets:
//
//   REACT_APP_SUPABASE_URL=https://xxxx.supabase.co REACT_APP_SUPABASE_ANON_KEY=... \
//     node scripts/smoke-saas.mjs [slug-tester]
//
// Optional: SAAS_ROOT (default kawancv.web.id). Exit code 1 when a check fails.
import fs from "fs";
import { smoke } from "./smoke.mjs";

const supabaseUrl = (process.env.SUPABASE_URL || process.env.REACT_APP_SUPABASE_URL || "").replace(/\/$/, "");
const anonKey = process.env.SUPABASE_ANON_KEY || process.env.REACT_APP_SUPABASE_ANON_KEY;
const root = process.env.SAAS_ROOT || process.env.VITE_SAAS_ROOT_DOMAIN || "kawancv.web.id";
const slug = process.argv[2];
if (!supabaseUrl || !anonKey) {
  console.error("Pakai: REACT_APP_SUPABASE_URL=... REACT_APP_SUPABASE_ANON_KEY=... node scripts/smoke-saas.mjs [slug-tester]");
  process.exit(1);
}
const sql = fs.readFileSync(new URL("../supabase/saas/schema.sql", import.meta.url), "utf8");
const schemaVersion = Number(sql.match(/cvcms_saas_version\(\) returns int language sql immutable as \$\$ select (\d+) \$\$/)[1]);

console.log(`Memeriksa ${root} dan ${supabaseUrl} …\n`);
const results = await smoke({ root, supabaseUrl, anonKey, schemaVersion, slug });
let group = "";
for (const r of results) {
  if (r.group !== group) console.log(`\n${(group = r.group)}`);
  console.log(`  ${r.ok ? "✓" : "✗"} ${r.name}${r.detail ? `  (${r.detail})` : ""}`);
}
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `\n${failed} pemeriksaan GAGAL.` : `\nSemua ${results.length} pemeriksaan lulus.`);
if (!slug) console.log("Tambahkan slug situs tester sebagai argumen untuk ikut memeriksa halaman publik dan API profil.");
console.log("Belum diperiksa skrip ini (cek manual): pembayaran sungguhan, email masuk, domain sendiri, cron, SMTP, kunci Midtrans Production.");
process.exit(failed ? 1 : 0);
