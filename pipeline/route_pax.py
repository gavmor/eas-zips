"""Add T-100 passengers (both directions, one year) to data/eas_routes.csv.

Usage: uv run python -m pipeline.route_pax [year]   (needs data/raw/t100_<year>.csv)
"""
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent


def pair_passengers(t100, pairs):
    """Passengers per unordered airport pair. t100 needs ORIGIN, DEST, PASSENGERS."""
    key = t100[["ORIGIN", "DEST"]].apply(lambda r: "-".join(sorted(r)), axis=1)
    by_pair = t100.groupby(key).PASSENGERS.sum()
    return pairs.map(lambda p: float(by_pair.get(p, 0.0)))


def main(year):
    routes = pd.read_csv(ROOT / "data/eas_routes.csv")
    ap = pd.read_csv(ROOT / "data/raw/airports.csv", usecols=["ident", "iata_code"])
    iata = dict(zip(ap.ident, ap.iata_code))
    t100 = pd.read_csv(ROOT / f"data/raw/t100_{year}.csv", usecols=["ORIGIN", "DEST", "PASSENGERS"])
    routes["origin_iata"] = routes.origin.map(iata)
    pairs = routes.apply(lambda r: "-".join(sorted([str(r.origin_iata), r.hub])), axis=1)
    routes[f"pax_{year}"] = pair_passengers(t100, pairs).round().astype(int)
    routes.to_csv(ROOT / "data/eas_routes.csv", index=False)
    cur = routes[routes.status != "former"]
    print(f"{len(cur)} current/alternate routes, {(cur[f'pax_{year}'] > 0).sum()} with {year} passengers")
    print(cur.sort_values(f"pax_{year}").head(5)[["community", "hub", f"pax_{year}"]].to_string())


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 2024)
