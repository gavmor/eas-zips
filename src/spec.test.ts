import { readFileSync, writeFileSync } from "node:fs";
import { autoType, csvParse } from "d3-dsv";
import { View, parse } from "vega";
import { compile } from "vega-lite";
import { describe, expect, it } from "vitest";
import { buildSpec } from "./spec";
import type { Airport, Route, ZctaRow } from "./schema";
import { summarize } from "./zips";

const load = (f: string) =>
  csvParse(readFileSync(`data/${f}`, "utf8"), (d) => {
    const r = autoType(d) as Record<string, unknown>;
    if ("zcta" in r) r.zcta = String(d.zcta).padStart(5, "0");
    return r;
  });

describe("buildSpec", () => {
  it("compiles and renders SVG with real data and a pasted sample", async () => {
    const rows = load("zcta_eas.csv") as unknown as ZctaRow[];
    const airports = load("eas_airports.csv") as unknown as Airport[];
    const table = new Map(rows.map((r) => [r.zcta, r]));
    const sample = rows
      .filter((_, i) => i % 2 === 0)
      .slice(0, 17000)
      .map((r) => r.zcta);
    const s = summarize(sample, table);
    expect(s.matched).toBe(sample.length);
    expect(sample.length).toBeGreaterThan(16000);

    const routes = load("eas_routes.csv") as unknown as Route[];
    const vg = compile(
      buildSpec(rows, airports, s.counts, { width: 900, dark: false, routes }),
    ).spec;
    if (process.env.DUMP_VEGA) writeFileSync(process.env.DUMP_VEGA, JSON.stringify(vg));
    if (process.env.DUMP_ROUTES) {
      const bare = compile(
        buildSpec(rows, airports, new Map(), { width: 900, dark: false, routes }),
      ).spec;
      writeFileSync(process.env.DUMP_ROUTES, JSON.stringify(bare));
    }
    const svg = await new View(parse(vg), { renderer: "none" }).toSVG();
    expect(svg).toContain("<svg");
    expect(svg.length).toBeGreaterThan(100000);
  }, 120000);
});
