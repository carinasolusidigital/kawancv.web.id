// Creates (or resets) the operator account and a tester account in the SaaS Supabase project.
//
//   SUPABASE_URL=https://xxxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=... \
//     node scripts/create-accounts.mjs admin@domain-anda.com tester@domain-anda.com [slug-tester]
//
// Admin: app_metadata.role = "operator" (panel /admin/operator).
// Tester: an ordinary user with one site and a year of the Agency plan, so every Pro/Agency feature can be tried.
// Passwords are random and printed once; running again resets them. Nothing is written to disk.
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";

export const newPassword = () => randomBytes(18).toString("base64url");

export async function setupAccounts({ url, key, adminEmail, testerEmail, testerSlug = "uji-coba" }, f = fetch, password = newPassword) {
  const call = async (path, init = {}) => {
    const res = await f(`${url}${path}`, {
      ...init,
      headers: { apikey: key, Authorization: `Bearer ${key}`, "content-type": "application/json", ...init.headers },
    });
    const text = await res.text();
    const json = text ? JSON.parse(text) : null;
    if (!res.ok) throw new Error(`${init.method || "GET"} ${path.split("?")[0]}: ${res.status} ${json?.msg || json?.message || text}`);
    return json;
  };

  // Existing user by email (admin API has no email filter: page through).
  const findUser = async (email) => {
    for (let page = 1; ; page++) {
      const { users } = await call(`/auth/v1/admin/users?page=${page}&per_page=1000`);
      const u = users.find((x) => x.email?.toLowerCase() === email.toLowerCase());
      if (u || users.length < 1000) return u || null;
    }
  };
  const upsertUser = async (email, appMeta) => {
    const pw = password();
    const fields = { password: pw, email_confirm: true, app_metadata: appMeta };
    const found = await findUser(email);
    const user = found
      ? await call(`/auth/v1/admin/users/${found.id}`, { method: "PUT", body: JSON.stringify(fields) })
      : await call("/auth/v1/admin/users", { method: "POST", body: JSON.stringify({ email, ...fields }) });
    return { id: user.id, email, password: pw, created: !found };
  };

  const admin = await upsertUser(adminEmail, { role: "operator" });
  const tester = await upsertUser(testerEmail, { role: "tester" }); // label only; grants nothing by itself

  // Tester's site and Agency year. The service key bypasses RLS and the site limit.
  let [site] = await call(`/rest/v1/sites?owner_id=eq.${tester.id}&select=id,slug&order=created_at&limit=1`);
  if (!site) {
    [site] = await call("/rest/v1/sites?select=id,slug", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ owner_id: tester.id, slug: testerSlug }),
    });
  }
  const until = new Date(Date.now() + 365 * 864e5).toISOString();
  await call("/rest/v1/agencies", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ user_id: tester.id, until }),
  });
  await call(`/rest/v1/sites?owner_id=eq.${tester.id}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ plan: "business", pro_until: until }),
  });
  return { admin, tester: { ...tester, slug: site.slug, until } };
}

// CLI
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const url = (process.env.SUPABASE_URL || process.env.REACT_APP_SUPABASE_URL || "").replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const [adminEmail, testerEmail, testerSlug] = process.argv.slice(2);
  if (!url || !key || !adminEmail || !testerEmail) {
    console.error("Pakai: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/create-accounts.mjs <email-admin> <email-tester> [slug-tester]");
    process.exit(1);
  }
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
}
