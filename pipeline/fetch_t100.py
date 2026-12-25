"""Download BTS T-100 Domestic Market (U.S. carriers) for one year via the TranStats form
and write data/raw/t100_<year>.csv (ORIGIN, DEST, PASSENGERS, ...).

Usage: uv run python pipeline/fetch_t100.py [year]
"""
import io
import re
import sys
import zipfile
from pathlib import Path

import requests

URL = "https://www.transtats.bts.gov/DL_SelectFields.aspx?gnoyr_VQ=FIL&QO_fu146_anzr=Nv4%20Pn44vr45"
RAW = Path(__file__).resolve().parent.parent / "data" / "raw"
FIELDS = ["PASSENGERS", "ORIGIN", "DEST", "YEAR", "MONTH", "UNIQUE_CARRIER_NAME"]


def hidden(html, name):
    return re.search(rf'name="{name}" id="{name}" value="([^"]*)"', html).group(1)


def main(year):
    s = requests.Session()
    s.headers["User-Agent"] = "Mozilla/5.0 (X11; Linux x86_64) eas-zips-research"
    html = s.get(URL, timeout=60).text
    years = re.findall(r'<option[^>]*value="(\d{4})"', html)
    print("years offered:", years[:3], "...", years[-3:], file=sys.stderr)
    data = {n: hidden(html, n) for n in ("__VIEWSTATE", "__VIEWSTATEGENERATOR", "__EVENTVALIDATION")}
    data.update(cboGeography="All", cboYear=str(year), cboPeriod="All", btnDownload="Download",
                chkDownloadZip="on")
    data.update({f: "on" for f in FIELDS})
    r = s.post(URL, data=data, timeout=300)
    print(r.status_code, r.headers.get("content-type"), len(r.content), file=sys.stderr)
    if r.content[:2] != b"PK":
        sys.exit("no zip returned: " + r.text[:300])
    z = zipfile.ZipFile(io.BytesIO(r.content))
    name = max(z.infolist(), key=lambda i: i.file_size).filename  # skip the field-description csv
    (RAW / f"t100_{year}.csv").write_bytes(z.read(name))
    print("wrote", RAW / f"t100_{year}.csv")


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 2024)
