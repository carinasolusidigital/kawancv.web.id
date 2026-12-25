// Server-only settings for the SaaS functions in api/. Files starting with "_" are not deployed as functions.
// None of these are VITE_/REACT_APP_ prefixed except the public Supabase URL/anon key, so secrets never reach the browser.
export const env = () => ({
  supabaseUrl: process.env.REACT_APP_SUPABASE_URL,
  anonKey: process.env.REACT_APP_SUPABASE_ANON_KEY,
  serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  vercelToken: process.env.SAAS_VERCEL_TOKEN,
  vercelProject: process.env.SAAS_VERCEL_PROJECT_ID,
  vercelTeam: process.env.SAAS_VERCEL_TEAM_ID,
  rootDomain: process.env.VITE_SAAS_ROOT_DOMAIN,
  midtransServerKey: process.env.MIDTRANS_SERVER_KEY,
  midtransProduction: process.env.MIDTRANS_PRODUCTION === "true",
  resendKey: process.env.RESEND_API_KEY,
  notifyFrom: process.env.NOTIFY_FROM,
  notifySecret: process.env.NOTIFY_WEBHOOK_SECRET,
  anthropicKey: process.env.ANTHROPIC_API_KEY,
  geminiKey: process.env.GEMINI_API_KEY, // v35: when the admin picks Gemini
  cronSecret: process.env.CRON_SECRET, // Vercel Cron sends it as "Authorization: Bearer <CRON_SECRET>"
});

export function body(req) {
  if (typeof req.body !== "string") return req.body || {};
  try {
    return JSON.parse(req.body);
  } catch {
    return {};
  }
}

export const bearer = (req) => String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");

// Runs a handler returning { status, json }; never leaks exception details.
export async function respond(res, name, run) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const { status, json } = await run();
    res.status(status).json(json);
  } catch (e) {
    console.error(name + ":", e);
    res.status(500).json({ error: "Terjadi kesalahan. Coba lagi." });
  }
}
