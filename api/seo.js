// GET /robots.txt and /sitemap.xml (vercel.json rewrites here), per requesting host. Cached at the edge for an hour.
import { handleSeoFile } from "../src/lib/seo-files.js";
import { env } from "./_env.js";

export default async function handler(req, res) {
  try {
    const host = req.headers["x-forwarded-host"] || req.headers.host;
    const { status, type, body } = await handleSeoFile({ host, file: req.query.file === "robots" ? "robots" : "sitemap" }, env());
    res.setHeader("Content-Type", type);
    res.setHeader("Cache-Control", status === 200 ? "public, s-maxage=3600, stale-while-revalidate=86400" : "no-store");
    res.status(status).send(body);
  } catch (e) {
    console.error("seo:", e);
    res.status(500).send("error");
  }
}
