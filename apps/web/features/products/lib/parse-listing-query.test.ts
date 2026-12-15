import { describe, expect, it } from "vitest";
import {
  countActiveFilterValues,
  listingFiltersAreEqual,
  parseListingFilters,
  parseListingSort,
  removeFilterValue,
  sortToApiParam,
  writeListingFiltersToSearchParams,
} from "./parse-listing-query";

describe("listing query helpers", () => {
  it("parses and serializes filters through the URL", () => {
    const params = new URLSearchParams(
      "color_ids=b,a&shape_ids=s1&frame_width=145,140&frame_size=WIDE,MEDIUM&sort=price_asc&page=2",
    );
    const filters = parseListingFilters(params);
    expect(filters).toEqual({
      color_ids: ["a", "b"],
      shape_ids: ["s1"],
      frame_width: [140, 145],
      frame_size: ["MEDIUM", "WIDE"],
    });
    expect(countActiveFilterValues(filters)).toBe(7);

    const next = new URLSearchParams("page=2&sort=price_asc");
    writeListingFiltersToSearchParams(next, filters);
    expect(next.get("page")).toBe("2");
    expect(next.get("sort")).toBe("price_asc");
    expect(next.get("color_ids")).toBe("a,b");
    expect(parseListingFilters(next)).toEqual(filters);
  });

  it("removes one filter value and normalizes the result", () => {
    const next = removeFilterValue(
      { color_ids: ["b", "a"], frame_width: [145, 140] },
      "color_ids",
      "a",
    );
    expect(next).toEqual({ color_ids: ["b"], frame_width: [140, 145] });
    expect(
      listingFiltersAreEqual(
        next,
        { color_ids: ["b"], frame_width: [140, 145] },
      ),
    ).toBe(true);
  });

  it("normalizes sort values and maps recommended to the API default", () => {
    expect(parseListingSort("price_desc")).toBe("price_desc");
    expect(parseListingSort("created_desc")).toBe("newest");
    expect(parseListingSort("unknown")).toBe("recommended");
    expect(sortToApiParam("recommended")).toBeUndefined();
    expect(sortToApiParam("discount_desc")).toBe("discount_desc");
  });
});
