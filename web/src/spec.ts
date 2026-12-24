import type { TopLevelSpec } from "vega-lite";
import { geoAlbersUsa } from "d3-geo";
import type { ZctaRow } from "./zips";

export interface Airport {
  status: "current" | "alternate" | "former";
  community: string;
  airport: string;
  ended: string;
  lat: number;
  lon: number;
}

const COLORS = { served: "#1b9e77", former: "#d95f02", neither: "#7570b3" };

/** counts: pasted individuals per ZCTA. Background = every ZCTA, faint. */
export function buildSpec(
  allRows: ZctaRow[],
  airports: Airport[],
  counts: Map<string, number>,
  width: number | "container" = "container",
): TopLevelSpec {
  // Drop anything albersUsa cannot project (PR, USVI, Guam, far Aleutians...).
  const proj = geoAlbersUsa();
  const drawable = (p: { lon: number; lat: number }) => proj([p.lon, p.lat]) !== null;
  const rows = allRows.filter(drawable);
  const mine = rows
    .filter((r) => counts.has(r.zcta))
    .map((r) => ({ ...r, n: counts.get(r.zcta)! }));
  const lonlat = {
    longitude: { field: "lon", type: "quantitative" },
    latitude: { field: "lat", type: "quantitative" },
  } as const;
  return {
    $schema: "https://vega.github.io/schema/vega-lite/v6.json",
    width,
    height: 560,
    autosize: { type: "fit", contains: "padding" },
    projection: { type: "albersUsa" },
    datasets: { all: rows, mine, airports: airports.filter(drawable) },
    layer: [
      {
        data: { name: "all" },
        mark: { type: "square", size: 1.5, color: "#e3e3e3" },
        encoding: { ...lonlat },
      },
      {
        data: { name: "mine" },
        mark: { type: "circle", opacity: 0.75, stroke: "#fff", strokeWidth: 0.3 },
        encoding: {
          ...lonlat,
          size: {
            field: "n", type: "quantitative",
            scale: { type: "sqrt", domain: [0, Math.max(10, ...mine.map((r) => r.n))], range: [0, 400] },
            legend: { title: "Individuals", format: "d", tickCount: 4 },
          },
          color: {
            field: "class", type: "nominal", title: "Your ZIPs, within 50 mi of",
            scale: { domain: ["served", "former", "neither"], range: Object.values(COLORS) },
            legend: {
              labelExpr:
                "datum.value == 'served' ? 'a current EAS airport' : datum.value == 'former' ? 'a former EAS airport only' : 'no EAS airport'",
            },
          },
          tooltip: [
            { field: "zcta", title: "ZIP" },
            { field: "n", title: "Individuals" },
            { field: "near_current", title: "Nearest current EAS" },
            { field: "near_current_mi", title: "mi" },
            { field: "near_former", title: "Nearest former EAS" },
            { field: "near_former_mi", title: "mi " },
          ],
        },
      },
      {
        data: { name: "airports" },
        mark: { type: "point", size: 70, filled: false, strokeWidth: 1.6, color: "#222" },
        encoding: {
          ...lonlat,
          shape: {
            field: "status", type: "nominal", legend: { title: "EAS airport" },
            scale: { domain: ["current", "alternate", "former"], range: ["circle", "circle", "cross"] },
          },
          tooltip: [{ field: "community" }, { field: "airport" }, { field: "status" }, { field: "ended" }],
        },
      },
    ],
    config: { view: { stroke: null } },
    resolve: { scale: { color: "independent" }, legend: { color: "independent" } },
  };
}
