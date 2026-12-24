"""For every ZCTA centroid, find the nearest current and nearest former EAS airport.

Writes data/zcta_eas.csv: zcta, lat, lon, near_current_mi, near_former_mi,
near_current, near_former (airport idents), class.
class = served (nearest current <= 50 mi), former (not served, but a former
EAS airport within 50 mi), neither.
"""
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parent.parent
EARTH_MI = 3958.8
THRESHOLD_MI = 50.0


def unit(lat, lon):
    la, lo = np.radians(lat), np.radians(lon)
    return np.column_stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)])


def chord_to_miles(chord):
    return 2 * EARTH_MI * np.arcsin(np.clip(chord / 2, 0, 1))


def nearest(zips, airports):
    tree = cKDTree(unit(airports.lat.values, airports.lon.values))
    d, i = tree.query(unit(zips.lat.values, zips.lon.values))
    return chord_to_miles(d), airports.ident.values[i]


def classify(cur_mi, former_mi, threshold=THRESHOLD_MI):
    return np.where(cur_mi <= threshold, "served",
                    np.where(former_mi <= threshold, "former", "neither"))


def main():
    z = pd.read_csv(ROOT / "data/raw/2024_Gaz_zcta_national.txt", sep="\t", dtype={"GEOID": str})
    z.columns = [c.strip() for c in z.columns]
    z = z.rename(columns={"GEOID": "zcta", "INTPTLAT": "lat", "INTPTLONG": "lon"})[["zcta", "lat", "lon"]]
    a = pd.read_csv(ROOT / "data/eas_airports.csv")
    cur = a[a.status.isin(["current", "alternate"])]
    former = a[a.status == "former"]
    z["near_current_mi"], z["near_current"] = nearest(z, cur)
    z["near_former_mi"], z["near_former"] = nearest(z, former)
    z["class"] = classify(z.near_current_mi.values, z.near_former_mi.values)
    z.round({"lat": 4, "lon": 4, "near_current_mi": 1, "near_former_mi": 1}).to_csv(
        ROOT / "data/zcta_eas.csv", index=False)
    print(len(z), z["class"].value_counts().to_dict())


if __name__ == "__main__":
    main()
