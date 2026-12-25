import { useEffect, useMemo, useState } from "preact/hooks";
import type { EasData } from "./data";
import { project, type Pt } from "./diffusion";
import { aptKey, type Positions } from "./schema";
import type { WarpRequest, WarpResponse } from "./warp.worker";

const CELL = 28;

/** Everything the diffusion mesh needs, in Albers-USA pixels. */
export function warpPoints({ rows, airports, routes }: EasData): Pt[] {
  const out: Pt[] = [];
  const add = (id: string, lon: number, lat: number) => {
    const p = project(lon, lat);
    if (p) out.push({ id, x: p[0], y: p[1] });
  };
  for (const r of rows) add(r.zcta, r.lon, r.lat);
  for (const a of airports) add(aptKey(a.ident), a.lon, a.lat);
  for (const r of routes) add(aptKey(r.hub_ident), r.hlon, r.hlat);
  return out;
}

interface WarpState {
  pos: Positions | null;
  warping: boolean;
  error: string;
}
const IDLE: WarpState = { pos: null, warping: false, error: "" };

/** Warps the map so area follows `counts`, in a Worker (go-cart takes tens of seconds).
 *  The Worker lives and dies inside the effect: changed inputs or disabling cancel it. */
export function useWarp(data: EasData, counts: Map<string, number>, enabled: boolean): WarpState {
  const [state, setState] = useState<WarpState>(IDLE);
  const pts = useMemo(() => (enabled ? warpPoints(data) : []), [enabled, data]);

  useEffect(() => {
    if (!enabled || !pts.length || !counts.size) {
      setState(IDLE);
      return;
    }
    setState((s) => ({ ...s, warping: true, error: "" }));
    const wk = new Worker(new URL("./warp.worker.ts", import.meta.url), { type: "module" });
    wk.onmessage = (ev: MessageEvent<WarpResponse>) => {
      const m = ev.data;
      setState(
        m.ok
          ? { pos: new Map(m.pos.map(([id, x, y]) => [id, [x, y]])), warping: false, error: "" }
          : { pos: null, warping: false, error: m.error },
      );
    };
    wk.onerror = (e) => setState({ pos: null, warping: false, error: e.message });
    const req: WarpRequest = { pts, weight: [...counts], cell: CELL };
    wk.postMessage(req);
    return () => wk.terminate();
  }, [enabled, pts, counts]);

  return state;
}
