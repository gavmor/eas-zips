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
    // A routes file without the passenger step (or with NaN weights) draws current routes
    // invisibly, so the data contract is checked here, on the committed CSV.
    expect(routes.length).toBeGreaterThan(250);
    for (const r of routes)
      expect(Number.isFinite(r.pax_2024), `${r.community}-${r.hub}`).toBe(true);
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
    // current routes must actually draw: a finite stroke width, in the current-route colour
    const paths = svg.match(/<(?:path|line)[^>]*>/g) ?? [];
    const current = paths.filter(
      (p) => p.includes('stroke="#0b6b53"') && /stroke-width="[\d.]+"/.test(p),
    );
    expect(current.length).toBeGreaterThanOrEqual(150);
  }, 120000);

  it("binds pan/zoom to the shared x and y scales", async () => {
    const rows = load("zcta_eas.csv") as unknown as ZctaRow[];
    const airports = load("eas_airports.csv") as unknown as Airport[];
    const routes = load("eas_routes.csv") as unknown as Route[];
    const vg = compile(
      buildSpec(rows, airports, new Map(), { width: 900, dark: false, routes }),
    ).spec;
    const view = new View(parse(vg), { renderer: "none" });
    await view.runAsync();
    const [a0, a1] = view.scale("x").domain() as number[];
    // what a wheel event sets: zoom about an anchor, delta > 1 widens the window
    view.signal("viewport_zoom_anchor", { x: 400, y: 250 }).signal("viewport_zoom_delta", 0.5);
    await view.runAsync();
    const [b0, b1] = view.scale("x").domain() as number[];
    expect(b1 - b0).toBeCloseTo((a1 - a0) / 2, 0);
    // every layer is clipped so panned-out marks do not spill over the legend
    for (const m of vg.marks ?? []) expect((m as { clip?: boolean }).clip).toBe(true);
  }, 60000);
});
