import { adminUrl, siteUrl, tenantKey } from "./tenant";

const R = "kawancv.web.id";

test.each([
  ["andi.kawancv.web.id", "andi"],
  ["ANDI.KawanCV.Web.ID:443", "andi"],
  ["kawancv.web.id", null],
  ["www.kawancv.web.id", null],
  ["app.kawancv.web.id", null],
  ["a.b.kawancv.web.id", null],
  ["andi.localhost:3000", "andi"],
  ["localhost:3000", null],
  ["127.0.0.1", null],
  ["kawancv-git-saas.vercel.app", null],
  ["andi.com", "andi.com"],
  ["www.andi.com", "andi.com"],
  ["", null],
])("tenantKey(%s) = %s", (host, want) => {
  expect(tenantKey(host, R)).toBe(want);
});

test("?site= overrides the host, and only accepts slug-like values", () => {
  expect(tenantKey("kawancv.web.id", R, "?site=Budi")).toBe("budi");
  expect(tenantKey("kawancv.web.id", R, "?site=../etc")).toBeNull();
  expect(tenantKey("andi.kawancv.web.id", R, "?site=x")).toBe("andi");
});

test("siteUrl prefers the custom domain", () => {
  expect(siteUrl("andi", R)).toBe("https://andi.kawancv.web.id");
  expect(siteUrl("andi", R, "andi.com")).toBe("https://andi.com");
  expect(siteUrl("andi", "")).toBe("/?site=andi");
});

test("adminUrl sends root and tenant subdomains to app.<root>", () => {
  expect(adminUrl("kawancv.web.id", R)).toBe("https://app.kawancv.web.id/admin");
  expect(adminUrl("andi.kawancv.web.id:443", R)).toBe("https://app.kawancv.web.id/admin");
  expect(adminUrl("andi.com", R)).toBe("/admin");
  expect(adminUrl("localhost", "")).toBe("/admin");
});
