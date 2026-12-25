export type EasClass = "served" | "former" | "neither";

export interface ZctaRow {
  zcta: string;
  lat: number;
  lon: number;
  near_current_mi: number;
  near_former_mi: number;
  near_current: string;
  near_former: string;
  class: EasClass;
}

/** Pull 5-digit ZIPs out of arbitrary pasted text (ZIP+4 truncated to 5).
 *  With padShort, a lone 4-digit token is read as a ZIP whose leading zero a
 *  spreadsheet dropped (e.g. 2139 -> 02139). */
export function extractZips(text: string, padShort = false): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/(?<![\d-])(\d{4,5})(?:-\d{4})?(?![\d-])/g)) {
    const t = m[1];
    if (t.length === 5) out.push(t);
    else if (padShort) out.push("0" + t);
  }
  return out;
}

export interface ClassTotals {
  individuals: number;
  zips: number;
  medianMilesToCurrent: number;
}

export interface Summary {
  total: number;
  matched: number;
  unmatched: string[];
  byClass: Record<EasClass, ClassTotals>;
  counts: Map<string, number>;
}

function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}

export function summarize(zips: string[], table: Map<string, ZctaRow>): Summary {
  const counts = new Map<string, number>();
  const unmatched = new Set<string>();
  const dists: Record<EasClass, number[]> = { served: [], former: [], neither: [] };
  const zipSets: Record<EasClass, Set<string>> = {
    served: new Set(),
    former: new Set(),
    neither: new Set(),
  };
  let matched = 0;
  for (const z of zips) {
    const row = table.get(z);
    if (!row) {
      unmatched.add(z);
      continue;
    }
    matched++;
    counts.set(z, (counts.get(z) ?? 0) + 1);
    dists[row.class].push(row.near_current_mi);
    zipSets[row.class].add(z);
  }
  const mk = (c: EasClass): ClassTotals => ({
    individuals: dists[c].length,
    zips: zipSets[c].size,
    medianMilesToCurrent: median(dists[c]),
  });
  return {
    total: zips.length,
    matched,
    unmatched: [...unmatched].sort(),
    byClass: { served: mk("served"), former: mk("former"), neither: mk("neither") },
    counts,
  };
}
