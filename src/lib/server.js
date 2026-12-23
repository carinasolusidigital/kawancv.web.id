// Shared by the serverless functions (api/*): Supabase calls with the service key, and "who is asking".
// env: { supabaseUrl, anonKey, serviceKey, ... }; f: fetch (injected so tests can fake it).

export const reply = (status, json) => ({ status, json });

export function supabaseAdmin(env, f) {
  const sb = (path, init = {}) =>
    f(`${env.supabaseUrl}${path}`, {
      ...init,
      headers: { apikey: env.serviceKey, Authorization: `Bearer ${env.serviceKey}`, "content-type": "application/json", ...init.headers },
    });
  // The signed-in user behind a browser access token, or null.
  const getUser = async (token) => {
    if (!token) return null;
    const who = await f(`${env.supabaseUrl}/auth/v1/user`, { headers: { apikey: env.anonKey, Authorization: `Bearer ${token}` } });
    return who.ok ? who.json() : null;
  };
  return { sb, getUser };
}
