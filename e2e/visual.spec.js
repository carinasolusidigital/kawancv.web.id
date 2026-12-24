import { test, expect } from "@playwright/test";

// Each page: where to go, then which menu to open. Screenshots are full page.
const pages = [
  { name: "landing", url: "/" },
  { name: "masuk", url: "/users?keluar" },
  { name: "buat-situs", url: "/users?baru" },
  { name: "dasbor-ringkasan", url: "/users?pesan" }, // unread badge on the Pesan menu
  { name: "dasbor-profil", url: "/users", menu: "Profil" },
  { name: "dasbor-paket", url: "/users", menu: "Paket" },
  { name: "admin-pengguna", url: "/admin?peran=operator", menu: "Pengguna" },
  { name: "situs-developer", url: "/andi?tpl=developer" },
  { name: "situs-hr", url: "/andi?tpl=hr" },
  { name: "cv-ats", url: "/andi/cv?cvt=ats" },
  { name: "cv-dark", url: "/andi/cv?cvt=dark" },
  { name: "cv-swiss", url: "/andi/cv?cvt=swiss" },
];

test.beforeEach(async ({ page }) => {
  // Same date every run (copyright year, plan dates); web fonts blocked so text renders the same offline.
  await page.clock.setFixedTime(new Date("2026-12-24T09:00:00+07:00"));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
});

for (const p of pages) {
  test(p.name, async ({ page }, info) => {
    await page.goto(p.url);
    await page.waitForLoadState("networkidle");
    await expect(page.locator(".page-loader")).toHaveCount(0);
    if (p.menu) {
      // By accessible name: on phones the menu is icon-only, so this also checks screen readers still hear the label.
      await page.getByRole("navigation", { name: /^Menu/ }).getByRole("button", { name: p.menu, exact: true }).click();
      await expect(page.locator(".page-head h1")).toHaveText(p.menu);
    }

    // Layout rules that hold on every page, whatever the pixels: these caught real regressions.
    const layout = await page.evaluate(() => ({
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
      bodyText: document.body.innerText.trim().length,
      flatPanels: [...document.querySelectorAll(".panel")].filter((e) => parseFloat(getComputedStyle(e).paddingLeft) < 12).length,
      smallFields: [...document.querySelectorAll(".form-control, .form-select")].filter((e) => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16).length,
    }));
    expect(layout.bodyText, "halaman kosong").toBeGreaterThan(20);
    expect(layout.overflowX, "halaman meluber ke samping").toBeLessThanOrEqual(0);
    expect(layout.flatPanels, "panel tanpa padding").toBe(0);
    if (info.project.name === "ponsel") expect(layout.smallFields, "kolom isian < 16px membuat iPhone memperbesar layar").toBe(0);

    await expect(page).toHaveScreenshot(`${p.name}.png`, { fullPage: true, mask: [page.locator(".hero-role")] });
  });
}
