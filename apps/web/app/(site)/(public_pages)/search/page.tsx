import ProductResult from "@/features/products/components/product-result";
import ENDPOINTS from "@/lib/endpoints";
import { fetchSearchProducts } from "@/features/hero-search/services/hero-search.service";
import type { ICategoryProductsResponse, ISeparatedProduct } from "@/lib/types";
import {
  DEFAULT_PRODUCT_PAGE_SIZE,
  parseListingFilters,
  parseListingLimit,
  parseListingPage,
  parseListingSort,
  searchParamsRecordToURLSearchParams,
  sortToApiParam,
} from "@/features/products/lib/parse-listing-query";

const EMPTY_SEARCH_DATA: ICategoryProductsResponse<ISeparatedProduct> = {
  data: [],
  total: 0,
  page: 1,
  page_size: DEFAULT_PRODUCT_PAGE_SIZE,
  success: true,
};

interface SearchPageProps {
  searchParams: Promise<
    Record<string, string | string[] | undefined> & {
      gender?: string;
      category_slug?: string;
      shape_slug?: string;
      search?: string;
      page?: string;
      limit?: string;
      sort?: string;
    }
  >;
}

const SearchResultPage = async ({ searchParams }: SearchPageProps) => {
  const params = await searchParams;
  const urlParams = searchParamsRecordToURLSearchParams(params);
  const searchParamsForApi = {
    gender: params.gender,
    category_slug: params.category_slug,
    shape_slug: params.shape_slug,
    search: params.search,
  };

  const page = parseListingPage(urlParams.get("page"));
  const pageSize = parseListingLimit(urlParams.get("limit"));
  const filters = parseListingFilters(urlParams);
  const sort = parseListingSort(urlParams.get("sort"));
  const sortBy = sortToApiParam(sort);

  let data = EMPTY_SEARCH_DATA;
  try {
    data = await fetchSearchProducts(searchParamsForApi, {
      page,
      page_size: pageSize,
      ...filters,
      ...(sortBy ? { sort_by: sortBy } : {}),
    });
  } catch {
    data = EMPTY_SEARCH_DATA;
  }

  return (
    <ProductResult
      endpoint={ENDPOINTS.products.search}
      initialData={data}
      initialSearchParams={searchParamsForApi}
      initialPagination={{ page, pageSize }}
      initialFilters={filters}
      initialSort={sort}
    />
  );
};

export default SearchResultPage;
