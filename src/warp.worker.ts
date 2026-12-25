/// Runs go-cart-wasm off the main thread (a warp takes tens of seconds).
import initGoCart from "go-cart-wasm";
import wasmUrl from "go-cart-wasm/dist/cart.wasm?url";
import { buildMesh, warpPoints, type Pt } from "./diffusion";

export interface WarpRequest {
  pts: Pt[];
  weight: [string, number][];
  cell: number;
}
export type WarpResponse =
  | { ok: true; pos: [string, number, number][] }
  | { ok: false; error: string };

self.onmessage = async (ev: MessageEvent<WarpRequest>) => {
  try {
    const { pts, weight, cell } = ev.data;
    const mesh = buildMesh(pts, new Map(weight), cell);
    const GoCart = await initGoCart({ locateFile: () => wasmUrl });
    const warped = GoCart.makeCartogram(mesh.fc, "v") as GeoJSON.FeatureCollection<GeoJSON.Polygon>;
    const pos = [...warpPoints(pts, mesh, warped)].map(
      ([id, [x, y]]) => [id, x, y] as [string, number, number],
    );
    (self as unknown as Worker).postMessage({ ok: true, pos } satisfies WarpResponse);
  } catch (e) {
    (self as unknown as Worker).postMessage({ ok: false, error: String(e) } satisfies WarpResponse);
  }
};
