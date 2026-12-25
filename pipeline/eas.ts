/** Parse Wikipedia's Essential Air Service tables (via wtf_wikipedia), geocode each
 *  airport against OurAirports, and write data/eas_airports.csv, data/eas_routes.csv
 *  and data/eas_unmatched.csv.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { compareTwoStrings } from "string-similarity";
import wtf from "wtf_wikipedia";
import { DATA, RAW, readCsv, writeCsv, type Row } from "./lib";

export type Status = "current" | "alternate" | "former";

export interface EasRecord {
  status: Status;
  state: string;
  community: string;
  airport: string;
  wiki: string;
  ended: string;
  hubs: string[];
}

export interface Geocoded extends EasRecord {
  lat: string;
  lon: string;
  ident: string;
}

interface Cell {
  text?: string;
  links?: { text?: string; page?: string }[];
}

/** A table cell by header name; wtf keys cells by the header text. */
function cell(row: Record<string, Cell>, ...names: string[]): Cell {
  for (const n of names) {
    const k = Object.keys(row).find((h) => h.toLowerCase().startsWith(n.toLowerCase()));
    if (k) return row[k];
  }
  return {};
}

export function parseEas(text: string): EasRecord[] {
  const recs: EasRecord[] = [];
  let status: Status | null = null;
  for (const s of wtf(text).sections()) {
    const h = (s.title() ?? "").toLowerCase();
    if (h.includes("formerly")) status = "former";
    else if (h.startsWith("subsidized eas")) status = "current";
    else if (h.startsWith("alternate")) status = "alternate";
    else if (h.startsWith("community flexibility") || h === "see also" || h === "references")
      status = null;
    if (!status) continue;
    for (const t of s.tables() as unknown as { json(): unknown }[]) {
      for (const row of t.json() as unknown as Record<string, Cell>[]) {
        const airport = cell(row, "airport");
        const link = airport.links?.[0];
        const dest = cell(row, "destinations", "service to hub").text ?? "";
        recs.push({
          status,
          // Alaska's tables have no state column
          state: cell(row, "jurisdiction", "state").text ?? "AK",
          community: cell(row, "community").text ?? "",
          airport: link?.text ?? link?.page ?? airport.text ?? "",
          wiki: link?.page ?? "",
          ended: status === "former" ? (cell(row, "ended").text ?? "") : "",
          hubs: [...new Set([...dest.matchAll(/\(([A-Z]{3})\)/g)].map((m) => m[1]))].sort(),
        });
      }
    }
  }
  return recs;
}

/** Lowercase, dash-normalize, drop parentheticals and punctuation. */
export function norm(name: string): string {
  return name
    .toLowerCase()
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\(.*?\)/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const wikiTitle = (url: string) => decodeURIComponent(url.split("/").pop()!).replace(/_/g, " ");

export function geocode(recs: EasRecord[], airports: Row[], overrides: Row[]) {
  const us = airports.filter((r) => r.iso_country === "US");
  const byIdent = new Map(airports.map((r) => [r.ident, r]));
  const byWiki = new Map(
    us.filter((r) => r.wikipedia_link).map((r) => [wikiTitle(r.wikipedia_link), r]),
  );
  const byNormWiki = new Map([...byWiki].map(([k, v]) => [norm(k), v]));
  const over = new Map(overrides.map((o) => [`${o.state}|${o.airport}`, byIdent.get(o.ident)!]));
  const byState = new Map<string, Row[]>();
  for (const r of us) {
    if (r.type === "closed") continue;
    const st = r.iso_region.slice(3);
    byState.set(st, [...(byState.get(st) ?? []), r]);
  }
  const fuzzy = (r: EasRecord): Row | undefined => {
    const cands = new Map((byState.get(r.state) ?? []).map((c) => [norm(c.name), c]));
    for (const key of [r.airport, r.wiki]) {
      let best: [number, Row] | undefined;
      for (const [n, row] of cands) {
        const score = compareTwoStrings(norm(key), n);
        if (score >= 0.85 && (!best || score > best[0])) best = [score, row];
      }
      if (best) return best[1];
    }
    return undefined;
  };

  const ok: Geocoded[] = [];
  const missing: EasRecord[] = [];
  for (const r of recs) {
    const a =
      over.get(`${r.state}|${r.airport}`) ??
      byWiki.get(r.wiki) ??
      byNormWiki.get(norm(r.wiki)) ??
      fuzzy(r);
    if (a) ok.push({ ...r, lat: a.latitude_deg, lon: a.longitude_deg, ident: a.ident });
    else missing.push(r);
  }
  return { ok, missing };
}

/** IATA -> OurAirports row, preferring airports with scheduled service. */
export function hubIndex(airports: Row[]): Map<string, Row> {
  const idx = new Map<string, Row>();
  for (const r of airports) {
    const code = r.iata_code;
    if (r.iso_country !== "US" || !code || r.type === "closed") continue;
    if (!idx.has(code) || r.scheduled_service === "yes") idx.set(code, r);
  }
  return idx;
}

/** One row per (EAS airport, hub). */
export function routesFrom(recs: Geocoded[], airports: Row[]) {
  const hubs = hubIndex(airports);
  const rows: Row[] = [];
  const unresolved = new Set<string>();
  for (const r of recs) {
    for (const code of r.hubs) {
      const h = hubs.get(code);
      if (!h) unresolved.add(code);
      else if (h.ident !== r.ident) {
        rows.push({
          status: r.status,
          community: r.community,
          origin: r.ident,
          olat: r.lat,
          olon: r.lon,
          hub: code,
          hub_ident: h.ident,
          hlat: h.latitude_deg,
          hlon: h.longitude_deg,
          ended: r.ended,
        });
      }
    }
  }
  return { rows, unresolved: [...unresolved].sort() };
}

export function runEas(): void {
  const text = readFileSync(resolve(RAW, "eas_wikipedia.wikitext"), "utf8");
  const airports = readCsv(resolve(RAW, "airports.csv"));
  const recs = parseEas(text);
  const { ok, missing } = geocode(recs, airports, readCsv(resolve(DATA, "airport_overrides.csv")));
  const { rows, unresolved } = routesFrom(ok, airports);
  writeCsv(resolve(DATA, "eas_airports.csv"), ok, [
    "status",
    "state",
    "community",
    "airport",
    "ended",
    "lat",
    "lon",
    "ident",
  ]);
  writeCsv(resolve(DATA, "eas_routes.csv"), rows);
  writeCsv(resolve(DATA, "eas_unmatched.csv"), missing, [
    "status",
    "state",
    "community",
    "airport",
    "wiki",
    "ended",
  ]);
  const n = (s: Status) => recs.filter((r) => r.status === s).length;
  console.log(
    `parsed current=${n("current")} alternate=${n("alternate")} former=${n("former")}; ` +
      `${ok.length} geocoded, ${missing.length} unmatched; ${rows.length} routes; unresolved hubs: ${unresolved.join(",")}`,
  );
}
