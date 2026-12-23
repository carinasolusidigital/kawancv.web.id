import { loadPublicContent } from "./content";

// Supabase that always fails, to exercise the offline fallback.
vi.mock("./supabase", () => {
  const chain = { select: () => chain, eq: () => chain, abortSignal: () => chain, maybeSingle: async () => ({ data: null, error: { message: "down" } }) };
  return { supabase: { from: () => chain } };
});

beforeEach(() => localStorage.clear());

test("returns null (maintenance) when Supabase is down and nothing is cached", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await loadPublicContent()).toBeNull();
});

test("falls back to the last cached copy when Supabase is down", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  localStorage.setItem("cvcms-cache", JSON.stringify({ profile: { name: "Tersimpan" }, portfolio: [] }));
  const c = await loadPublicContent();
  expect(c.profile.name).toBe("Tersimpan");
  expect(c.contact.email).toBeTruthy();
});
