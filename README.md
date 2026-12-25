# eas-zips

All ~33.8k ZIP Code Tabulation Areas overlaid on a map with current and former
Essential Air Service (EAS) airports, in the vein of
[us-cartograms](https://github.com/gavmor/us-cartograms) (Vega-Lite, static page).

Each ZCTA centroid is classed by great-circle distance (50 mi threshold):
**served** (a current/alternate EAS airport), **former** (only a former EAS
airport), **neither**.

```sh
uv sync
scripts/build_data.sh                      # EAS tables, ZCTA distances, T-100 route passengers
uv run python pipeline/parse_eas.py        # EAS tables -> data/eas_airports.csv
uv run python -m pipeline.zip_distances    # -> data/zcta_eas.csv
uv run python -m pipeline.render_preview   # -> docs/preview.png
python3 -m http.server 8000                # open /pages/index.html
uv run python -m pytest
```

## Data and caveats

- ZIP centroids: Census 2024 Gazetteer ZCTAs (ZCTAs approximate ZIPs; 33,791, not the 42k ZIP list).
- Airport coordinates: OurAirports. 10 airports needed manual matching (`data/airport_overrides.csv`).
- EAS lists: Wikipedia's *Essential Air Service* article (142 current, 13 alternate, 90 former),
  scraped from `data/raw/eas_wikipedia.wikitext`. transportation.gov blocks scripted
  access, so the DOT primary lists are not yet used. **The former list is likely
  incomplete** against DOT's "terminated since 1989" PDF, and the page contains unsourced-looking rows; verify before publishing.
- The map shows airports and proximity, not actual route lines or driving distance.

## Web app (`web/`)

pnpm + Vite + Preact + Mantine 8 + Vega-Lite. Paste a list of ZIPs (one per person); they are
parsed, joined to `data/zcta_eas.csv`, and drawn in the browser. Nothing is uploaded.
The "Contiguous diffusion" switch warps the map so area follows your headcount: it tiles
the map in 28 px cells, runs go-cart-wasm (Gastner–Seguy–More flow-based cartogram) in a
Web Worker (~25 s), and places each dot by bilinear interpolation inside its warped cell.
`pnpm install && pnpm dev` / `pnpm test` / `pnpm build`. Pushes to `main` deploy via
`.github/workflows/pages.yml`.
