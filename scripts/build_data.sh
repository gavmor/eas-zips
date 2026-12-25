#!/usr/bin/env bash
# Rebuild every derived CSV in data/ from data/raw. Order matters: route_pax
# amends the routes file that parse_eas writes.
set -euo pipefail
cd "$(dirname "$0")/.."

uv run python pipeline/parse_eas.py
uv run python -m pipeline.zip_distances
[ -f data/raw/t100_2024.csv ] || uv run python pipeline/fetch_t100.py 2024
uv run python -m pipeline.route_pax 2024
