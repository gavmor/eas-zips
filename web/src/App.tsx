import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { csvParse, autoType } from "d3-dsv";
import embed from "vega-embed";
import { buildSpec, type Airport } from "./spec";
import { extractZips, summarize, type EasClass, type ZctaRow } from "./zips";

const base = import.meta.env.BASE_URL;

async function loadCsv<T extends object>(name: string): Promise<T[]> {
  const text = await (await fetch(`${base}data/${name}`)).text();
  return csvParse(text, (d) => {
    const row = autoType(d) as Record<string, unknown>;
    if ("zcta" in row) row.zcta = String(d.zcta).padStart(5, "0");
    return row as T;
  });
}

const LABEL: Record<EasClass, string> = {
  served: "Within 50 mi of a current EAS airport",
  former: "Only near a former EAS airport",
  neither: "Near no EAS airport",
};

export function App() {
  const [rows, setRows] = useState<ZctaRow[]>([]);
  const [airports, setAirports] = useState<Airport[]>([]);
  const [text, setText] = useState("");
  const [padShort, setPadShort] = useState(false);
  const [err, setErr] = useState("");
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    Promise.all([loadCsv<ZctaRow>("zcta_eas.csv"), loadCsv<Airport>("eas_airports.csv")])
      .then(([r, a]) => { setRows(r); setAirports(a); })
      .catch((e) => setErr(String(e)));
  }, []);

  const table = useMemo(() => new Map(rows.map((r) => [r.zcta, r])), [rows]);
  const summary = useMemo(
    () => summarize(extractZips(text, padShort), table),
    [text, padShort, table],
  );

  useEffect(() => {
    if (!el.current || !rows.length) return;
    embed(el.current, buildSpec(rows, airports, summary.counts) as never, { actions: false })
      .catch((e) => setErr(String(e)));
  }, [rows, airports, summary]);

  const pct = (n: number) => (summary.matched ? ((100 * n) / summary.matched).toFixed(1) + "%" : "–");

  return (
    <main>
      <h1>Essential Air Service and your ZIP codes</h1>
      <p class="note">
        Paste ZIP codes, one per person (any separators; ZIP+4 is fine). Everything runs in
        your browser; nothing is uploaded.
      </p>
      <div class="layout">
        <section class="side">
          <textarea
            value={text}
            placeholder={"94041\n02139\n83001, 59301-1234 …"}
            onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
          />
          <label>
            <input type="checkbox" checked={padShort}
              onChange={(e) => setPadShort((e.target as HTMLInputElement).checked)} />
            {" "}Restore dropped leading zero on 4-digit codes
          </label>
          <p>
            <b>{summary.total.toLocaleString()}</b> ZIPs read,{" "}
            <b>{summary.matched.toLocaleString()}</b> placed on the map
            {summary.unmatched.length > 0 && (
              <>, <b>{summary.unmatched.length}</b> unmatched distinct codes (not ZCTAs, e.g. PO-box-only ZIPs)</>
            )}.
          </p>
          <table>
            <thead>
              <tr><th></th><th>People</th><th>%</th><th>Median mi to current EAS</th></tr>
            </thead>
            <tbody>
              {(["served", "former", "neither"] as EasClass[]).map((c) => (
                <tr key={c}>
                  <td>{LABEL[c]}</td>
                  <td>{summary.byClass[c].individuals.toLocaleString()}</td>
                  <td>{pct(summary.byClass[c].individuals)}</td>
                  <td>{Number.isNaN(summary.byClass[c].medianMilesToCurrent)
                    ? "–" : summary.byClass[c].medianMilesToCurrent.toFixed(0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {summary.unmatched.length > 0 && (
            <details>
              <summary>Unmatched codes</summary>
              <code>{summary.unmatched.slice(0, 200).join(" ")}</code>
            </details>
          )}
        </section>
        <section class="map">
          {err && <p class="err">{err}</p>}
          {!rows.length && !err && <p>Loading ZIP data…</p>}
          <div ref={el} />
          <p class="note">
            Distance is great-circle from ZCTA centroid to airport, not driving. EAS lists
            come from Wikipedia's article (the former list is likely incomplete).
          </p>
        </section>
      </div>
    </main>
  );
}
