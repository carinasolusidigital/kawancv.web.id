import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Keep the CRA-era REACT_APP_* names so existing Vercel env vars keep working.
  envPrefix: ["VITE_", "REACT_APP_"],
  server: { port: 3000 },
  build: { outDir: "build" }, // Vercel projects created with the CRA preset expect "build"
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/setupTests.js",
  },
});
