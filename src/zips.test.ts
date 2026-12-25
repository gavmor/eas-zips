import { describe, expect, it } from "vitest";
import type { ZctaRow } from "./schema";
import { extractZips, summarize } from "./zips";

const row = (zcta: string, cls: ZctaRow["class"], mi: number): ZctaRow => ({
  zcta,
  lat: 0,
  lon: 0,
  near_current_mi: mi,
  near_former_mi: 0,
  near_current: "",
  near_former: "",
  class: cls,
});

describe("extractZips", () => {
  it("handles newlines, commas, quotes and ZIP+4", () => {
    expect(extractZips('94041\n"02139", 10001-1234;60601')).toEqual([
      "94041",
      "02139",
      "10001",
      "60601",
    ]);
  });
  it("ignores longer numbers and 4-digit tokens unless padShort", () => {
    expect(extractZips("123456 2139 5551234")).toEqual([]);
    expect(extractZips("2139", true)).toEqual(["02139"]);
  });
});

describe("summarize", () => {
  const table = new Map([
    ["94041", row("94041", "neither", 90)],
    ["83001", row("83001", "served", 10)],
    ["83002", row("83002", "served", 30)],
  ]);
  it("counts individuals per class, medians, and unmatched", () => {
    const s = summarize(["94041", "83001", "83001", "83002", "99999"], table);
    expect(s.total).toBe(5);
    expect(s.matched).toBe(4);
    expect(s.unmatched).toEqual(["99999"]);
    expect(s.byClass.served).toEqual({ individuals: 3, zips: 2, medianMilesToCurrent: 10 });
    expect(s.byClass.neither.individuals).toBe(1);
    expect(s.counts.get("83001")).toBe(2);
  });
});
