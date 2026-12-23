// Vercel serverless function: AI assistant (improve text, translate, ATS check, import a CV PDF).
import { handleAi } from "../src/lib/ai.js";
import { bearer, body, env, respond } from "./_env.js";

export const config = { maxDuration: 60 }; // reading a CV PDF can take a while

export default (req, res) =>
  req.method !== "POST" ? res.status(405).json({ error: "Metode tidak didukung." }) : respond(res, "ai", () => handleAi({ token: bearer(req), body: body(req), site: req.query?.site }, env()));
