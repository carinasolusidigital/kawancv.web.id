// Vercel serverless function: start a Pro payment (Midtrans Snap) for the signed-in owner.
import { handleCheckout } from "../src/lib/billing.js";
import { bearer, body, env, respond } from "./_env.js";

export default (req, res) =>
  req.method !== "POST"
    ? res.status(405).json({ error: "Metode tidak didukung." })
    : respond(res, "billing", () => handleCheckout({ token: bearer(req), body: body(req), site: req.query?.site, origin: `https://${req.headers.host}` }, env()));
