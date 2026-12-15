"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ICategoryProductsResponse, ISeparatedProduct } from "@/lib/types";
import ProductCard1 from "../cards/ProductCard1";
import ProductCardSkeleton from "../cards/ProductCardSkeleton";
import useSeparatedProducts from "../../queries/useSeparatedProducts";
import { FilterSheet } from "@/features/product-filters";
import type { IProductResultFilters } from "@/store/product-results.slice";
import type { ISearchParams } from "@/store/product-results.slice";
import { ProductListingPagination } from "../ProductListingPagination";
import ProductListingToolbar from "../ProductListingToolbar";
import {
  DEFAULT_PRODUCT_PAGE_SIZE,
  DEFAULT_PRODUCT_SORT,
  listingFiltersAreEqual,
  normalizeListingFilters,
  parseListingFilters,
  parseListingLimit,
  parseListingPage,
  parseListingSort,
  removeFilterValue,
  writeListingFiltersToSearchParams,
  type ProductSortValue,
} from "../../lib/parse-listing-query";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { PackageSearch } from "lucide-react";

interface ProductResultProps {
  initialData: ICategoryProductsResponse<ISeparatedProduct>;
  endpoint: string;
  initialSearchParams?: ISearchParams;
  /** Server-rendered listing page (for cache + SSR alignment). */
  initialPagination?: { page: number; pageSize: number };
  initialFilters?: IProductResultFilters;
  initialSort?: ProductSortValue;
}

const ProductResult: React.FC<ProductResultProps> = ({
  initialData,
  endpoint,
  initialSearchParams,
  initialPagination = {
    page: initialData.page ?? 1,
    pageSize: initialData.page_size ?? DEFAULT_PRODUCT_PAGE_SIZE,
  },
  initialFilters = {},
  initialSort = DEFAULT_PRODUCT_SORT,
}) => {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  const searchParamsString = searchParams.toString();
  const urlSearchParams = useMemo(
    () => new URLSearchParams(searchParamsString),
    [searchParamsString],
  );
  const filters = useMemo(
    () => parseListingFilters(urlSearchParams),
    [urlSearchParams],
  );
  const sort = useMemo(
    () => parseListingSort(urlSearchParams.get("sort")),
    [urlSearchParams],
  );
  const page = parseListingPage(urlSearchParams.get("page"));
  const pageSize = parseListingLimit(
    urlSearchParams.get("limit"),
    initialPagination.pageSize,
  );

  const updateListingParams = useCallback(
    (
      next: {
        page?: number;
        limit?: number;
        filters?: IProductResultFilters;
        sort?: ProductSortValue;
      },
      mode: "push" | "replace" = "push",
    ) => {
      const params = new URLSearchParams(searchParamsString);
      let resetPage = false;

      if (next.filters !== undefined) {
        writeListingFiltersToSearchParams(params, next.filters);
        resetPage = true;
      }
      if (next.sort !== undefined) {
        if (next.sort === DEFAULT_PRODUCT_SORT) params.delete("sort");
        else params.set("sort", next.sort);
        resetPage = true;
      }
      if (next.page !== undefined) {
        if (next.page <= 1) params.delete("page");
        else params.set("page", String(next.page));
      } else if (resetPage) {
        params.delete("page");
      }
      if (next.limit !== undefined) {
        if (next.limit === initialPagination.pageSize) params.delete("limit");
        else params.set("limit", String(next.limit));
      }
      const qs = params.toString();
      const url = qs ? `${pathname}?${qs}` : pathname;
      if (mode === "replace") {
        router.replace(url, { scroll: false });
      } else {
        router.push(url, { scroll: false });
      }
    },
    [
      searchParamsString,
      pathname,
      router,
      initialPagination.pageSize,
    ],
  );

  const handleFiltersChange = useCallback(
    (next: IProductResultFilters) => {
      const normalized = normalizeListingFilters(next);
      if (listingFiltersAreEqual(filters, normalized)) return;
      updateListingParams({ filters: normalized });
    },
    [filters, updateListingParams],
  );

  const handleSortChange = useCallback(
    (nextSort: ProductSortValue) => {
      if (nextSort === sort) return;
      updateListingParams({ sort: nextSort });
    },
    [sort, updateListingParams],
  );

  const handleClearFilters = useCallback(() => {
    updateListingParams({ filters: {} });
  }, [updateListingParams]);

  const handleRemoveFilter = useCallback(
    (field: keyof IProductResultFilters, value: string | number) => {
      updateListingParams({
        filters: removeFilterValue(filters, field, value),
      });
    },
    [filters, updateListingParams],
  );

  const {
    data,
    total,
    totalPages,
    isLoading,
    isFetching,
    filters: availableFilters,
  } = useSeparatedProducts({
    endpoint,
    initialData,
    initialSearchParams,
    filters,
    sortBy: sort,
    page,
    pageSize,
    initialPagination,
    initialFilters,
    initialSort,
  });

  useEffect(() => {
    if (!isFetching && total > 0 && page > totalPages) {
      updateListingParams({ page: totalPages }, "replace");
    }
  }, [isFetching, total, page, totalPages, updateListingParams]);

  const prevPage = useRef(page);
  useEffect(() => {
    if (prevPage.current !== page) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    prevPage.current = page;
  }, [page]);

  const gridContent =
    isLoading && (!data || data.length === 0) ? (
      <div className="col-span-12 grid grid-cols-12 grid-rows-10 gap-4 py-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <ProductCardSkeleton
            key={`initial-skeleton-${i}`}
            className="col-span-12 sm:col-span-6 md:col-span-4 xl:col-span-3"
          />
        ))}
      </div>
    ) : data?.length === 0 ? (
      <div className="col-span-12 py-4">
        <EmptyState
          icon={PackageSearch}
          title="No products found"
          description="Try adjusting your filters or browse all categories."
          className="min-h-[60vh]"
        >
          <Button
            type="button"
            variant="outline"
            className="rounded-3xl"
            onClick={() => setFilterSheetOpen(true)}
          >
            Adjust filters
          </Button>
        </EmptyState>
      </div>
    ) : (
      <div className="relative col-span-12 py-4">
        {isFetching && !isLoading ? (
          <div
            className="pointer-events-none absolute inset-0 z-10 bg-background/40"
            aria-hidden
          />
        ) : null}
        <div className="grid grid-cols-12 gap-4">
          {data?.map((product, index) => (
            <ProductCard1
              className="col-span-12 sm:col-span-6 md:col-span-4 xl:col-span-3"
              index={index}
              key={
                product.id ||
                `${product.product_id}-${product.model_number}-${index}`
              }
              data={product}
            />
          ))}
        </div>
        <div className="col-span-12 mt-6">
          <ProductListingPagination
            page={page}
            totalPages={totalPages}
            total={total}
            pageSize={pageSize}
            isLoading={isFetching}
            onPageChange={(p) => updateListingParams({ page: p })}
            onPageSizeChange={(size) =>
              updateListingParams({ page: 1, limit: size }, "replace")
            }
          />
        </div>
      </div>
    );

  return (
    <>
      <ProductListingToolbar
        total={total}
        filters={filters}
        sort={sort}
        availableFilters={availableFilters ?? initialData.filters}
        onOpenFilters={() => setFilterSheetOpen(true)}
        onChangeSort={handleSortChange}
        onClearFilters={handleClearFilters}
        onRemoveFilter={handleRemoveFilter}
      />
      <div className="app-container grid grid-cols-12 min-h-[80vh] gap-4 pb-20 md:pb-4">
        {gridContent}
      </div>
      <FilterSheet
        open={filterSheetOpen}
        onOpenChange={setFilterSheetOpen}
        endpoint={endpoint}
        initialSearchParams={initialSearchParams}
        initialFilters={initialData.filters}
        currentFilters={filters}
        onApply={handleFiltersChange}
      />
    </>
  );
};
export default ProductResult;
