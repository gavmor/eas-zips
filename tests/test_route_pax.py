import pandas as pd
from pipeline.route_pax import pair_passengers


def test_pair_passengers_sums_both_directions_and_carriers():
    t = pd.DataFrame({
        "ORIGIN": ["PRC", "DEN", "PRC", "XXX"],
        "DEST": ["DEN", "PRC", "LAX", "YYY"],
        "PASSENGERS": [10.0, 5.0, 7.0, 99.0],
    })
    pairs = pd.Series(["DEN-PRC", "LAX-PRC", "ABC-DEF"])
    assert list(pair_passengers(t, pairs)) == [15.0, 7.0, 0.0]
