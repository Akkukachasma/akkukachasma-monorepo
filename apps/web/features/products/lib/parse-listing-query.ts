import type { IProductResultFilters } from "@/store/product-results.slice";

export const DEFAULT_PRODUCT_PAGE_SIZE = 50;

const ALLOWED_PAGE_SIZES = new Set([20, 40, 50, 100]);

export const PRODUCT_SORT_OPTIONS = [
  { value: "recommended", label: "Recommended" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
  { value: "newest", label: "Newest First" },
  { value: "discount_desc", label: "Better Discount" },
] as const;

export type ProductSortValue = (typeof PRODUCT_SORT_OPTIONS)[number]["value"];

export const DEFAULT_PRODUCT_SORT: ProductSortValue = "recommended";

export const LISTING_FILTER_PARAM_KEYS = [
  "color_ids",
  "shape_ids",
  "frame_width",
  "lens_width",
  "frame_size",
] as const;

export function parseListingPage(
  value: string | number | undefined | null,
): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
}

export function parseListingLimit(
  value: string | number | undefined | null,
  fallback: number = DEFAULT_PRODUCT_PAGE_SIZE,
): number {
  const n = typeof value === "number" ? value : Number(value);
  if (Number.isFinite(n) && ALLOWED_PAGE_SIZES.has(n)) return n;
  return fallback;
}

export function parseListingSort(
  value: string | null | undefined,
): ProductSortValue {
  if (value === "created_desc") return "newest";
  if (PRODUCT_SORT_OPTIONS.some((option) => option.value === value)) {
    return value as ProductSortValue;
  }
  return DEFAULT_PRODUCT_SORT;
}

export function getProductSortLabel(sort: ProductSortValue): string {
  return (
    PRODUCT_SORT_OPTIONS.find((option) => option.value === sort)?.label ??
    "Recommended"
  );
}

export function sortToApiParam(
  sort: ProductSortValue,
): string | undefined {
  return sort === DEFAULT_PRODUCT_SORT ? undefined : sort;
}

export function searchParamsRecordToURLSearchParams(
  record: Record<string, string | string[] | undefined>,
): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(record)) {
    if (Array.isArray(value)) {
      value.forEach((v) => params.append(key, v));
    } else if (value != null) {
      params.append(key, value);
    }
  }
  return params;
}

function readListParam(params: URLSearchParams, key: string): string[] {
  return params
    .getAll(key)
    .flatMap((value) => value.split(","))
    .map((value) => value.trim())
    .filter(Boolean);
}

function uniqueSortedStrings(values: string[]): string[] {
  return Array.from(new Set(values)).sort();
}

function uniqueSortedNumbers(values: number[]): number[] {
  return Array.from(new Set(values)).sort((a, b) => a - b);
}

export function normalizeListingFilters(
  filters?: IProductResultFilters | null,
): IProductResultFilters {
  const out: IProductResultFilters = {};
  if (filters?.color_ids?.length) {
    out.color_ids = uniqueSortedStrings(filters.color_ids);
  }
  if (filters?.shape_ids?.length) {
    out.shape_ids = uniqueSortedStrings(filters.shape_ids);
  }
  if (filters?.frame_width?.length) {
    out.frame_width = uniqueSortedNumbers(
      filters.frame_width.map(Number).filter((n) => Number.isFinite(n)),
    );
  }
  if (filters?.lens_width?.length) {
    out.lens_width = uniqueSortedNumbers(
      filters.lens_width.map(Number).filter((n) => Number.isFinite(n)),
    );
  }
  if (filters?.frame_size?.length) {
    out.frame_size = uniqueSortedStrings(filters.frame_size);
  }
  return out;
}

export function parseListingFilters(
  searchParams: URLSearchParams,
): IProductResultFilters {
  const colorIds = readListParam(searchParams, "color_ids");
  const shapeIds = readListParam(searchParams, "shape_ids");
  const frameWidths = readListParam(searchParams, "frame_width")
    .map(Number)
    .filter((n) => Number.isFinite(n));
  const lensWidths = readListParam(searchParams, "lens_width")
    .map(Number)
    .filter((n) => Number.isFinite(n));
  const frameSizes = readListParam(searchParams, "frame_size");

  return normalizeListingFilters({
    ...(colorIds.length ? { color_ids: colorIds } : {}),
    ...(shapeIds.length ? { shape_ids: shapeIds } : {}),
    ...(frameWidths.length ? { frame_width: frameWidths } : {}),
    ...(lensWidths.length ? { lens_width: lensWidths } : {}),
    ...(frameSizes.length ? { frame_size: frameSizes } : {}),
  });
}

export function writeListingFiltersToSearchParams(
  params: URLSearchParams,
  filters?: IProductResultFilters | null,
): void {
  LISTING_FILTER_PARAM_KEYS.forEach((key) => params.delete(key));
  const normalized = normalizeListingFilters(filters);
  if (normalized.color_ids?.length) {
    params.set("color_ids", normalized.color_ids.join(","));
  }
  if (normalized.shape_ids?.length) {
    params.set("shape_ids", normalized.shape_ids.join(","));
  }
  if (normalized.frame_width?.length) {
    params.set("frame_width", normalized.frame_width.join(","));
  }
  if (normalized.lens_width?.length) {
    params.set("lens_width", normalized.lens_width.join(","));
  }
  if (normalized.frame_size?.length) {
    params.set("frame_size", normalized.frame_size.join(","));
  }
}

export function countActiveFilterValues(
  filters?: IProductResultFilters | null,
): number {
  if (!filters) return 0;
  return (
    (filters.color_ids?.length ?? 0) +
    (filters.shape_ids?.length ?? 0) +
    (filters.frame_width?.length ?? 0) +
    (filters.lens_width?.length ?? 0) +
    (filters.frame_size?.length ?? 0)
  );
}

export function filtersToComparableKey(
  filters?: IProductResultFilters | null,
): string {
  return JSON.stringify(normalizeListingFilters(filters));
}

export function listingFiltersAreEqual(
  a?: IProductResultFilters | null,
  b?: IProductResultFilters | null,
): boolean {
  return filtersToComparableKey(a) === filtersToComparableKey(b);
}

export function removeFilterValue(
  filters: IProductResultFilters | undefined,
  field: keyof IProductResultFilters,
  value: string | number,
): IProductResultFilters {
  const current = normalizeListingFilters(filters);
  if (field === "frame_width" || field === "lens_width") {
    const next = (current[field] ?? []).filter(
      (item) => Number(item) !== Number(value),
    );
    const out = { ...current };
    if (next.length) out[field] = next;
    else delete out[field];
    return normalizeListingFilters(out);
  }
  if (field === "color_ids" || field === "shape_ids" || field === "frame_size") {
    const next = (current[field] ?? []).filter(
      (item) => String(item) !== String(value),
    );
    const out = { ...current };
    if (next.length) out[field] = next;
    else delete out[field];
    return normalizeListingFilters(out);
  }
  return current;
}
