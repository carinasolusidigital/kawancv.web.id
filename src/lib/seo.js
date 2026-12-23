// Pure helpers shared by the Vercel middleware (no browser/Supabase imports here).
export const BOT_RE = /bot|crawl|spider|facebookexternalhit|whatsapp|telegram|slack|discord|linkedin|twitter|embedly|pinterest|skype|preview/i;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const short = (s, n = 160) => {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t;
};

// Inject title, description, canonical and Open Graph tags for link previews and crawlers.
// `origin` makes relative image URLs absolute; `url` is the page's canonical address.
export function injectMeta(html, content, origin, url = origin + "/") {
  const p = (content && content.profile) || {};
  if (!p.name) return html;
  const title = esc(p.role ? `${p.name} — ${p.role}` : p.name);
  const desc = esc(short(p.heroLead || p.about));
  let img = p.photo || "";
  if (img.startsWith("/")) img = origin + img;
  const tags = [
    `<meta property="og:type" content="profile" />`,
    `<meta property="og:title" content="${title}" />`,
    desc && `<meta property="og:description" content="${desc}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<link rel="canonical" href="${esc(url)}" />`,
    /^https?:\/\//.test(img) && `<meta property="og:image" content="${esc(img)}" />`,
    `<meta name="twitter:card" content="summary" />`,
  ].filter(Boolean).join("\n    ");
  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
    .replace(/(<meta\s+name="description"\s+content=")[^"]*(")/, desc ? `$1${desc}$2` : "$1$2")
    .replace("</head>", `    ${tags}\n  </head>`);
}
