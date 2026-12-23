// Creates (or resets) the operator account and a tester account in the SaaS Supabase project.
//
//   SUPABASE_URL=https://xxxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=... \
//     node scripts/create-accounts.mjs admin@domain-anda.com tester@domain-anda.com [slug-tester]
//
// Admin: app_metadata.role = "operator" (panel /admin/operator). Tester: one site on a year of the Agency plan.
// Passwords are random and printed once; running again resets them. Nothing is written to disk.
import { setupAccounts } from "./accounts.mjs";

const url = (process.env.SUPABASE_URL || process.env.REACT_APP_SUPABASE_URL || "").replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const [adminEmail, testerEmail, testerSlug] = process.argv.slice(2);
if (!url || !key || !adminEmail || !testerEmail) {
  console.error("Pakai: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/create-accounts.mjs <email-admin> <email-tester> [slug-tester]");
  console.error(`Terbaca: SUPABASE_URL ${url ? "ada" : "KOSONG"}, SUPABASE_SERVICE_ROLE_KEY ${key ? "ada" : "KOSONG"}, email admin ${adminEmail || "KOSONG"}, email tester ${testerEmail || "KOSONG"}`);
  process.exit(1);
}
console.log(`Menghubungi ${url} …`);
try {
  const { admin, tester } = await setupAccounts({ url, key, adminEmail, testerEmail, testerSlug });
  console.log(`\nAdmin (operator) ${admin.created ? "dibuat" : "diperbarui"}`);
  console.log(`  email    : ${admin.email}\n  password : ${admin.password}\n  panel    : /admin/operator`);
  console.log(`\nTester ${tester.created ? "dibuat" : "diperbarui"}`);
  console.log(`  email    : ${tester.email}\n  password : ${tester.password}\n  situs    : ${tester.slug} (Agensi sampai ${tester.until.slice(0, 10)})`);
  console.log("\nSimpan password di password manager. Menjalankan skrip ini lagi akan mengganti password keduanya.\n");
} catch (e) {
  console.error("Gagal:", e.message);
  process.exit(1);
}
