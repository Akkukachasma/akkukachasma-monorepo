import { getApiClient } from "@/lib/api";
import ENDPOINTS from "@/lib/endpoints";
import type { ICategoryProductsResponse, ISeparatedProduct } from "@/lib/types";
import { DEFAULT_PRODUCT_PAGE_SIZE } from "@/features/products/lib/parse-listing-query";
import type {
  IProductResultFilters,
  ISearchParams,
} from "@/store/product-results.slice";
import { generateQueryString } from "@/lib/utils";

const api = getApiClient();

export type SearchSuggestion =
  | { type: 'category'; title: string; slug: string }
  | { type: 'shape'; title: string; slug: string }
  | { type: 'gender'; value: string; label: string }
  | {
      type: 'product';
      model_name: string;
      slug: string;
      model_number: string | null;
      image_url: string | null;
    };

export const fetchSearchSuggestions = async (
  q: string,
  limit = 10
): Promise<SearchSuggestion[]> => {
  if (!q || q.trim().length < 2) return [];
  const response = await api.get(ENDPOINTS.products.search_suggestions, {
    params: { q: q.trim(), limit },
  });
  return response?.data?.data ?? [];
};

export const fetchSearchProducts = async (
  searchParams: ISearchParams,
  extra?: IProductResultFilters & {
    page?: number;
    page_size?: number;
    sort_by?: string;
  }
): Promise<ICategoryProductsResponse<ISeparatedProduct>> => {
  const params: Record<string, string | number | string[] | undefined> = {
    page: 1,
    page_size: DEFAULT_PRODUCT_PAGE_SIZE,
    ...(searchParams.category_slug
      ? { category_slug: searchParams.category_slug }
      : {}),
    ...(searchParams.shape_slug
      ? { shape_slug: searchParams.shape_slug }
      : {}),
    ...(searchParams.gender ? { gender: [searchParams.gender] } : {}),
    ...(searchParams.search ? { search: searchParams.search } : {}),
    ...(extra?.page != null ? { page: extra.page } : {}),
    ...(extra?.page_size != null ? { page_size: extra.page_size } : {}),
    ...(extra?.sort_by ? { sort_by: extra.sort_by } : {}),
    ...(extra?.color_ids?.length ? { color_ids: extra.color_ids } : {}),
    ...(extra?.shape_ids?.length ? { shape_ids: extra.shape_ids } : {}),
    ...(extra?.frame_width?.length
      ? { frame_width: extra.frame_width.map(String) }
      : {}),
    ...(extra?.lens_width?.length
      ? { lens_width: extra.lens_width.map(String) }
      : {}),
    ...(extra?.frame_size?.length ? { frame_size: extra.frame_size } : {}),
  };
  const queryString = generateQueryString(params);
  const response = await api.get(
    `${ENDPOINTS.products.search}?${queryString}`
  );
  return response?.data;
};
