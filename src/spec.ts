import type { TopLevelSpec } from "vega-lite";
import { project } from "./diffusion";
import type { ZctaRow } from "./zips";

export interface Airport {
  status: "current" | "alternate" | "former";
  ident: string;
  community: string;
  airport: string;
  ended: string;
  lat: number;
  lon: number;
}

const COLORS = { served: "#1b9e77", former: "#d95f02", neither: "#7570b3" };

export type Positions = Map<string, [number, number]>;

export interface Route {
  status: "current" | "alternate" | "former";
  community: string;
  origin: string;
  hub: string;
  hub_ident: string;
  olat: number;
  olon: number;
  hlat: number;
  hlon: number;
  ended: string;
  pax_2024: number;
}

export interface SpecOpts {
  width: number;
  dark: boolean;
  /** warped positions keyed by ZCTA / "apt:<ident>"; absent = plain Albers USA */
  pos?: Positions;
  routes?: Route[];
  show?: { current: boolean; former: boolean };
}

export const airportKey = (a: Airport) => `apt:${a.ident}`;

/** counts: pasted individuals per ZCTA. Background = every ZCTA, faint.
 *  Everything is drawn in Albers-USA pixel space (x, y) so a diffusion warp
 *  is just a different set of coordinates. */
export function buildSpec(
  allRows: ZctaRow[],
  allAirports: Airport[],
  counts: Map<string, number>,
  { width, dark, pos, routes = [], show = { current: true, former: true } }: SpecOpts,
): TopLevelSpec {
  const ink = dark ? "#c9c9c9" : "#333";
  const faint = dark ? "#3a3a3a" : "#e3e3e3";
  const narrow = width < 600;

  const place = (key: string, lon: number, lat: number): [number, number] | null =>
    pos?.get(key) ?? project(lon, lat);
  const rows = allRows.flatMap((r) => {
    const p = place(r.zcta, r.lon, r.lat);
    return p ? [{ ...r, x: p[0], y: p[1] }] : [];
  });
  const airports = allAirports.flatMap((a) => {
    const p = place(airportKey(a), a.lon, a.lat);
    return p ? [{ ...a, x: p[0], y: p[1] }] : [];
  });
  const mine = rows
    .filter((r) => counts.has(r.zcta))
    .map((r) => ({ ...r, n: counts.get(r.zcta)! }));

  const routeRows = routes.flatMap((r) => {
    const isFormer = r.status === "former";
    if (isFormer ? !show.former : !show.current) return [];
    const a = place(`apt:${r.origin}`, r.olon, r.olat);
    const b = place(`apt:${r.hub_ident}`, r.hlon, r.hlat);
    if (!a || !b) return [];
    return [
      {
        kind: isFormer ? "former route" : "current route",
        community: r.community,
        hub: r.hub,
        ended: r.ended,
        pax: r.pax_2024,
        w: isFormer ? 0 : r.pax_2024,
        x: a[0],
        y: a[1],
        x2: b[0],
        y2: b[1],
      },
    ];
  });
  const hubs = [
    ...new Map(
      routes.flatMap((r) => {
        const p = place(`apt:${r.hub_ident}`, r.hlon, r.hlat);
        return p ? [[r.hub, { hub: r.hub, x: p[0], y: p[1] }] as const] : [];
      }),
    ).values(),
  ];

  const xs = rows.map((r) => r.x),
    ys = rows.map((r) => r.y);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const plotW = narrow ? width : Math.max(200, width - 190);
  const plotH = Math.round((plotW * (y1 - y0)) / (x1 - x0));
  const height = plotH + (narrow ? 130 : 0);
  const pad = 6;

  const xy: { x: object; y: object } = {
    x: {
      field: "x",
      type: "quantitative",
      axis: null,
      scale: { domain: [x0 - pad, x1 + pad], nice: false },
    },
    y: {
      field: "y",
      type: "quantitative",
      axis: null,
      scale: { domain: [y0 - pad, y1 + pad], reverse: true, nice: false },
    },
  };

  return {
    $schema: "https://vega.github.io/schema/vega-lite/v6.json",
    width: plotW,
    height: plotH,
    autosize: { type: "fit", contains: "padding" },
    datasets: { all: rows, mine, airports, routes: routeRows, hubs },
    layer: [
      {
        data: { name: "all" },
        mark: { type: "square", size: 1.5, color: faint },
        encoding: { ...xy },
      },
      {
        data: { name: "routes" },
        mark: { type: "rule", opacity: 0.75, strokeCap: "round" },
        encoding: {
          x: xy.x,
          y: xy.y,
          x2: { field: "x2" },
          y2: { field: "y2" },
          color: {
            field: "kind",
            type: "nominal",
            scale: {
              domain: ["current route", "former route"],
              range: dark ? ["#4fd1a5", "#ff9a52"] : ["#0b6b53", "#d95f02"],
            },
            legend: { title: "Routes (hub links)" },
          },
          strokeDash: {
            field: "kind",
            type: "nominal",
            legend: null,
            scale: {
              domain: ["current route", "former route"],
              range: [
                [1, 0],
                [5, 4],
              ],
            },
          },
          strokeWidth: {
            field: "w",
            type: "quantitative",
            legend: null,
            scale: {
              type: "sqrt",
              domain: [0, Math.max(1, ...routeRows.map((r) => r.w))],
              range: [1, 4.5],
            },
          },
          tooltip: [
            { field: "community" },
            { field: "hub", title: "Hub" },
            { field: "kind", title: "Route" },
            { field: "pax", title: "2024 passengers (T-100)", format: "," },
            { field: "ended", title: "Ended" },
          ],
        },
      },
      {
        data: { name: "hubs" },
        mark: { type: "circle", size: 28, color: ink, opacity: 0.85 },
        encoding: { ...xy, tooltip: [{ field: "hub", title: "Hub" }] },
      },
      {
        data: { name: "mine" },
        mark: { type: "circle", opacity: 0.75, stroke: dark ? "#111" : "#fff", strokeWidth: 0.3 },
        encoding: {
          ...xy,
          size: {
            field: "n",
            type: "quantitative",
            scale: {
              type: "sqrt",
              domain: [0, Math.max(10, ...mine.map((r) => r.n))],
              range: [0, narrow ? 220 : 400],
            },
            legend: counts.size ? { title: "Individuals", format: "d", tickCount: 4 } : null,
          },
          color: {
            field: "class",
            type: "nominal",
            title: "Your ZIPs, within 50 mi of",
            scale: { domain: ["served", "former", "neither"], range: Object.values(COLORS) },
            legend: counts.size
              ? {
                  labelExpr:
                    "datum.value == 'served' ? 'a current EAS airport' : datum.value == 'former' ? 'a former EAS airport only' : 'no EAS airport'",
                }
              : null,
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
        mark: { type: "point", size: 70, filled: false, strokeWidth: 1.6, color: ink },
        encoding: {
          ...xy,
          shape: {
            field: "status",
            type: "nominal",
            legend: { title: "EAS airport" },
            scale: {
              domain: ["current", "alternate", "former"],
              range: ["circle", "circle", "cross"],
            },
          },
          tooltip: [
            { field: "community" },
            { field: "airport" },
            { field: "status" },
            { field: "ended" },
          ],
        },
      },
    ],
    config: {
      background: "transparent",
      view: { stroke: null },
      legend: {
        orient: narrow ? "bottom" : "right",
        labelColor: ink,
        titleColor: ink,
        symbolStrokeColor: ink,
        labelFontSize: 12,
        titleFontSize: 12,
      },
    },
    resolve: { scale: { color: "independent" }, legend: { color: "independent" } },
    usermeta: { totalHeight: height },
  };
}
