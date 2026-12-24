import numpy as np
from pipeline import parse_eas, zip_distances as zd


def test_chord_miles_roundtrip():
    # one degree of latitude is ~69 miles
    a = zd.unit(np.array([40.0]), np.array([-100.0]))
    b = zd.unit(np.array([41.0]), np.array([-100.0]))
    mi = zd.chord_to_miles(np.linalg.norm(a - b))
    assert abs(mi - 69.09) < 0.2


def test_classify():
    cur = np.array([10.0, 80.0, 80.0])
    frm = np.array([5.0, 20.0, 90.0])
    assert list(zd.classify(cur, frm)) == ["served", "former", "neither"]


def test_parse_current_and_former_sections():
    text = """== Report tables ==
=== Subsidized EAS communities ===
==== Areas excluding Alaska ====
{| class="wikitable"
!A
|-
|[[Arizona|AZ]]
|[[Prescott, Arizona|Prescott]]
|[[Ernest A. Love Field]]
|}
== Communities formerly having subsidized EAS ==
=== Areas excluding Alaska ===
{| class="wikitable"
!A
|-
|[[Kansas|KS]]
|[[Independence, Kansas|Independence]]
|[[Independence Municipal Airport (Kansas)]]
|x
|x
|x
|x
|x
|Oct 1, 1989
|}
"""
    recs = parse_eas.parse(text)
    assert [r["status"] for r in recs] == ["current", "former"]
    assert recs[0]["wiki"] == "Ernest A. Love Field"
    assert recs[1]["ended"] == "Oct 1, 1989"
