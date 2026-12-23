// Vercel Cron (vercel.json "crons", daily): expiry reminder emails. Vercel sends Authorization: Bearer <CRON_SECRET>.
import { handleReminders } from "../src/lib/reminders.js";
import { bearer, env, respond } from "./_env.js";

export default (req, res) =>
  req.method !== "GET" ? res.status(405).json({ error: "method" }) : respond(res, "cron", () => handleReminders({ secret: bearer(req) }, env()));
