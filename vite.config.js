import { defineConfig } from "vite";

// GitHub Pages serves this repo at https://<user>.github.io/RPM/,
// so production builds need that sub-path. Local dev stays at "/".
export default defineConfig({
  base: process.env.VITE_BASE_PATH || "/",
});
