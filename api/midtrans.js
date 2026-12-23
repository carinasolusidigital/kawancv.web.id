// Vercel serverless function: Midtrans payment notification URL (set it in the Midtrans dashboard).
import { handleMidtrans } from "../src/lib/billing.js";
import { body, env, respond } from "./_env.js";

export default (req, res) =>
  req.method !== "POST" ? res.status(405).json({ error: "method" }) : respond(res, "midtrans", () => handleMidtrans(body(req), env()));
