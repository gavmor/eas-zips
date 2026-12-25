/** Download the raw inputs into data/raw (gitignored except the Wikipedia snapshot):
 *  - OurAirports airports.csv
 *  - Census 2024 Gazetteer ZCTA centroids
 *  - BTS T-100 Domestic Market for one year (TranStats form POST)
 */
import { existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { unzipSync } from "fflate";
import { RAW } from "./lib";

const AIRPORTS = "https://davidmegginson.github.io/ourairports-data/airports.csv";
const GAZ =
  "https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2024_Gazetteer/2024_Gaz_zcta_national.zip";
const T100 =
  "https://www.transtats.bts.gov/DL_SelectFields.aspx?gnoyr_VQ=FIL&QO_fu146_anzr=Nv4%20Pn44vr45";
const T100_FIELDS = ["PASSENGERS", "ORIGIN", "DEST", "YEAR", "MONTH", "UNIQUE_CARRIER_NAME"];

const HEADERS = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) eas-zips-research" };

async function get(url: string): Promise<{ buf: Uint8Array; cookie: string }> {
  const r = await fetch(url, { headers: HEADERS });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const cookie = r.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return { buf: new Uint8Array(await r.arrayBuffer()), cookie };
}

function hidden(html: string, name: string): string {
  const m = html.match(new RegExp(`name="${name}" id="${name}" value="([^"]*)"`));
  if (!m) throw new Error(`missing ${name} on the T-100 form`);
  return m[1];
}

/** Pick the largest file in a zip (T-100 ships a small field-description csv beside the data). */
export function largestEntry(zip: Uint8Array): Uint8Array {
  const files = Object.values(unzipSync(zip));
  return files.reduce((a, b) => (b.length > a.length ? b : a));
}

export async function fetchT100(year: number): Promise<void> {
  const page = await get(T100);
  const html = new TextDecoder().decode(page.buf);
  const body = new URLSearchParams({
    __VIEWSTATE: hidden(html, "__VIEWSTATE"),
    __VIEWSTATEGENERATOR: hidden(html, "__VIEWSTATEGENERATOR"),
    __EVENTVALIDATION: hidden(html, "__EVENTVALIDATION"),
    cboGeography: "All",
    cboYear: String(year),
    cboPeriod: "All",
    chkDownloadZip: "on",
    btnDownload: "Download",
  });
  for (const f of T100_FIELDS) body.set(f, "on");
  const r = await fetch(T100, {
    method: "POST",
    body,
    headers: { ...HEADERS, cookie: page.cookie },
  });
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf[0] !== 0x50 || buf[1] !== 0x4b) {
    throw new Error(
      `T-100: no zip returned (HTTP ${r.status}, ${r.headers.get("content-type")}): ${new TextDecoder().decode(buf.slice(0, 200))}`,
    );
  }
  writeFileSync(resolve(RAW, `t100_${year}.csv`), largestEntry(buf));
}

export async function fetchRaw(year = 2024): Promise<void> {
  const airports = resolve(RAW, "airports.csv");
  if (!existsSync(airports)) writeFileSync(airports, (await get(AIRPORTS)).buf);
  const gaz = resolve(RAW, "2024_Gaz_zcta_national.txt");
  if (!existsSync(gaz)) writeFileSync(gaz, largestEntry((await get(GAZ)).buf));
  if (!existsSync(resolve(RAW, `t100_${year}.csv`))) await fetchT100(year);
}
