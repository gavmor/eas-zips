# eas-zips

Essential Air Service (EAS) hub links, current and former, on a map of the US, with an
optional overlay of your own ZIP codes. Live at https://www.gavmor.com/eas-zips/.
Everything is TypeScript: pnpm + Vite + Preact + Mantine 8 + Vega-Lite for the app, and
tsx for the data pipeline.

```sh
pnpm install
pnpm run data          # fetch raw inputs, rebuild every CSV in data/, sync to public/data
pnpm dev               # app (predev syncs data)
pnpm test
pnpm build             # deployed by .github/workflows/pages.yml on push to main
```

Pipeline steps (`pnpm run data:<step>`; each is one function in `pipeline/`):

- `fetch`: OurAirports, Census 2024 Gazetteer ZCTAs, BTS T-100 Domestic Market 2024 (into `data/raw`, cached)
- `eas`: parse Wikipedia's EAS tables (wtf_wikipedia), geocode airports, derive hub links
  -> `data/eas_airports.csv`, `data/eas_routes.csv`
- `zips`: nearest current / former EAS airport per ZCTA -> `data/zcta_eas.csv`
- `pax`: 2024 T-100 passengers per route (both directions) -> `eas_routes.csv`
- `sync`: copy the CSVs the app loads into `public/data`

## What the map shows

- Hub links: each EAS community to its subsidized hub(s), straight lines. Current-route thickness is
  2024 passengers; former routes are thin and dashed.
- Optional ZIP overlay: paste ZIPs (one per person; runs in your browser, nothing uploaded). Each ZCTA
  centroid is classed by great-circle distance (50 mi): within reach of a current EAS airport, only a
  former one, or neither.
- "Contiguous diffusion" warps the map so area follows your headcount: it tiles the map in 28 px
  cells, runs go-cart-wasm (Gastner-Seguy-More flow-based cartogram) in a Web Worker (~25 s), and
  places each dot by bilinear interpolation inside its warped cell.

## Data and caveats

- ZIP centroids are Census ZCTAs (33,791), which approximate ZIPs; PO-box-only ZIPs have none.
- EAS lists come from Wikipedia's _Essential Air Service_ article (snapshot in
  `data/raw/eas_wikipedia.wikitext`; 142 current, 13 alternate, 90 former). transportation.gov blocks
  scripted access, so the DOT primary lists are not used; the former list is likely incomplete.
- 12 airports need manual matching to OurAirports (`data/airport_overrides.csv`).
- T-100 shows 0 passengers for routes that are new or unreported. Distances are straight-line.
