import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

// GitHub Pages serves the repo at /RPM/; local dev stays at "/".
export default defineConfig({
  base: process.env.VITE_BASE_PATH || "/",
  plugins: [react()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src/rpm", import.meta.url)) },
  },
  build: { chunkSizeWarningLimit: 2500 },
});
