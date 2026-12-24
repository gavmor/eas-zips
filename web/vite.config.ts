import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

export default defineConfig({
  base: "/eas-zips/",
  plugins: [preact()],
  build: { chunkSizeWarningLimit: 2000 },
  worker: { format: "es" },
  test: { environment: "node" },
});
