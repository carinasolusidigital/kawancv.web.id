// Dev server for the visual tests: the SaaS build with src/lib/supabase swapped for e2e/fake-supabase.js.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const fake = fileURLToPath(new URL("./fake-supabase.js", import.meta.url));

export default defineConfig({
  root: fileURLToPath(new URL("..", import.meta.url)),
  plugins: [
    react(),
    {
      name: "fake-supabase",
      enforce: "pre",
      resolveId(src, importer) {
        if (!importer || importer === fake) return;
        if (/\/lib\/supabase(\.js)?$/.test(src) || (/^\.\/supabase(\.js)?$/.test(src) && importer.includes("/src/lib/"))) return fake;
      },
    },
  ],
  envPrefix: ["VITE_", "REACT_APP_"],
  define: { "import.meta.env.VITE_EDITION": '"saas"', "import.meta.env.VITE_SAAS_ROOT_DOMAIN": '"kawancv.web.id"' },
  server: { port: 4322, strictPort: true },
});
