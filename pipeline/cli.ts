/** Dispatcher for `pnpm run data[:step]`. */
import { cpSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fetchRaw } from "./fetch-raw";
import { runEas } from "./eas";
import { runPax } from "./pax";
import { runZips } from "./zips";
import { DATA, ROOT } from "./lib";

const YEAR = 2024;

/** Copy the CSVs the app loads into public/data (gitignored). */
function sync(): void {
  const dst = resolve(ROOT, "public/data");
  mkdirSync(dst, { recursive: true });
  for (const f of ["zcta_eas.csv", "eas_airports.csv", "eas_routes.csv"])
    cpSync(resolve(DATA, f), resolve(dst, f));
}

const steps: Record<string, () => void | Promise<void>> = {
  fetch: () => fetchRaw(YEAR),
  eas: async () => {
    runEas();
    runPax(YEAR); // runEas rewrites eas_routes.csv without passengers; always re-add them
  },
  zips: runZips,
  pax: () => runPax(YEAR),
  sync,
};

const arg = process.argv[2] ?? "all";
const todo = arg === "all" ? ["fetch", "eas", "zips", "pax", "sync"] : [arg];
for (const name of todo) {
  const step = steps[name];
  if (!step) {
    console.error(`unknown step "${name}"; use one of: all, ${Object.keys(steps).join(", ")}`);
    process.exit(1);
  }
  console.log(`== ${name}`);
  await step();
}
