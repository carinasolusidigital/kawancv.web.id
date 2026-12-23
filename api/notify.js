// Vercel serverless function: Supabase Database Webhook (INSERT on site_messages) -> email the Pro owner.
import { handleMessageNotify } from "../src/lib/notify.js";
import { bearer, body, env, respond } from "./_env.js";

export default (req, res) =>
  req.method !== "POST" ? res.status(405).json({ error: "method" }) : respond(res, "notify", () => handleMessageNotify({ secret: bearer(req), body: body(req) }, env()));
