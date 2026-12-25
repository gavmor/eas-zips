import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { geoDistance } from "d3-geo";
import { norm, parseEas } from "./eas";
import { largestEntry } from "./fetch-raw";
import { pairKey, pairPassengers } from "./pax";
import { EARTH_MI } from "./lib";
import { classify, nearest } from "./zips";

const wikitext = `== Report tables ==
=== Subsidized EAS communities ===
==== Areas excluding Alaska ====
{| class="wikitable"
!Jurisdiction
!Community
!Airport
!Destinations
|-
|[[Arizona|AZ]]
|[[Prescott, Arizona|Prescott]]
|[[Ernest A. Love Field]]
|[[Denver International Airport|Denver]] (DEN)
----[[Los Angeles International Airport|Los Angeles]] (LAX)
|}
==== Alaska ====
{| class="wikitable"
!Community
!Airport
!Destinations
|-
|[[Adak, Alaska|Adak]]
|[[Adak Airport]]
|[[Ted Stevens Anchorage International Airport|Anchorage]] (ANC)
|}
== Communities formerly having subsidized EAS ==
=== Areas excluding Alaska ===
{| class="wikitable"
!State
!Community
!Airport
!Service to hub(s)
!Ended
|-
|[[Kansas|KS]]
|[[Independence, Kansas|Independence]]
|[[Independence Municipal Airport (Kansas)]]
|[[Tulsa International Airport|Tulsa]] (TUL)
|Oct 1, 1989
|}
`;

describe("parseEas", () => {
  const recs = parseEas(wikitext);
  it("reads current, Alaska (no state column) and former tables", () => {
    expect(recs.map((r) => [r.status, r.state, r.community])).toEqual([
      ["current", "AZ", "Prescott"],
      ["current", "AK", "Adak"],
      ["former", "KS", "Independence"],
    ]);
  });
  it("extracts hub codes, the airport's wiki title and the end date", () => {
    expect(recs[0].hubs).toEqual(["DEN", "LAX"]);
    expect(recs[0].wiki).toBe("Ernest A. Love Field");
    expect(recs[2].ended).toBe("Oct 1, 1989");
    expect(recs[2].hubs).toEqual(["TUL"]);
  });
  it("normalizes airport names for matching", () => {
    expect(norm("Hancock County\u2013Bar Harbor Airport (Maine)")).toBe(
      "hancock county-bar harbor airport".replace("-", " "),
    );
  });
});

describe("zips", () => {
  it("one degree of latitude is about 69 miles", () => {
    expect(geoDistance([-100, 40], [-100, 41]) * EARTH_MI).toBeCloseTo(69.09, 1);
  });
  it("classifies by 50-mile threshold", () => {
    expect([classify(10, 5), classify(80, 20), classify(80, 90)]).toEqual([
      "served",
      "former",
      "neither",
    ]);
  });
  it("finds the nearest site", () => {
    const sites = [
      { ident: "A", lon: -100, lat: 40 },
      { ident: "B", lon: -90, lat: 40 },
    ];
    expect(nearest([-99, 40], sites).ident).toBe("A");
  });
});

describe("pax and fetch helpers", () => {
  it("sums passengers per unordered pair across directions and carriers", () => {
    const totals = pairPassengers([
      { ORIGIN: "PRC", DEST: "DEN", PASSENGERS: "10.00" },
      { ORIGIN: "DEN", DEST: "PRC", PASSENGERS: "5.00" },
      { ORIGIN: "PRC", DEST: "LAX", PASSENGERS: "7.00" },
    ]);
    expect(totals.get(pairKey("PRC", "DEN"))).toBe(15);
    expect(totals.get(pairKey("LAX", "PRC"))).toBe(7);
  });
  it("picks the largest zip entry (data csv beside a field-description csv)", () => {
    const zip = zipSync({ "desc.csv": new Uint8Array(5), "data.csv": new Uint8Array(500) });
    expect(largestEntry(zip).length).toBe(500);
  });
});
