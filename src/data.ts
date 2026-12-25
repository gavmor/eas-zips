import { autoType, csvParse } from "d3-dsv";
import { useEffect, useMemo, useState } from "preact/hooks";
import type { Airport, Route, ZctaRow } from "./schema";

declare const BUILD_TOKEN: string | undefined;

export async function loadCsv<T extends object>(name: string): Promise<T[]> {
  // undefined under vitest, where nothing is served over HTTP anyway
  const v = typeof BUILD_TOKEN === "string" ? `?v=${BUILD_TOKEN}` : "";
  const text = await (await fetch(`${import.meta.env.BASE_URL}data/${name}${v}`)).text();
  return csvParse(text, (d) => {
    const row = autoType(d) as Record<string, unknown>;
    // ZCTAs are strings with significant leading zeros; autoType read them as numbers.
    if ("zcta" in row) row.zcta = String(d.zcta).padStart(5, "0");
    return row as T;
  });
}

export interface EasData {
  rows: ZctaRow[];
  airports: Airport[];
  routes: Route[];
}

const EMPTY: EasData = { rows: [], airports: [], routes: [] };

/** Loads the pipeline's three CSVs once. */
export function useEasData(): EasData & { loading: boolean; error: string } {
  const [data, setData] = useState<EasData>(EMPTY);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    Promise.all([
      loadCsv<ZctaRow>("zcta_eas.csv"),
      loadCsv<Airport>("eas_airports.csv"),
      loadCsv<Route>("eas_routes.csv"),
    ])
      .then(([rows, airports, routes]) => setData({ rows, airports, routes }))
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, []);
  return useMemo(() => ({ ...data, loading, error }), [data, loading, error]);
}
