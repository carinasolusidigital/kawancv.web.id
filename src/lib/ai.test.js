import { DEFAULT_PLANS, TRIAL_FEATURES, isPro } from "./plans";
import { AI_MODEL, GEMINI_MODEL, handleAi } from "./ai";

const env = { supabaseUrl: "https://sb.test", anonKey: "anon", serviceKey: "service", anthropicKey: "sk-ant", geminiKey: "gem-key" };
const later = new Date(Date.now() + 864e5).toISOString();

function world({ site = { id: "s1", status: "active", plan: "pro", pro_until: later }, left = true, out = { text: "Bio baru" }, stop = "end_turn", editor = false, ai = [], gemini, role = "" } = {}) {
  const state = { takes: [], calls: [], gemini: [], editor, refunds: 0 };
  const res = (status, json) => ({ ok: status < 300, status, json: async () => json });
  const f = async (url, init = {}) => {
    const u = new URL(url);
    if (u.hostname === "generativelanguage.googleapis.com") return state.gemini.push({ url, init }), gemini(state);
    if (u.pathname === "/rest/v1/ai_settings") return res(200, ai);
    if (u.pathname === "/auth/v1/user") return init.headers.Authorization === "Bearer tok" ? res(200, { id: "u1", app_metadata: { role } }) : res(401, {});
    if (u.pathname === "/rest/v1/sites") return res(200, site ? [{ owner_id: "u1", ...site }] : []);
    if (u.pathname === "/rest/v1/site_editors") return res(200, state.editor ? [{ site_id: "s9" }] : []);
    if (u.pathname === "/rest/v1/rpc/cvcms_site_features") return res(200, isPro(site) ? DEFAULT_PLANS.pro.features : TRIAL_FEATURES);
    if (u.pathname === "/rest/v1/rpc/cvcms_ai_take") return state.takes.push(JSON.parse(init.body)), res(200, left);
    if (u.pathname === "/rest/v1/rpc/cvcms_ai_refund") return state.refunds++, res(204, null);
    throw new Error(`unexpected ${url}`);
  };
  const client = (key) => ({
    beta: { messages: { parse: async (req) => (state.calls.push({ key, req }), { stop_reason: stop, parsed_output: out }) } },
  });
  return { state, run: (body, token = "tok", siteId) => handleAi({ token, body, site: siteId }, env, f, client) };
}

test("improve: Pro owner gets Claude's text, quota taken with the Pro limit", async () => {
  const w = world();
  const r = await w.run({ task: "improve", text: "saya suka coding", role: "Developer" });
  expect(r).toEqual({ status: 200, json: { text: "Bio baru" } });
  expect(w.state.takes).toEqual([{ p_site: "s1", p_limit: 10, p_month: true }]); // v34: Pro 10 a month
  const { key, req } = w.state.calls[0];
  expect(key).toBe("sk-ant");
  expect(req).toMatchObject({ model: AI_MODEL, fallbacks: "default", betas: ["server-side-fallback-2026-07-01"] });
  expect(req.output_config.format.type).toBe("json_schema");
  expect(req.messages[0].content[0].text).toContain("saya suka coding");
});

test("free plan uses the small limit; quota reached gives 429 without calling Claude", async () => {
  const free = world({ site: { id: "s1", status: "active", plan: "free", pro_until: null }, left: false });
  const r = await free.run({ task: "improve", text: "halo" });
  expect(r.status).toBe(429);
  expect(r.json.error).toContain("Kuota 1 permintaan AI bulan ini"); // v34: Trial 1 a month
  expect(free.state.takes[0]).toEqual({ p_site: "s1", p_limit: TRIAL_FEATURES.ai_quota, p_month: true }); // free: per month
  expect(free.state.calls).toEqual([]);
});

test("bad input, no session, suspended site and missing key are refused before Claude", async () => {
  const w = world();
  expect((await w.run({ task: "hack" })).status).toBe(400);
  expect((await w.run({ task: "improve", text: "" })).status).toBe(400);
  expect((await w.run({ task: "import", pdf: "bm90IGEgcGRm" })).status).toBe(400); // "not a pdf"
  expect((await w.run({ task: "improve", text: "x" }, "bad")).status).toBe(401);
  expect((await world({ site: { id: "s1", status: "suspended", plan: "pro" } }).run({ task: "improve", text: "x" })).status).toBe(403);
  expect((await handleAi({ token: "tok", body: { task: "improve", text: "x" } }, { ...env, anthropicKey: "" })).status).toBe(503);
  expect(w.state.calls).toEqual([]);
});

test("translate rejects a reply with the wrong number of items; refusal gives 422", async () => {
  expect((await world({ out: { items: ["a"] } }).run({ task: "translate", items: ["satu", "dua"] })).status).toBe(502);
  expect((await world({ out: { items: ["one", "two"] } }).run({ task: "translate", items: ["satu", "dua"] })).json).toEqual({ items: ["one", "two"] });
  expect((await world({ stop: "refusal", out: null }).run({ task: "improve", text: "x" })).status).toBe(422);
});

test("import sends the PDF as a document block before the instructions", async () => {
  const w = world({ out: { name: "Andi" } });
  await w.run({ task: "import", pdf: "JVBERi0xLjQK" });
  const [doc, text] = w.state.calls[0].req.messages[0].content;
  expect(doc).toEqual({ type: "document", source: { type: "base64", media_type: "application/pdf", data: "JVBERi0xLjQK" } });
  expect(text.type).toBe("text");
});

test("tailor needs a job posting and the CV as data", async () => {
  const w = world({ out: { role: "X", about: "", skills: [], experience: [] } });
  expect((await w.run({ task: "tailor", job: "pendek", cv: {} })).status).toBe(400);
  expect((await w.run({ task: "tailor", job: "Dicari analis data dengan SQL dan Python ".repeat(2), cv: { role: "Analis" } })).status).toBe(200);
  expect(w.state.calls[0].req.messages[0].content[0].text).toContain('{"role":"Analis"}');
});

test("site switcher: an invited editor may use AI on that site, a stranger may not", async () => {
  const site = { id: "s9", owner_id: "agency", status: "active", plan: "business", pro_until: later };
  const editor = world({ site, editor: true });
  expect((await editor.run({ task: "improve", text: "x" }, "tok", "s9")).status).toBe(200);
  expect(editor.state.takes[0]).toEqual({ p_site: "s9", p_limit: DEFAULT_PLANS.pro.features.ai_quota, p_month: true });
  const stranger = world({ site });
  expect((await stranger.run({ task: "improve", text: "x" }, "tok", "s9")).status).toBe(404);
  expect(stranger.state.calls).toEqual([]);
});

test("a request the AI could not answer is given back to the quota; a good one is not", async () => {
  const declined = world({ stop: "refusal" });
  expect((await declined.run({ task: "improve", text: "halo" })).status).toBe(422);
  expect(declined.state.refunds).toBe(1);
  const ok = world();
  await ok.run({ task: "improve", text: "halo" });
  expect(ok.state.refunds).toBe(0);
});

// v35: the operator switched the assistant to Gemini.
const geminiOk = (json) => () => ({ ok: true, status: 200, json: async () => json });
const answer = (obj, finishReason = "STOP") => ({ candidates: [{ finishReason, content: { parts: [{ text: JSON.stringify(obj) }] } }] });

test("gemini: the admin's choice routes the request to Gemini with a JSON schema and the default model", async () => {
  const w = world({ ai: [{ provider: "gemini", model: null }], gemini: geminiOk(answer({ text: "Bio Gemini" })) });
  const r = await w.run({ task: "improve", text: "saya suka coding" });
  expect(r).toEqual({ status: 200, json: { text: "Bio Gemini" } });
  expect(w.state.calls).toEqual([]); // Claude not called
  const { url, init } = w.state.gemini[0];
  expect(url).toBe(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`);
  expect(init.headers["x-goog-api-key"]).toBe("gem-key");
  const req = JSON.parse(init.body);
  expect(req.generationConfig).toMatchObject({ responseMimeType: "application/json", responseJsonSchema: { required: ["text"] } });
  expect(req.contents[0].parts[0].text).toContain("saya suka coding");
});

test("gemini: custom model, PDF sent inline, safety block and bad JSON give the quota back", async () => {
  const pdf = world({ ai: [{ provider: "gemini", model: "gemini-4-neon" }], gemini: geminiOk(answer({ name: "Ana" })) });
  await pdf.run({ task: "import", pdf: "JVBERi0x" });
  expect(pdf.state.gemini[0].url).toContain("/models/gemini-4-neon:generateContent");
  expect(JSON.parse(pdf.state.gemini[0].init.body).contents[0].parts[0]).toEqual({ inlineData: { mimeType: "application/pdf", data: "JVBERi0x" } });

  const blocked = world({ ai: [{ provider: "gemini" }], gemini: geminiOk({ promptFeedback: { blockReason: "SAFETY" } }) });
  expect((await blocked.run({ task: "improve", text: "x" })).status).toBe(422);
  const cut = world({ ai: [{ provider: "gemini" }], gemini: geminiOk({ candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: '{"te' }] } }] }) });
  expect((await cut.run({ task: "improve", text: "x" })).status).toBe(502);
  const busy = world({ ai: [{ provider: "gemini" }], gemini: () => ({ ok: false, status: 429, json: async () => ({}) }) });
  expect((await busy.run({ task: "improve", text: "x" })).status).toBe(503);
  expect([blocked, cut, busy].map((w) => w.state.refunds)).toEqual([1, 1, 1]);
});

test("gemini without GEMINI_API_KEY is refused before taking quota", async () => {
  // any call other than reading ai_settings (user, quota) would reject
  const r = await handleAi({ token: "tok", body: { task: "improve", text: "x" } }, { ...env, geminiKey: "" }, async (url) =>
    new URL(url).pathname === "/rest/v1/ai_settings" ? { ok: true, status: 200, json: async () => [{ provider: "gemini" }] } : Promise.reject(new Error(url)));
  expect(r.status).toBe(503);
});

// Audit: errors a user can't fix are told apart, slow answers stop in time, and the quota comes back.
const geminiErr = (status, error) => () => ({ ok: false, status, json: async () => ({ error }) });

test("gemini: a wrong key or region is the operator's problem, not 'unreadable file'", async () => {
  const bad = world({ ai: [{ provider: "gemini" }], gemini: geminiErr(400, { status: "INVALID_ARGUMENT", message: "API key not valid.", details: [{ reason: "API_KEY_INVALID" }] }) });
  const r = await bad.run({ task: "improve", text: "x" });
  expect(r).toEqual({ status: 503, json: { error: "Asisten AI belum dikonfigurasi dengan benar. Hubungi operator." } });
  const region = world({ ai: [{ provider: "gemini" }], gemini: geminiErr(400, { status: "FAILED_PRECONDITION", message: "User location is not supported" }) });
  expect((await region.run({ task: "improve", text: "x" })).status).toBe(503);
  expect([bad.state.refunds, region.state.refunds]).toEqual([1, 1]);
});

test("gemini: timeout gives 504 and the quota back; an answer missing a field is incomplete", async () => {
  const slow = world({ ai: [{ provider: "gemini" }], gemini: () => Promise.reject(Object.assign(new Error("aborted"), { name: "TimeoutError" })) });
  expect((await slow.run({ task: "improve", text: "x" })).status).toBe(504);
  expect(slow.state.refunds).toBe(1);
  const partial = world({ ai: [{ provider: "gemini" }], gemini: geminiOk(answer({ present: ["SQL"] })) });
  expect((await partial.run({ task: "ats", job: "x".repeat(40), cv: "cv" })).status).toBe(502);
});

test("gemini: thinking level only for Gemini 3 and later", async () => {
  const cfg = async (model) => {
    const w = world({ ai: [{ provider: "gemini", model }], gemini: geminiOk(answer({ text: "ok" })) });
    await w.run({ task: "improve", text: "x" });
    return JSON.parse(w.state.gemini[0].init.body).generationConfig.thinkingConfig;
  };
  expect(await cfg("gemini-3.6-flash")).toEqual({ thinkingLevel: "LOW" });
  expect(await cfg("gemini-4-neon")).toEqual({ thinkingLevel: "LOW" });
  expect(await cfg("gemini-2.5-flash")).toBeUndefined();
});

test("connection test: operators only, no quota, tries the unsaved choice and shows the provider's error", async () => {
  expect((await world({ gemini: geminiOk(answer({ text: "ok" })) }).run({ task: "test", provider: "gemini" })).status).toBe(403);
  const op = world({ role: "operator", gemini: geminiOk(answer({ text: "ok" })) });
  const r = await op.run({ task: "test", provider: "gemini", model: "gemini-4-neon" });
  expect(r.status).toBe(200);
  expect(r.json).toMatchObject({ provider: "gemini", model: "gemini-4-neon" });
  expect(op.state.takes).toEqual([]);
  expect(op.state.gemini[0].url).toContain("/models/gemini-4-neon:");
  const wrong = world({ role: "operator", gemini: geminiErr(404, { status: "NOT_FOUND", message: "models/gemini-x is not found" }) });
  expect((await wrong.run({ task: "test", provider: "gemini", model: "gemini-x" })).json.error).toContain("Detail: 404 NOT_FOUND models/gemini-x is not found");
  expect((await op.run({ task: "test", provider: "gemini", model: "models/x?key" })).status).toBe(400);
  const nokey = await handleAi({ token: "tok", body: { task: "test", provider: "gemini" } }, { ...env, geminiKey: "" }, async (url) =>
    new URL(url).pathname === "/auth/v1/user" ? { ok: true, status: 200, json: async () => ({ id: "u1", app_metadata: { role: "operator" } }) } : { ok: true, status: 200, json: async () => [] });
  expect(nokey.json.error).toContain("API key Gemini belum diisi");
});

test("letter (v42): Trial is refused before the quota; a paid package gets a body written from the CV only", async () => {
  const trial = world({ site: { id: "s1", status: "active", plan: "free", pro_until: null } });
  const t = await trial.run({ task: "letter", company: "PT Maju", position: "Staf IT", cv: "Andi — Developer" });
  expect(t.status).toBe(403);
  expect(trial.state.takes).toEqual([]);
  const w = world({ out: { body: "Dengan hormat,\n\nSaya ..." } });
  expect((await w.run({ task: "letter", company: "PT Maju", position: "", cv: "x" })).status).toBe(400);
  expect((await w.run({ task: "letter", company: "PT Maju", position: "Staf IT", cv: "Tools: " })).status).toBe(400); // an empty profile
  expect(w.state.takes).toEqual([]);
  const r = await w.run({ task: "letter", company: "PT Maju", position: "Staf IT", recipient: "HRD", cv: "Andi — Developer" });
  expect(r).toEqual({ status: 200, json: { body: "Dengan hormat,\n\nSaya ..." } });
  const text = w.state.calls[0].req.messages[0].content[0].text;
  expect(text).toContain("posisi Staf IT di PT Maju, ditujukan kepada HRD");
  expect(text).toContain("<cv>\nAndi — Developer\n</cv>");
  expect(text).toContain("Jangan menambah fakta");
});
