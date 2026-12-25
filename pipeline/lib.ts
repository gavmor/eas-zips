import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { csvFormat, csvParse } from "d3-dsv";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const RAW = resolve(ROOT, "data/raw");
export const DATA = resolve(ROOT, "data");

export type Row = Record<string, string>;

export function readCsv(path: string): Row[] {
  return csvParse(readFileSync(path, "utf8")) as unknown as Row[];
}

export function writeCsv(path: string, rows: object[], columns?: string[]): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, csvFormat(rows, columns as never[] | undefined));
}

/** Earth radius in miles, for converting d3-geo great-circle radians. */
export const EARTH_MI = 3958.8;
