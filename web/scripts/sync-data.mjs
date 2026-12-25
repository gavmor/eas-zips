// Copy the pipeline's CSVs into public/data so Vite serves and bundles them.
import { cpSync, mkdirSync } from "node:fs";

mkdirSync("public/data", { recursive: true });
for (const f of ["zcta_eas.csv", "eas_airports.csv", "eas_routes.csv"]) {
  cpSync(`../data/${f}`, `public/data/${f}`);
}
