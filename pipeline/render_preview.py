"""Render pages/spec.json to docs/preview.png with vl-convert (no browser)."""
import json
from pathlib import Path

import pandas as pd
import vl_convert as vlc

ROOT = Path(__file__).resolve().parent.parent


def inline(spec):
    for layer in spec["layer"]:
        url = layer["data"]["url"]
        df = pd.read_csv(ROOT / "pages" / url)
        layer["data"] = {"values": json.loads(df.to_json(orient="records"))}
    return spec


def main():
    spec = inline(json.loads((ROOT / "pages/spec.json").read_text()))
    out = ROOT / "docs" / "preview.png"
    out.parent.mkdir(exist_ok=True)
    out.write_bytes(vlc.vegalite_to_png(spec, scale=1.5, vl_version="v6.1"))
    print(out)


if __name__ == "__main__":
    main()
