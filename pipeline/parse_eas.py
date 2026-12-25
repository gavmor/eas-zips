"""Parse the Wikipedia EAS wikitext into current / former airport records,
geocoded via OurAirports (matched on its wikipedia_link field).

Usage: uv run python pipeline/parse_eas.py
Writes data/eas_airports.csv with columns:
  status (current|former|alternate), state, community, airport, ended, lat, lon, ident
"""
import csv
import re
import sys
from pathlib import Path
from urllib.parse import unquote

import mwparserfromhell

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"


def split_sections(text):
    """Return {heading: body} keyed by the section heading text."""
    parts = re.split(r"^(=+)\s*(.*?)\s*=+\s*$", text, flags=re.M)
    out, i = [], 1
    while i < len(parts):
        out.append((len(parts[i]), parts[i + 1], parts[i + 2]))
        i += 3
    return out


def table_rows(body):
    """Yield (first header cell, row cells) for each wikitable row."""
    for tbl in re.findall(r"\{\|.*?\n\|\}", body, flags=re.S):
        hdr = re.search(r"\n!\s*([^\n]*)", tbl)
        first = hdr.group(1) if hdr else ""
        for row in re.split(r"\n\|-[^\n]*\n", tbl)[1:]:
            cells = re.split(r"\n\|(?!\|)", "\n" + row.strip())
            cells = [c for c in cells if c.strip()]
            yield first, cells


def first_link(cell):
    """Return (target, display) of the first wikilink in a cell, or (None, plain text)."""
    code = mwparserfromhell.parse(cell)
    links = code.filter_wikilinks()
    if links:
        t = str(links[0].title).split("#")[0].strip()
        d = str(links[0].text or links[0].title).strip()
        return t, d
    return None, code.strip_code().strip()


def plain(cell):
    cell = re.sub(r"<ref.*?(/>|</ref>)", "", cell, flags=re.S)
    return mwparserfromhell.parse(cell).strip_code().strip()


def load_airports():
    by_wiki, by_iata = {}, {}
    with open(RAW / "airports.csv", newline="") as f:
        for r in csv.DictReader(f):
            if r["iso_country"] != "US":
                continue
            w = r["wikipedia_link"]
            if w:
                title = unquote(w.rsplit("/", 1)[-1]).replace("_", " ")
                by_wiki[title] = r
            if r["iata_code"]:
                by_iata[r["iata_code"]] = r
    return by_wiki, by_iata


def parse(text):
    recs = []
    status = None
    for level, head, body in split_sections(text):
        h = head.lower()
        if "formerly" in h:
            status = "former"
        elif h.startswith("subsidized eas"):
            status = "current"
        elif h.startswith("alternate"):
            status = "alternate"
        elif h.startswith("community flexibility") or h in ("see also", "references"):
            status = None
        if status is None or "{|" not in body:
            continue
        for first, cells in table_rows(body):
            if first.strip().lower().startswith("community"):
                cells = ["AK"] + cells  # Alaska tables omit the state column
            if len(cells) < 3:
                continue
            state = plain(cells[0])
            community = plain(cells[1])
            target, airport = first_link(cells[2])
            ended = plain(cells[8]) if status == "former" and len(cells) > 8 else ""
            hubs = sorted(set(re.findall(r"\(([A-Z]{3})\)", plain(cells[3])))) if len(cells) > 3 else []
            recs.append(dict(status=status, state=state, community=community,
                             airport=airport, wiki=target or "", ended=ended, hubs=hubs))
    return recs


def norm(name):
    name = name.lower().replace("\u2013", "-").replace("\u2014", "-")
    name = re.sub(r"\(.*?\)", "", name)
    return re.sub(r"[^a-z0-9]+", " ", name).strip()


def load_by_state():
    idx = {}
    with open(RAW / "airports.csv", newline="") as f:
        for r in csv.DictReader(f):
            if r["iso_country"] == "US" and r["type"] != "closed":
                idx.setdefault(r["iso_region"][3:], []).append(r)
    return idx


def fuzzy(r, idx):
    import difflib
    cands = idx.get(r["state"], [])
    names = {norm(c["name"]): c for c in cands}
    for key in (r["airport"], r["wiki"]):
        m = difflib.get_close_matches(norm(key), names, n=1, cutoff=0.85)
        if m:
            return names[m[0]]
    return None


def geocode(recs):
    by_wiki, _ = load_airports()
    norm_wiki = {norm(k): v for k, v in by_wiki.items()}
    idx = load_by_state()
    by_ident = {}
    with open(RAW / "airports.csv", newline="") as f:
        for row in csv.DictReader(f):
            by_ident[row["ident"]] = row
    with open(ROOT / "data" / "airport_overrides.csv", newline="") as f:
        over = {(o["state"], o["airport"]): by_ident[o["ident"]] for o in csv.DictReader(f)}
    out, missing = [], []
    for r in recs:
        a = over.get((r["state"], r["airport"])) or by_wiki.get(r["wiki"]) or norm_wiki.get(norm(r["wiki"])) or fuzzy(r, idx)
        if a:
            r.update(lat=a["latitude_deg"], lon=a["longitude_deg"], ident=a["ident"])
            out.append(r)
        else:
            missing.append(r)
    return out, missing


def hub_index():
    """IATA -> OurAirports row, preferring airports with scheduled service."""
    idx = {}
    with open(RAW / "airports.csv", newline="") as f:
        for r in csv.DictReader(f):
            code = r["iata_code"]
            if r["iso_country"] != "US" or not code or r["type"] == "closed":
                continue
            if code not in idx or r["scheduled_service"] == "yes":
                idx[code] = r
    return idx


def routes(recs):
    """One row per (EAS airport, hub). Returns (rows, unresolved hub codes)."""
    hubs, rows, bad = hub_index(), [], set()
    for r in recs:
        for code in r["hubs"]:
            h = hubs.get(code)
            if h is None:
                bad.add(code)
            elif h["ident"] != r["ident"]:
                rows.append(dict(status=r["status"], community=r["community"], origin=r["ident"],
                                 olat=r["lat"], olon=r["lon"], hub=code, hub_ident=h["ident"],
                                 hlat=h["latitude_deg"], hlon=h["longitude_deg"], ended=r["ended"]))
    return rows, bad


def main():
    text = (RAW / "eas_wikipedia.wikitext").read_text()
    recs = parse(text)
    ok, missing = geocode(recs)
    rrows, bad = routes(ok)
    with open(ROOT / "data" / "eas_routes.csv", "w", newline="") as f:
        w = csv.DictWriter(f, list(rrows[0]))
        w.writeheader()
        w.writerows(rrows)
    print("routes", len(rrows), "unresolved hub codes", sorted(bad), file=sys.stderr)
    cols = ["status", "state", "community", "airport", "ended", "lat", "lon", "ident"]
    with open(ROOT / "data" / "eas_airports.csv", "w", newline="") as f:
        w = csv.DictWriter(f, cols, extrasaction="ignore")
        w.writeheader()
        w.writerows(ok)
    with open(ROOT / "data" / "eas_unmatched.csv", "w", newline="") as f:
        w = csv.DictWriter(f, ["status", "state", "community", "airport", "wiki", "ended"],
                           extrasaction="ignore")
        w.writeheader()
        w.writerows(missing)
    from collections import Counter
    print("parsed", Counter(r["status"] for r in recs))
    print("geocoded", Counter(r["status"] for r in ok))
    print("unmatched", len(missing), file=sys.stderr)


if __name__ == "__main__":
    main()
