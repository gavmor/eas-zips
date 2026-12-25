/** For every ZCTA centroid: nearest current/alternate and nearest former EAS airport.
 *  class = served (nearest current <= 50 mi) | former (not served, a former airport within
 *  50 mi) | neither. Writes data/zcta_eas.csv.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { geoDistance } from "d3-geo";
import { tsvParse } from "d3-dsv";
import { DATA, EARTH_MI, RAW, readCsv, writeCsv } from "./lib";

export const THRESHOLD_MI = 50;
export type EasClass = "served" | "former" | "neither";

export interface Site {
  ident: string;
  lon: number;
  lat: number;
}

export const miles = (a: [number, number], b: [number, number]) => geoDistance(a, b) * EARTH_MI;

export function nearest(p: [number, number], sites: Site[]): { ident: string; mi: number } {
  let best = { ident: "", mi: Infinity };
  for (const s of sites) {
    const mi = miles(p, [s.lon, s.lat]);
    if (mi < best.mi) best = { ident: s.ident, mi };
  }
  return best;
}

export function classify(currentMi: number, formerMi: number, threshold = THRESHOLD_MI): EasClass {
  return currentMi <= threshold ? "served" : formerMi <= threshold ? "former" : "neither";
}

const round = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;

export function runZips(): void {
  const gaz = tsvParse(readFileSync(resolve(RAW, "2024_Gaz_zcta_national.txt"), "utf8"));
  const key = (name: string) => gaz.columns.find((c) => c.trim() === name)!;
  const [kz, klat, klon] = [key("GEOID"), key("INTPTLAT"), key("INTPTLONG")];

  const airports = readCsv(resolve(DATA, "eas_airports.csv"));
  const sites = (pred: (s: string) => boolean): Site[] => [
    ...new Map(
      airports
        .filter((a) => pred(a.status))
        .map((a) => [a.ident, { ident: a.ident, lon: +a.lon, lat: +a.lat }]),
    ).values(),
  ];
  const current = sites((s) => s === "current" || s === "alternate");
  const former = sites((s) => s === "former");

  const out = gaz.map((g) => {
    const p: [number, number] = [+g[klon]!, +g[klat]!];
    const c = nearest(p, current);
    const f = nearest(p, former);
    return {
      zcta: g[kz]!.trim(),
      lat: round(p[1], 4),
      lon: round(p[0], 4),
      near_current_mi: round(c.mi, 1),
      near_former_mi: round(f.mi, 1),
      near_current: c.ident,
      near_former: f.ident,
      class: classify(c.mi, f.mi),
    };
  });
  writeCsv(resolve(DATA, "zcta_eas.csv"), out);
  const tally: Record<string, number> = {};
  for (const r of out) tally[r.class] = (tally[r.class] ?? 0) + 1;
  console.log(out.length, "ZCTAs", tally);
}
