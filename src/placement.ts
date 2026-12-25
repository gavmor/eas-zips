import { project } from "./diffusion";
import { aptKey, type Airport, type Positions, type Route, type ZctaRow } from "./schema";

/** Resolves a keyed point to Albers-USA pixels: the warped position if there is one,
 *  otherwise the plain projection. null where albersUsa cannot place it. */
export type Placer = (key: string, lon: number, lat: number) => [number, number] | null;

export const makePlacer =
  (pos?: Positions | null): Placer =>
  (key, lon, lat) =>
    pos?.get(key) ?? project(lon, lat);

export interface RouteRow {
  kind: "current route" | "former route";
  community: string;
  hub: string;
  ended: string;
  pax: number;
  /** stroke weight: passengers for current routes, 0 for former */
  w: number;
  x: number;
  y: number;
  x2: number;
  y2: number;
}

export interface HubRow {
  hub: string;
  x: number;
  y: number;
}

export type Placed<T> = T & { x: number; y: number };

export interface Layout {
  rows: Placed<ZctaRow>[];
  mine: (Placed<ZctaRow> & { n: number })[];
  airports: Placed<Airport>[];
  routes: RouteRow[];
  hubs: HubRow[];
}

export interface LayoutInput {
  rows: ZctaRow[];
  airports: Airport[];
  routes: Route[];
  counts: Map<string, number>;
  show: { current: boolean; former: boolean };
}

const placeAll = <T>(items: T[], at: (t: T) => [number, number] | null): Placed<T>[] =>
  items.flatMap((t) => {
    const p = at(t);
    return p ? [{ ...t, x: p[0], y: p[1] }] : [];
  });

/** Puts every dataset at its (possibly warped) position; drops what cannot be placed. */
export function layout(
  { rows, airports, routes, counts, show }: LayoutInput,
  place: Placer,
): Layout {
  const placedRows = placeAll(rows, (r) => place(r.zcta, r.lon, r.lat));
  const mine = placedRows
    .filter((r) => counts.has(r.zcta))
    .map((r) => ({ ...r, n: counts.get(r.zcta)! }));

  const routeRows = routes.flatMap((r): RouteRow[] => {
    const isFormer = r.status === "former";
    if (isFormer ? !show.former : !show.current) return [];
    const a = place(aptKey(r.origin), r.olon, r.olat);
    const b = place(aptKey(r.hub_ident), r.hlon, r.hlat);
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
        const p = place(aptKey(r.hub_ident), r.hlon, r.hlat);
        return p ? [[r.hub_ident, { hub: r.hub, x: p[0], y: p[1] }] as const] : [];
      }),
    ).values(),
  ];

  return {
    rows: placedRows,
    mine,
    airports: placeAll(airports, (a) => place(aptKey(a.ident), a.lon, a.lat)),
    routes: routeRows,
    hubs,
  };
}
