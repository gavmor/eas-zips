import { readFileSync, writeFileSync } from "node:fs";
import { autoType, csvParse } from "d3-dsv";
import initGoCart from "go-cart-wasm";
import { compile } from "vega-lite";
import { describe, expect, it } from "vitest";
import { buildMesh, project, warpPoints, type Pt } from "./diffusion";
import { buildSpec } from "./spec";
import { aptKey, type Airport, type ZctaRow } from "./schema";
import { summarize } from "./zips";

const load = (f: string) =>
  csvParse(readFileSync(`data/${f}`, "utf8"), (d) => {
    const r = autoType(d) as Record<string, unknown>;
    if ("zcta" in r) r.zcta = String(d.zcta).padStart(5, "0");
    return r;
  });
const rows = load("zcta_eas.csv") as unknown as ZctaRow[];
const airports = load("eas_airports.csv") as unknown as Airport[];

describe("diffusion warp", () => {
  it("grows heavily weighted cells and feeds the spec (slow: go-cart takes ~30 s)", async () => {
    const pts: Pt[] = [];
    for (const r of rows) {
      const p = project(r.lon, r.lat);
      if (p) pts.push({ id: r.zcta, x: p[0], y: p[1] });
    }
    for (const a of airports) {
      const p = project(a.lon, a.lat);
      if (p) pts.push({ id: aptKey(a.ident), x: p[0], y: p[1] });
    }
    // 17k people: half in the Boston area (ZIPs 021xx), half spread over every 20th ZCTA
    const zips = rows.filter((_, i) => i % 20 === 0).map((r) => r.zcta);
    const boston = rows.filter((r) => r.zcta.startsWith("021")).map((r) => r.zcta);
    const list = [
      ...boston.flatMap((z) => Array(Math.ceil(8500 / boston.length)).fill(z)),
      ...zips.flatMap((z) => Array(Math.ceil(8500 / zips.length)).fill(z)),
    ];
    const table = new Map(rows.map((r) => [r.zcta, r]));
    const s = summarize(list, table);

    const mesh = buildMesh(pts, s.counts, 28);
    const GoCart = await initGoCart();
    const warped = GoCart.makeCartogram(mesh.fc, "v") as GeoJSON.FeatureCollection<GeoJSON.Polygon>;
    expect(warped.features.length).toBe(mesh.fc.features.length);
    const pos = warpPoints(pts, mesh, warped);
    expect(pos.size).toBe(new Set(pts.map((p) => p.id)).size);

    const area = (ring: number[][]) =>
      Math.abs(
        ring.slice(0, -1).reduce((acc, [x, y], i) => {
          const [x2, y2] = ring[(i + 1) % (ring.length - 1)];
          return acc + x * y2 - x2 * y;
        }, 0),
      ) / 2;
    const heavy = new Set(boston.map((z) => mesh.cellOf.get(z)!));
    const grown = [...heavy].map((c) => area(warped.features[c].geometry.coordinates[0]));
    expect(Math.min(...grown)).toBeGreaterThan(28 * 28);

    const vg = compile(buildSpec(rows, airports, s.counts, { width: 900, dark: false, pos })).spec;
    if (process.env.DUMP_WARP) writeFileSync(process.env.DUMP_WARP, JSON.stringify(vg));
  }, 180000);
});
