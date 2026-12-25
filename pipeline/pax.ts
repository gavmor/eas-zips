/** Add T-100 passengers (both directions, summed over carriers and months) to
 *  data/eas_routes.csv.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { csvParse } from "d3-dsv";
import { DATA, RAW, readCsv, writeCsv, type Row } from "./lib";

export const pairKey = (a: string, b: string) => [a, b].sort().join("-");

/** Passengers per unordered airport pair. */
export function pairPassengers(t100: { ORIGIN: string; DEST: string; PASSENGERS: string }[]) {
  const totals = new Map<string, number>();
  for (const r of t100) {
    const k = pairKey(r.ORIGIN, r.DEST);
    totals.set(k, (totals.get(k) ?? 0) + Number(r.PASSENGERS));
  }
  return totals;
}

export function runPax(year = 2024): void {
  const routes = readCsv(resolve(DATA, "eas_routes.csv"));
  const iata = new Map(
    readCsv(resolve(RAW, "airports.csv")).map((a: Row) => [a.ident, a.iata_code]),
  );
  const t100 = csvParse(
    readFileSync(resolve(RAW, `t100_${year}.csv`), "utf8"),
  ) as unknown as Parameters<typeof pairPassengers>[0];
  const totals = pairPassengers(t100);
  const out = routes.map((r) => {
    const origin_iata = iata.get(r.origin) ?? "";
    return {
      ...r,
      origin_iata,
      [`pax_${year}`]: Math.round(totals.get(pairKey(origin_iata, r.hub)) ?? 0),
    };
  });
  writeCsv(resolve(DATA, "eas_routes.csv"), out);
  const cur = out.filter((r) => r.status !== "former");
  console.log(
    `${cur.length} current/alternate routes, ${cur.filter((r) => Number(r[`pax_${year}`]) > 0).length} with ${year} passengers`,
  );
}
