import { geoAlbersUsa } from "d3-geo";

/** A point in Albers-USA pixel space (equal-area, as go-cart requires). */
export interface Pt {
  id: string;
  x: number;
  y: number;
}

const proj = geoAlbersUsa();

/** Project lon/lat to Albers pixels; null if albersUsa cannot place it. */
export function project(lon: number, lat: number): [number, number] | null {
  return proj([lon, lat]) as [number, number] | null;
}

export interface Mesh {
  /** GeoJSON square cells (only cells holding at least one point), property `v` = target weight. */
  fc: GeoJSON.FeatureCollection<GeoJSON.Polygon, { v: number }>;
  /** cell index per point id */
  cellOf: Map<string, number>;
  cell: number;
}

/** Tile the plane in `cell`-pixel squares; keep occupied ones. Weight = people in the
 *  cell + a floor, so empty land shrinks a lot but never collapses to zero area. */
export function buildMesh(points: Pt[], weight: Map<string, number>, cell = 10): Mesh {
  const key = (i: number, j: number) => i * 100000 + j;
  const index = new Map<number, number>();
  const feats: GeoJSON.Feature<GeoJSON.Polygon, { v: number }>[] = [];
  const cellOf = new Map<string, number>();
  const people: number[] = [];
  for (const p of points) {
    const i = Math.floor(p.x / cell),
      j = Math.floor(p.y / cell);
    const k = key(i, j);
    let c = index.get(k);
    if (c === undefined) {
      c = feats.length;
      index.set(k, c);
      const x0 = i * cell,
        y0 = j * cell;
      feats.push({
        type: "Feature",
        properties: { v: 0 },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [x0, y0],
              [x0, y0 + cell],
              [x0 + cell, y0 + cell],
              [x0 + cell, y0],
              [x0, y0],
            ],
          ],
        },
      });
      people.push(0);
    }
    cellOf.set(p.id, c);
    people[c] += weight.get(p.id) ?? 0;
  }
  const total = people.reduce((a, b) => a + b, 0);
  const floor = Math.max(total / feats.length, 1) * 0.3;
  feats.forEach((f, c) => (f.properties.v = people[c] + floor));
  return { fc: { type: "FeatureCollection", features: feats }, cellOf, cell };
}

/** Where each point lands: bilinear position inside its (warped) cell quad. */
export function warpPoints(
  points: Pt[],
  mesh: Mesh,
  warped: GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon>,
): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>();
  for (const p of points) {
    const c = mesh.cellOf.get(p.id)!;
    const g = warped.features[c].geometry;
    const ring = (g.type === "Polygon" ? g.coordinates[0] : g.coordinates[0][0]) as number[][];
    const [a, b, d, e] = [ring[0], ring[3], ring[2], ring[1]]; // TL, TR, BR, BL (ring is TL,BL,BR,TR)
    const u = p.x / mesh.cell - Math.floor(p.x / mesh.cell);
    const v = p.y / mesh.cell - Math.floor(p.y / mesh.cell);
    const x = (1 - v) * ((1 - u) * a[0] + u * b[0]) + v * ((1 - u) * e[0] + u * d[0]);
    const y = (1 - v) * ((1 - u) * a[1] + u * b[1]) + v * ((1 - u) * e[1] + u * d[1]);
    out.set(p.id, [x, y]);
  }
  return out;
}
