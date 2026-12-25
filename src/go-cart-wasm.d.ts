declare module "go-cart-wasm" {
  interface GoCart {
    makeCartogram(data: GeoJSON.FeatureCollection, field: string): GeoJSON.FeatureCollection;
  }
  export default function initGoCart(opts?: {
    locateFile?: (p: string) => string;
  }): Promise<GoCart>;
}
