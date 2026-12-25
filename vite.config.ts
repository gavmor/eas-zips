import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

export default defineConfig({
  base: "/eas-zips/",
  plugins: [preact()],
  // GitHub Pages serves data files with max-age=600; a per-build token in the query string
  // makes each deploy's CSVs a fresh URL.
  define: { BUILD_TOKEN: JSON.stringify(Date.now().toString(36)) },
  build: { chunkSizeWarningLimit: 2000 },
  worker: { format: "es" },
  test: { environment: "node" },
});
