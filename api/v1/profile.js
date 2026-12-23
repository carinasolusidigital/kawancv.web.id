// Vercel serverless function: GET /api/v1/profile?site=<slug or domain> (public, read-only, CORS open).
import { handleProfile } from "../../src/lib/publicApi.js";
import { env } from "../_env.js";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Metode tidak didukung." });
  try {
    const { status, json } = await handleProfile({ site: req.query.site }, env());
    // Cached at Vercel's edge for 5 minutes: cheap for portals polling many profiles.
    res.setHeader("Cache-Control", status === 200 ? "public, s-maxage=300, stale-while-revalidate=600" : "no-store");
    res.status(status).json(json);
  } catch (e) {
    console.error("profile:", e);
    res.status(500).json({ error: "Terjadi kesalahan. Coba lagi." });
  }
}
