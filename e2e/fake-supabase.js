// Visual tests only: a fake Supabase client, so every page renders the same data without a backend.
// URL switches: ?keluar (signed out), ?baru (no site yet), ?pesan (3 unread messages), ?surat (a package with letters, one saved), ?peran=operator (admin), ?tpl= / ?cvt= (public site and CV template).
import defaultContent from "../src/data/defaultContent";

const now = "2026-12-01T08:15:00.000Z";
const params = () => new URLSearchParams(location.search);
const site = {
  id: "11111111-2222-3333-4444-555555555555", owner_id: "u1", slug: "andi", custom_domain: null, domain_verified_at: null, plan: "pro", pro_until: null,
  trial_used_at: null, trial_until: "2026-12-20T00:00:00.000Z", status: "active", published_at: now, updated_at: now, showcase: false, showcase_ok: false,
  notify_email: true, draft: defaultContent, published: defaultContent,
};
const rows = {
  admin_metrics: [{ users: 128, signups_7d: 14, sites: 131, published: 97, active_7d: 41, pro: 36, agencies: 3, revenue_30d: 8940000, cv_clicks_30d: 312, visits_30d: 5210, ai_requests_30d: 640, new_sites_30d: 22, activated_30d: 10, trial_ended_90d: 60, converted_90d: 3, churned_30d: 1, paid_orders_30d: 41, live_sites: 84 }],
  admin_users: [
    { user_id: "u1", email: "andi@contoh.com", signed_up_at: now, last_sign_in_at: now, sites: 1, paid_sites: 1, paid_total: 249000, agency_until: null, role: "", package: "pro" },
    { user_id: "u2", email: "tester@contoh.com", signed_up_at: now, last_sign_in_at: now, sites: 1, paid_sites: 0, paid_total: 0, agency_until: null, role: "tester", package: "trial" },
  ],
  admin_feedback: [
    { id: 1, kind: "feedback", page: "Portofolio", message: "Bisa tambah urutan portofolio dengan seret? Saya punya 12 karya.", detail: "Mozilla/5.0 (Linux; Android 14)", email: "andi@contoh.com", slug: "andi", created_at: now },
    { id: 2, kind: "error", page: "/users#theme", message: "Cannot read properties of undefined (reading 'accent')", detail: "TypeError: Cannot read properties of undefined\n    at LookSettings (index.js:1:2)", email: "andi@contoh.com", slug: "andi", created_at: now },
    { id: 3, kind: "error", page: "/users#theme", message: "Cannot read properties of undefined (reading 'accent')", detail: "", email: "tester@contoh.com", slug: "tester", created_at: now },
  ],
  admin_revenue: [{ month: "2026-12-01", paid: 12, revenue: 2988000 }],
  admin_payments: [
    { order_id: "KCV-2612-0001", created_at: "2026-12-23T07:00:00.000Z", paid_at: null, period: "once", plan: "pro", amount: 251500, status: "pending", method: "manual", method_name: "Transfer BCA", proof_path: "u1/KCV-2612-0001.png", proof_at: "2026-12-23T07:02:00.000Z", note: null, email: "andi@contoh.com", slug: "andi" },
    { order_id: "KCV-2611-0042", created_at: "2026-11-02T03:00:00.000Z", paid_at: "2026-11-02T03:05:00.000Z", period: "once", plan: "pro", amount: 249000, status: "paid", method: "midtrans", proof_path: null, proof_at: null, note: null, email: "budi@contoh.com", slug: "budi" },
  ],
};

const letter = {
  id: 1, title: "Staf Administrasi – PT Maju Bersama", updated_at: now,
  data: {
    company: "PT Maju Bersama", position: "Staf Administrasi", recipient: "HRD Manager", address: "Jl. Asia Afrika No. 8, Bandung", city: "Bandung", date: "2026-12-24",
    body: "Dengan hormat,\n\nMelalui surat ini, saya bermaksud mengajukan lamaran pekerjaan untuk posisi Staf Administrasi di PT Maju Bersama.\n\nSaya memiliki pengalaman sebagai Admin Kantor di CV Sentosa (2022–2025). Keahlian yang saya kuasai antara lain Excel, pengarsipan, dan korespondensi.\n\nBesar harapan saya untuk dapat mengikuti tahap seleksi berikutnya. Atas perhatian Bapak/Ibu, saya ucapkan terima kasih.",
  },
};

// Every call returns a promise that also has .abortSignal(), like the real query builder.
const ok = (data) => Object.assign(Promise.resolve({ data, error: null, count: Array.isArray(data) ? data.length : 0 }), { abortSignal() { return this; } });

function query(table) {
  const data = table === "sites" ? (params().has("baru") ? [] : [site])
    : table === "site_messages" && params().has("pesan") ? [1, 2, 3].map((i) => ({ id: `m${i}`, site_id: site.id, name: `Pengirim ${i}`, email: `p${i}@contoh.com`, message: "Halo, saya tertarik bekerja sama.", read: false, created_at: now }))
    : table === "site_letters" && params().has("surat") ? [letter]
    : table === "feature_flags" ? [{ key: "templates-2026-12", name: "Templat Desember 2026", description: "4 templat baru.", status: "all" }]
    : [];
  const q = new Proxy({}, { get: (_, p) => {
    if (p === "then") return (a, b) => ok(data).then(a, b);
    if (p === "single" || p === "maybeSingle") return () => ok(data[0] || null);
    return () => q;
  } });
  return q;
}

function rpc(name) {
  const u = params();
  if (name === "get_public_site") {
    return ok([{ id: site.id, data: { ...defaultContent, template: u.get("tpl") || defaultContent.template, settings: { ...defaultContent.settings, cvTemplate: u.get("cvt") || "ats" } } }]);
  }
  if (name === "cvcms_saas_version") return ok(44);
  if (name === "my_role") return ok(u.get("peran") || "");
  if (name === "site_plan") return ok([{ package: "pro", lifetime: true, credit: 249000, features: u.has("surat") ? { letters: true } : null }]);
  return ok(rows[name] ?? (name.startsWith("admin_") || name.startsWith("list_") ? [] : null));
}

export const supabase = {
  from: query,
  rpc,
  storage: { from: () => ({ list: () => ok([]), getPublicUrl: () => ({ data: { publicUrl: "" } }), upload: () => ok({}), remove: () => ok([]), createSignedUrl: () => ok({ signedUrl: "/e2e/fixtures/bukti.png" }) }) },
  auth: {
    getSession: () => ok({ session: params().has("keluar") ? null : { access_token: "x", user: { id: "u1", email: "andi@contoh.com", app_metadata: { role: params().get("peran") || "" } } } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: () => ok(null), signInWithPassword: () => ok({}), signUp: () => ok({}), resetPasswordForEmail: () => ok({}),
  },
};
