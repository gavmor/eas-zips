import type { TopLevelSpec } from "vega-lite";
import { layout, makePlacer, type Layout } from "./placement";
import { THRESHOLD_MI, type Airport, type Positions, type Route, type ZctaRow } from "./schema";

const CLASS_COLORS = { served: "#1b9e77", former: "#d95f02", neither: "#7570b3" };
const ROUTE_KINDS = ["current route", "former route"];
const ROUTE_COLORS = { light: ["#0b6b53", "#d95f02"], dark: ["#4fd1a5", "#ff9a52"] };
const ROUTE_DASH = [
  [1, 0],
  [5, 4],
];
const STATUS_SHAPES = {
  domain: ["current", "alternate", "former"],
  range: ["circle", "circle", "cross"],
};
const CLASS_LABEL_EXPR =
  "datum.value == 'served' ? 'a current EAS airport' : datum.value == 'former' ? 'a former EAS airport only' : 'no EAS airport'";
const PAD = 6;

export interface SpecOpts {
  width: number;
  dark: boolean;
  /** warped positions keyed by ZCTA / aptKey(ident); absent = plain Albers USA */
  pos?: Positions;
  routes?: Route[];
  show?: { current: boolean; former: boolean };
}

/** Per-render look: colours and the narrow-screen switches. */
interface Theme {
  ink: string;
  faint: string;
  halo: string;
  routeColors: string[];
  narrow: boolean;
  /** a ZIP overlay is present (its legends are shown) */
  hasZips: boolean;
}

type Layer = NonNullable<Extract<TopLevelSpec, { layer: unknown }>["layer"]>[number];
type XY = { x: object; y: object };

/** Both axes are hidden and share one fixed domain, so a warp is just different coordinates. */
function xyEncoding(rows: Layout["rows"]): { xy: XY; plotAspect: number } {
  const xs = rows.map((r) => r.x);
  const ys = rows.map((r) => r.y);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  return {
    plotAspect: (y1 - y0) / (x1 - x0),
    xy: {
      x: {
        field: "x",
        type: "quantitative",
        axis: null,
        scale: { domain: [x0 - PAD, x1 + PAD], nice: false },
      },
      y: {
        field: "y",
        type: "quantitative",
        axis: null,
        scale: { domain: [y0 - PAD, y1 + PAD], reverse: true, nice: false },
      },
    },
  };
}

const backgroundLayer = (t: Theme, xy: XY): Layer => ({
  data: { name: "all" },
  // Wheel zooms around the cursor and dragging pans, by rebinding the shared x/y scales.
  // The selection lives on this layer only; the other layers follow through shared scales.
  params: [
    { name: "viewport", select: { type: "interval", encodings: ["x", "y"] }, bind: "scales" },
  ],
  mark: { type: "square", size: 1.5, color: t.faint },
  encoding: { ...xy },
});

const routesLayer = (t: Theme, xy: XY, routes: Layout["routes"]): Layer => ({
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
      scale: { domain: ROUTE_KINDS, range: t.routeColors },
      legend: { title: "Routes (hub links)" },
    },
    strokeDash: {
      field: "kind",
      type: "nominal",
      legend: null,
      scale: { domain: ROUTE_KINDS, range: ROUTE_DASH },
    },
    strokeWidth: {
      field: "w",
      type: "quantitative",
      legend: null,
      scale: { type: "sqrt", domain: [0, Math.max(1, ...routes.map((r) => r.w))], range: [1, 4.5] },
    },
    tooltip: [
      { field: "community" },
      { field: "hub", title: "Hub" },
      { field: "kind", title: "Route" },
      { field: "pax", title: "2024 passengers (T-100)", format: "," },
      { field: "ended", title: "Ended" },
    ],
  },
});

const hubsLayer = (t: Theme, xy: XY): Layer => ({
  data: { name: "hubs" },
  mark: { type: "circle", size: 28, color: t.ink, opacity: 0.85 },
  encoding: { ...xy, tooltip: [{ field: "hub", title: "Hub" }] },
});

const zipsLayer = (t: Theme, xy: XY, mine: Layout["mine"]): Layer => ({
  data: { name: "mine" },
  mark: { type: "circle", opacity: 0.75, stroke: t.halo, strokeWidth: 0.3 },
  encoding: {
    ...xy,
    size: {
      field: "n",
      type: "quantitative",
      scale: {
        type: "sqrt",
        domain: [0, Math.max(10, ...mine.map((r) => r.n))],
        range: [0, t.narrow ? 220 : 400],
      },
      legend: t.hasZips ? { title: "Individuals", format: "d", tickCount: 4 } : null,
    },
    color: {
      field: "class",
      type: "nominal",
      title: `Your ZIPs, within ${THRESHOLD_MI} mi of`,
      scale: { domain: Object.keys(CLASS_COLORS), range: Object.values(CLASS_COLORS) },
      legend: t.hasZips ? { labelExpr: CLASS_LABEL_EXPR } : null,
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
});

const airportsLayer = (t: Theme, xy: XY): Layer => ({
  data: { name: "airports" },
  mark: { type: "point", size: 70, filled: false, strokeWidth: 1.6, color: t.ink },
  encoding: {
    ...xy,
    shape: {
      field: "status",
      type: "nominal",
      legend: { title: "EAS airport" },
      scale: STATUS_SHAPES,
    },
    tooltip: [
      { field: "community" },
      { field: "airport" },
      { field: "status" },
      { field: "ended" },
    ],
  },
});

const themeFor = (dark: boolean, width: number, hasZips: boolean): Theme => ({
  ink: dark ? "#c9c9c9" : "#333",
  faint: dark ? "#3a3a3a" : "#e3e3e3",
  halo: dark ? "#111" : "#fff",
  routeColors: dark ? ROUTE_COLORS.dark : ROUTE_COLORS.light,
  narrow: width < 600,
  hasZips,
});

/** counts: pasted individuals per ZCTA. Background = every ZCTA, faint.
 *  Everything is drawn in Albers-USA pixel space (x, y) so a diffusion warp
 *  is just a different set of coordinates. */
export function buildSpec(
  rows: ZctaRow[],
  airports: Airport[],
  counts: Map<string, number>,
  { width, dark, pos, routes = [], show = { current: true, former: true } }: SpecOpts,
): TopLevelSpec {
  const t = themeFor(dark, width, counts.size > 0);
  const data = layout({ rows, airports, routes, counts, show }, makePlacer(pos));
  const { xy, plotAspect } = xyEncoding(data.rows);

  const plotW = t.narrow ? width : Math.max(200, width - 190);
  const plotH = Math.round(plotW * plotAspect);

  return {
    $schema: "https://vega.github.io/schema/vega-lite/v6.json",
    width: plotW,
    height: plotH,
    autosize: { type: "fit", contains: "padding" },
    datasets: {
      all: data.rows,
      mine: data.mine,
      airports: data.airports,
      routes: data.routes,
      hubs: data.hubs,
    },
    layer: [
      backgroundLayer(t, xy),
      routesLayer(t, xy, data.routes),
      hubsLayer(t, xy),
      zipsLayer(t, xy, data.mine),
      airportsLayer(t, xy),
    ],
    config: {
      background: "transparent",
      view: { stroke: null },
      legend: {
        orient: t.narrow ? "bottom" : "right",
        labelColor: t.ink,
        titleColor: t.ink,
        symbolStrokeColor: t.ink,
        labelFontSize: 12,
        titleFontSize: 12,
      },
    },
    resolve: { scale: { color: "independent" }, legend: { color: "independent" } },
    usermeta: { totalHeight: plotH + (t.narrow ? 130 : 0) },
  };
}
