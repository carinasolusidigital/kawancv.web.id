// Visual tests (e2e/): screenshots on a phone and a laptop width, compared with e2e/visual.spec.js-snapshots/.
// Baselines come from the official Playwright image, so local runs and CI render identically:
//   pnpm run test:visual          (inside Docker, same as CI)
//   pnpm run test:visual:update   (after an intended UI change; commit the new PNGs)
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  snapshotPathTemplate: "{testDir}/{testFileName}-snapshots/{arg}-{projectName}{ext}",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: "disabled", caret: "hide" } },
  use: { baseURL: "http://localhost:4322", reducedMotion: "reduce", locale: "id-ID", timezoneId: "Asia/Jakarta" },
  projects: [
    { name: "ponsel", use: { browserName: "chromium", viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } },
    { name: "laptop", use: { browserName: "chromium", viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 } },
  ],
  webServer: { command: "vite --config e2e/vite.config.js", url: "http://localhost:4322", reuseExistingServer: !process.env.CI },
});
