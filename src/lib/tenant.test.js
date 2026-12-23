import fs from "fs";
import { APP_PATHS, dashboardUrl, canonicalUrl, legacyUrl, siteBase, siteUrl, tenantKey } from "./tenant";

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

test.each([
  ["kawancv.web.id", "/andi", "andi"],
  ["kawancv.web.id", "/Andi/cv", "andi"],
  ["www.kawancv.web.id", "/andi", "andi"],
  ["kawancv.web.id", "/", null],
  ["kawancv.web.id", "/admin", null],
  ["kawancv.web.id", "/syarat", null],
  ["kawancv.web.id", "/favicon.ico", null],
  ["app.kawancv.web.id", "/andi", null], // the dashboard domain shows no sites
  ["localhost:5173", "/andi/cv", "andi"],
  ["andi.com", "/budi", "andi.com"],
])("tenantKey(%s, path %s) = %s", (host, path, want) => {
  expect(tenantKey(host, R, "", path)).toBe(want);
});

test("every app path is a reserved slug in the SQL, so no site can hide an app page", () => {
  const sql = fs.readFileSync("supabase/saas/schema.sql", "utf8");
  const list = sql.match(/cvcms_slug_reserved\(s text\)[\s\S]*?array\[([\s\S]*?)\]/)[1];
  APP_PATHS.forEach((p) => expect(list).toContain(`'${p}'`));
});

test("siteBase prefixes in-site links only for path-based sites", () => {
  expect(siteBase("kawancv.web.id", R, "/andi/cv")).toBe("/andi");
  expect(siteBase("andi.com", R, "/cv")).toBe("");
  expect(siteBase("kawancv.web.id", R, "/cv")).toBe("");
});

test("canonicalUrl points at the custom domain when active, else <root>/<slug>", () => {
  expect(canonicalUrl("kawancv.web.id", R, "/andi/cv/", "andi.com")).toBe("https://andi.com/cv");
  expect(canonicalUrl("www.kawancv.web.id", R, "/andi")).toBe("https://kawancv.web.id/andi");
  expect(canonicalUrl("kawancv.web.id", R, "/andi/cv")).toBe("https://kawancv.web.id/andi/cv");
  expect(canonicalUrl("www.andi.com", R, "/", "andi.com")).toBe("https://andi.com/");
  expect(canonicalUrl("www.andi.com:443", R, "/cv")).toBe("https://andi.com/cv");
});

test("legacyUrl maps the old subdomain address to the path address", () => {
  expect(legacyUrl("andi.kawancv.web.id:443", R)).toBe("https://kawancv.web.id/andi");
  expect([legacyUrl("app.kawancv.web.id", R), legacyUrl("www.kawancv.web.id", R), legacyUrl("kawancv.web.id", R), legacyUrl("a.b.kawancv.web.id", R), legacyUrl("andi.com", R)])
    .toEqual([null, null, null, null, null]);
});

test("?site= overrides the host, and only accepts slug-like values", () => {
  expect(tenantKey("kawancv.web.id", R, "?site=Budi")).toBe("budi");
  expect(tenantKey("kawancv.web.id", R, "?site=../etc")).toBeNull();
  expect(tenantKey("andi.kawancv.web.id", R, "?site=x")).toBe("andi");
});

test("siteUrl prefers the custom domain", () => {
  expect(siteUrl("andi", R)).toBe("https://kawancv.web.id/andi");
  expect(siteUrl("andi", R, "andi.com")).toBe("https://andi.com");
  expect(siteUrl("andi", "")).toBe("/andi");
});

test("dashboardUrl: owners use /users on app.<root>; self-host keeps /admin", () => {
  expect(dashboardUrl("kawancv.web.id", R)).toBe("https://app.kawancv.web.id/users");
  expect(dashboardUrl("andi.kawancv.web.id:443", R)).toBe("https://app.kawancv.web.id/users");
  expect(dashboardUrl("andi.com", R)).toBe("/users");
  expect(dashboardUrl("localhost", "")).toBe("/admin");
});
