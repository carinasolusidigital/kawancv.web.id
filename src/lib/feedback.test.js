// v41: beta feedback and browser error reports (sendFeedback / reportError in content.js).
const inserts = [];
let result = { error: null };
vi.mock("./supabase", () => ({
  supabase: { from: (table) => ({ insert: (row) => (inserts.push({ table, row }), Promise.resolve(result)) }) },
}));
vi.mock("./edition", async (orig) => ({ ...(await orig()), isSaas: true }));

const { reportError, sendFeedback } = await import("./content");

test("feedback is trimmed and tagged; a rate limit gets a readable message", async () => {
  await sendFeedback("  Tombol simpan tidak jalan  ", "Profil");
  expect(inserts.pop()).toEqual({ table: "app_feedback", row: expect.objectContaining({ kind: "feedback", page: "Profil", message: "Tombol simpan tidak jalan", site_id: null }) });
  result = { error: { hint: "rate_limit" } };
  await expect(sendFeedback("lagi", "Profil")).rejects.toThrow("Terlalu banyak kiriman");
  result = { error: null };
});

test("errors: noise skipped, each message once, at most 3 per page load, never throws", () => {
  inserts.length = 0;
  reportError(new Error("Script error."), "/users");
  reportError("ResizeObserver loop completed with undelivered notifications.", "/users");
  reportError(undefined, "/users");
  reportError(new TypeError("Failed to fetch"), "/users");
  reportError(new DOMException("signal timed out", "TimeoutError"), "/users");
  expect(inserts).toHaveLength(0);
  const e = new Error("x is undefined");
  reportError(e, "/users#theme");
  reportError(e, "/users#theme");
  expect(inserts).toHaveLength(1);
  expect(inserts[0].row).toEqual(expect.objectContaining({ kind: "error", page: "/users#theme", message: "x is undefined", detail: expect.stringContaining("x is undefined") }));
  ["a", "b", "c", "d"].forEach((m) => reportError(new Error(m), "/users"));
  expect(inserts).toHaveLength(3);
});
