import { test, expect } from "@playwright/test";

// Each page: where to go, then which menu to open. Screenshots are full page.
const pages = [
  { name: "landing", url: "/" },
  { name: "masuk", url: "/users?keluar" },
  { name: "buat-situs", url: "/users?baru" },
  { name: "dasbor-ringkasan", url: "/users?pesan" }, // unread badge on the Pesan menu
  { name: "dasbor-profil", url: "/users", menu: "Profil" },
  { name: "dasbor-paket", url: "/users", menu: "Paket" },
  { name: "dasbor-warna", url: "/users", menu: "Warna & Huruf" },
  { name: "dasbor-surat", url: "/users?surat", menu: "Surat Lamaran", open: "Staf Administrasi" },
  { name: "admin-pengguna", url: "/admin?peran=operator", menu: "Pengguna" },
  { name: "admin-bukti-bayar", url: "/admin?peran=operator", menu: "Pembayaran", click: "Lihat bukti" },
  { name: "admin-ringkasan", url: "/admin?peran=operator", menu: "Ringkasan" },
  { name: "admin-ai", url: "/admin?peran=operator", menu: "Asisten AI" },
  { name: "admin-masukan", url: "/admin?peran=operator", menu: "Masukan" },
  { name: "situs-developer", url: "/andi?tpl=developer" },
  { name: "situs-hr", url: "/andi?tpl=hr" },
  { name: "situs-dock", url: "/andi?tpl=videographer" },
  { name: "situs-panel", url: "/andi?tpl=writer" },
  { name: "situs-bento", url: "/andi?tpl=musician" },
  { name: "situs-bento-gelap", url: "/andi?tpl=gamedev" },
  { name: "situs-editorial", url: "/andi?tpl=journalist" },
  { name: "cv-ats", url: "/andi/cv?cvt=ats" },
  { name: "cv-dark", url: "/andi/cv?cvt=dark" },
  { name: "cv-swiss", url: "/andi/cv?cvt=swiss" },
  { name: "cv-ats-modern", url: "/andi/cv?cvt=ats-modern" },
  { name: "cv-ats-harvard", url: "/andi/cv?cvt=ats-harvard" },
  { name: "cv-ats-pro", url: "/andi/cv?cvt=ats-pro" },
  { name: "cv-ats-compact", url: "/andi/cv?cvt=ats-compact" },
  { name: "dasbor-cv", url: "/users", menu: "CV (PDF)" },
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
      await page.getByRole("navigation", { name: /^Menu/ }).getByRole("button", { name: new RegExp(`^${p.menu.replace(/[()]/g, "\\$&")}( \\d+)?$`) }).click(); // a count badge may follow the name
      await expect(page.locator(".page-head h1")).toHaveText(p.menu);
    }
    if (p.open) {
      await page.getByRole("button", { name: new RegExp(`^${p.open}`) }).click();
      await expect(page.locator(".letter-paper")).toBeVisible();
    }
    if (p.click) {
      await page.getByRole("button", { name: p.click }).click();
      await expect(page.getByRole("dialog").getByRole("img")).toBeVisible();
    }

    // Layout rules that hold on every page, whatever the pixels: these caught real regressions.
    // Against the configured width: on phones the layout viewport stretches to fit content that is too wide.
    const layout = await page.evaluate((width) => ({
      overflowX: document.documentElement.scrollWidth - width,
      bodyText: document.body.innerText.trim().length,
      flatPanels: [...document.querySelectorAll(".panel")].filter((e) => parseFloat(getComputedStyle(e).paddingLeft) < 12).length,
      smallFields: [...document.querySelectorAll(".form-control, .form-select")].filter((e) => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16).length,
    }), page.viewportSize().width);
    expect(layout.bodyText, "halaman kosong").toBeGreaterThan(20);
    expect(layout.overflowX, "halaman meluber ke samping").toBeLessThanOrEqual(0);
    expect(layout.flatPanels, "panel tanpa padding").toBe(0);
    if (info.project.name === "ponsel") expect(layout.smallFields, "kolom isian < 16px membuat iPhone memperbesar layar").toBe(0);

    await expect(page).toHaveScreenshot(`${p.name}.png`, { fullPage: true, mask: [page.locator(".hero-role")] });
  });
}
