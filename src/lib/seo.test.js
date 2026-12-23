import { BOT_RE, injectMeta } from "./seo";

const html = `<head>\n<meta\n      name="description"\n      content="x"\n    />\n<title>KawanCV</title>\n</head>`;

test("injectMeta fills title, description and og tags, escaping HTML", () => {
  const out = injectMeta(html, { profile: { name: 'Ana "A" <b>', role: "Dev", heroLead: "Halo dunia", photo: "/foto.jpg" } }, "https://ana.id");
  expect(out).toContain("<title>Ana &quot;A&quot; &lt;b&gt; — Dev</title>");
  expect(out).toContain('content="Halo dunia"');
  expect(out).toContain('<meta property="og:image" content="https://ana.id/foto.jpg" />');
  expect(out).not.toContain("<b>");
  expect(injectMeta(html, { profile: { name: "Ana" } }, "https://kawancv.web.id", "https://kawancv.web.id/ana"))
    .toContain('<link rel="canonical" href="https://kawancv.web.id/ana" />');
});

test("injectMeta leaves the page alone without content", () => {
  expect(injectMeta(html, null, "https://x")).toBe(html);
});

test("BOT_RE matches preview bots, not browsers", () => {
  expect(BOT_RE.test("WhatsApp/2.23")).toBe(true);
  expect(BOT_RE.test("facebookexternalhit/1.1")).toBe(true);
  expect(BOT_RE.test("Mozilla/5.0 (X11; Linux x86_64) Chrome/120 Safari/537.36")).toBe(false);
});
