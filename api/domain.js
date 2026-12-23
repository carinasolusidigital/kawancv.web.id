// Vercel serverless function: connect / check / remove a SaaS user's custom domain.
import { handleDomain } from "../src/lib/domains.js";
import { bearer, body, env, respond } from "./_env.js";

export default (req, res) => respond(res, "domain", () => handleDomain({ method: req.method, token: bearer(req), body: body(req), site: req.query?.site }, env()));
