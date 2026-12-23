// Vercel serverless function: a SaaS user deletes their account, site, data and files.
import { handleDeleteAccount } from "../src/lib/account.js";
import { bearer, env, respond } from "./_env.js";

export default (req, res) =>
  req.method !== "DELETE" ? res.status(405).json({ error: "Metode tidak didukung." }) : respond(res, "account", () => handleDeleteAccount({ token: bearer(req) }, env()));
