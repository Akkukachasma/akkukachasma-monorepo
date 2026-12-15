import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { getApiClient } from "@/lib/api";
import { generateQueryString } from "@/lib/utils";
import type {
  IProductResultFilters,
  ISearchParams,
} from "@/store/product-results.slice";
import type {
  ICategoryProductFilters,
  ICategoryProductsResponse,
  ISeparatedProduct,
} from "@/lib/types";
import {
  DEFAULT_PRODUCT_PAGE_SIZE,
  DEFAULT_PRODUCT_SORT,
  filtersToComparableKey,
  sortToApiParam,
  type ProductSortValue,
} from "../lib/parse-listing-query";

export type SeparatedProductsPageData = {
  items: ISeparatedProduct[];
  total: number;
  page: number;
  page_size: number;
  filters?: ICategoryProductFilters;
};

export type UseSeparatedProductsArgs = {
  endpoint: string;
  initialData: ICategoryProductsResponse<ISeparatedProduct>;
  initialSearchParams?: ISearchParams;
  filters?: IProductResultFilters;
  sortBy?: ProductSortValue;
  page: number;
  pageSize: number;
  /** When provided, `initialData` is used as `initialData` for this page only. */
  initialPagination?: { page: number; pageSize: number };
  initialFilters?: IProductResultFilters;
  initialSort?: ProductSortValue;
};

const useSeparatedProducts = ({
  endpoint,
  initialData,
  initialSearchParams,
  filters = {},
  sortBy = DEFAULT_PRODUCT_SORT,
  page,
  pageSize,
  initialPagination = { page: 1, pageSize: DEFAULT_PRODUCT_PAGE_SIZE },
  initialFilters = {},
  initialSort = DEFAULT_PRODUCT_SORT,
}: UseSeparatedProductsArgs) => {
  const api = getApiClient();

  const isSearchEndpoint = endpoint.includes("/search");
  const effectiveSearchParams: ISearchParams | undefined = isSearchEndpoint
    ? initialSearchParams
    : undefined;

  const filtersKey = filtersToComparableKey(filters);
  const initialFiltersKey = filtersToComparableKey(initialFilters);
  const apiSortBy = sortToApiParam(sortBy);

  const canUseInitialData =
    initialData?.data != null &&
    initialData?.total != null &&
    page === initialPagination.page &&
    pageSize === initialPagination.pageSize &&
    filtersKey === initialFiltersKey &&
    sortBy === initialSort;

  const searchParamsKey = isSearchEndpoint
    ? JSON.stringify(effectiveSearchParams ?? {})
    : "";

  const initialQueryData: SeparatedProductsPageData | undefined =
    canUseInitialData
      ? {
          items: initialData.data,
          total: initialData.total,
          page: initialData.page ?? page,
          page_size: initialData.page_size ?? pageSize,
          filters: initialData.filters,
        }
      : undefined;

  const query = useQuery({
    queryKey: [
      "separated-products",
      endpoint,
      apiSortBy ?? "",
      filtersKey,
      searchParamsKey,
      page,
      pageSize,
    ],
    queryFn: async (): Promise<SeparatedProductsPageData> => {
      const params: Record<string, string | number | string[] | undefined> = {
        page,
        page_size: pageSize,
        ...(apiSortBy ? { sort_by: apiSortBy } : {}),
        ...(isSearchEndpoint && effectiveSearchParams?.category_slug
          ? { category_slug: effectiveSearchParams.category_slug }
          : {}),
        ...(isSearchEndpoint && effectiveSearchParams?.shape_slug
          ? { shape_slug: effectiveSearchParams.shape_slug }
          : {}),
        ...(isSearchEndpoint && effectiveSearchParams?.search
          ? { search: effectiveSearchParams.search }
          : {}),
        ...(isSearchEndpoint && effectiveSearchParams?.gender
          ? { gender: [effectiveSearchParams.gender] }
          : {}),
        ...(filters?.color_ids?.length ? { color_ids: filters.color_ids } : {}),
        ...(filters?.shape_ids?.length ? { shape_ids: filters.shape_ids } : {}),
        ...(filters?.frame_width?.length
          ? { frame_width: filters.frame_width.map(String) }
          : {}),
        ...(filters?.lens_width?.length
          ? { lens_width: filters.lens_width.map(String) }
          : {}),
        ...(filters?.frame_size?.length
          ? { frame_size: filters.frame_size }
          : {}),
      };
      const queryString = generateQueryString(params);
      const response = await api.get(`${endpoint}?${queryString}`);
      const body = response?.data as ICategoryProductsResponse<ISeparatedProduct>;
      return {
        items: body?.data ?? [],
        total: body?.total ?? 0,
        page: body?.page ?? page,
        page_size: body?.page_size ?? pageSize,
        filters: body?.filters,
      };
    },
    initialData: initialQueryData,
    placeholderData: keepPreviousData,
  });

  const data = query.data?.items ?? [];
  const resolvedTotal =
    query.data?.total ?? (canUseInitialData ? initialData.total : 0);
  const totalPages = Math.max(1, Math.ceil((resolvedTotal || 0) / pageSize));

  return {
    data,
    total: resolvedTotal,
    totalPages,
    page: query.data?.page ?? page,
    pageSize: query.data?.page_size ?? pageSize,
    filters: query.data?.filters ?? initialData.filters,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
};

export default useSeparatedProducts;
