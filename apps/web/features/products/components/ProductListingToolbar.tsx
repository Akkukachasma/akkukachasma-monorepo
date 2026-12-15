"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpDown, ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type {
  ICategoryProductFilters,
} from "@/lib/types";
import type { IProductResultFilters } from "@/store/product-results.slice";
import { cn } from "@/lib/utils";
import SpinnerIcon from "@/components/icons/SpinnerIcon";
import {
  PRODUCT_SORT_OPTIONS,
  countActiveFilterValues,
  getProductSortLabel,
  type ProductSortValue,
} from "../lib/parse-listing-query";

export type ListingFilterChip = {
  key: string;
  label: string;
  field: keyof IProductResultFilters;
  value: string | number;
};

function formatFrameSize(value: string): string {
  return value
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function buildListingFilterChips(
  filters: IProductResultFilters,
  meta?: ICategoryProductFilters | null,
): ListingFilterChip[] {
  const chips: ListingFilterChip[] = [];

  for (const id of filters.shape_ids ?? []) {
    const shape = meta?.shapes?.find((item) => item.id === id);
    chips.push({
      key: `shape_ids:${id}`,
      label: shape?.title ?? "Shape",
      field: "shape_ids",
      value: id,
    });
  }

  for (const id of filters.color_ids ?? []) {
    const color = meta?.colors?.find((item) => item.id === id);
    const name = color?.name
      ? color.name.charAt(0).toUpperCase() + color.name.slice(1)
      : "Color";
    chips.push({
      key: `color_ids:${id}`,
      label: name,
      field: "color_ids",
      value: id,
    });
  }

  for (const size of filters.frame_size ?? []) {
    chips.push({
      key: `frame_size:${size}`,
      label: `Size ${formatFrameSize(size)}`,
      field: "frame_size",
      value: size,
    });
  }

  for (const width of filters.frame_width ?? []) {
    chips.push({
      key: `frame_width:${width}`,
      label: `Frame ${width} mm`,
      field: "frame_width",
      value: width,
    });
  }

  for (const width of filters.lens_width ?? []) {
    chips.push({
      key: `lens_width:${width}`,
      label: `Lens ${width} mm`,
      field: "lens_width",
      value: width,
    });
  }

  return chips;
}

interface ProductListingToolbarProps {
  total: number;
  filters: IProductResultFilters;
  sort: ProductSortValue;
  availableFilters?: ICategoryProductFilters | null;
  onOpenFilters: () => void;
  onChangeSort: (sort: ProductSortValue) => void;
  onClearFilters: () => void;
  onRemoveFilter: (
    field: keyof IProductResultFilters,
    value: string | number,
  ) => void;
  pendingChip?: ListingFilterChip | null;
  isClearing?: boolean;
  isApplying?: boolean;
}

const ProductListingToolbar: React.FC<ProductListingToolbarProps> = ({
  total,
  filters,
  sort,
  availableFilters,
  onOpenFilters,
  onChangeSort,
  onClearFilters,
  onRemoveFilter,
  pendingChip = null,
  isClearing = false,
  isApplying = false,
}) => {
  const [sortSheetOpen, setSortSheetOpen] = useState(false);
  const [isStuck, setIsStuck] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);

  const activeCount = countActiveFilterValues(filters);
  const chips = useMemo(
    () => buildListingFilterChips(filters, availableFilters),
    [filters, availableFilters],
  );
  const sortLabel = getProductSortLabel(sort);

  useEffect(() => {
    let rafId = 0;
    const resolveStickyTop = (toolbar: HTMLElement) => {
      const rootStyle = getComputedStyle(document.documentElement);
      const raw = rootStyle
        .getPropertyValue("--site-header-height")
        .trim();
      if (raw.endsWith("rem")) {
        const rootFontSize = parseFloat(rootStyle.fontSize) || 16;
        return parseFloat(raw) * rootFontSize;
      }
      if (raw.endsWith("px")) return parseFloat(raw);
      return parseFloat(getComputedStyle(toolbar).top) || 0;
    };
    const update = () => {
      const sentinel = sentinelRef.current;
      const toolbar = toolbarRef.current;
      if (!sentinel || !toolbar) return;
      const stickyTop = resolveStickyTop(toolbar);
      setIsStuck(sentinel.getBoundingClientRect().top < stickyTop - 1);
    };
    const onScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <>
      <div ref={sentinelRef} aria-hidden className="h-px w-full" />
      <div
        ref={toolbarRef}
        className={cn(
          "sticky top-[var(--site-header-height)] z-40 w-full bg-background transition-shadow duration-200",
          isStuck
            ? "border-b border-border/60 shadow-[0_2px_10px_rgba(0,0,0,0.08)]"
            : "border-b border-border/60",
        )}
      >
        {/* Mobile */}
        <div className="grid grid-cols-2 md:hidden">
          <button
            type="button"
            onClick={() => setSortSheetOpen(true)}
            className="flex h-11 items-center justify-center gap-2 text-xs font-medium uppercase tracking-wide text-foreground"
            aria-label={`Sort by ${sortLabel}`}
          >
            <ArrowUpDown className="size-4" />
            <span>Sort</span>
            {sort !== "recommended" ? (
              <span
                className="size-1.5 rounded-full bg-primary"
                aria-hidden
              />
            ) : null}
          </button>
          <button
            type="button"
            onClick={onOpenFilters}
            className="flex h-11 items-center justify-center gap-2 border-l border-border text-xs font-medium uppercase tracking-wide text-foreground"
            aria-label={
              activeCount > 0
                ? `Open filters, ${activeCount} active`
                : "Open filters"
            }
          >
            {isApplying || isClearing ? (
              <SpinnerIcon className="size-4" />
            ) : (
              <SlidersHorizontal className="size-4" />
            )}
            <span>
              Filter{activeCount > 0 ? ` (${activeCount})` : ""}
            </span>
          </button>
        </div>

        {/* Desktop */}
        <div className="hidden md:block">
          <div className="app-container flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <span className="whitespace-nowrap text-sm text-muted-foreground">
                Showing {total} {total === 1 ? "product" : "products"}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 gap-2"
                onClick={onOpenFilters}
                aria-busy={isApplying || isClearing}
              >
                {isApplying || isClearing ? (
                  <SpinnerIcon className="size-4" />
                ) : (
                  <SlidersHorizontal className="size-4" />
                )}
                Filters
                {activeCount > 0 ? (
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-5 text-primary-foreground">
                    {activeCount}
                  </span>
                ) : null}
              </Button>
              {chips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => onRemoveFilter(chip.field, chip.value)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-muted/50 px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                  aria-label={`Remove ${chip.label} filter`}
                >
                  <span className="max-w-[16rem] truncate">{chip.label}</span>
                  <X className="size-3.5 shrink-0" />
                </button>
              ))}
              {pendingChip && !chips.some((c) => c.key === pendingChip.key) ? (
                <button
                  type="button"
                  disabled
                  aria-busy="true"
                  aria-label={`Removing ${pendingChip.label} filter`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-muted/30 px-3 text-xs font-medium text-muted-foreground opacity-70"
                >
                  <span className="max-w-[16rem] truncate line-through">
                    {pendingChip.label}
                  </span>
                  <SpinnerIcon className="size-3.5 shrink-0" />
                </button>
              ) : null}
              {activeCount > 0 || isClearing ? (
                <button
                  type="button"
                  onClick={onClearFilters}
                  disabled={isClearing}
                  aria-busy={isClearing}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-primary underline-offset-4 hover:underline disabled:opacity-70"
                >
                  {isClearing ? (
                    <SpinnerIcon className="size-3.5 shrink-0" />
                  ) : null}
                  Clear all
                </button>
              ) : null}
            </div>

            <div className="flex-shrink-0">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-sm text-foreground hover:bg-muted/60"
                  >
                    <span className="text-muted-foreground">Sort by:</span>
                    <span className="font-medium">{sortLabel}</span>
                    <ChevronDown className="size-4 text-muted-foreground" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel>Sort by</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={sort}
                    onValueChange={(value) =>
                      onChangeSort(value as ProductSortValue)
                    }
                  >
                    {PRODUCT_SORT_OPTIONS.map((option) => (
                      <DropdownMenuRadioItem
                        key={option.value}
                        value={option.value}
                      >
                        {option.label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      </div>

      <Sheet open={sortSheetOpen} onOpenChange={setSortSheetOpen}>
        <SheetContent
          side="bottom"
          className="rounded-t-2xl p-0 sm:rounded-t-2xl"
        >
          <SheetHeader className="border-b px-5 py-4 text-left">
            <SheetTitle>Sort by</SheetTitle>
          </SheetHeader>
          <RadioGroup
            value={sort}
            onValueChange={(value) => {
              onChangeSort(value as ProductSortValue);
              setSortSheetOpen(false);
            }}
            className="gap-0 p-2"
          >
            {PRODUCT_SORT_OPTIONS.map((option) => (
              <label
                key={option.value}
                htmlFor={`listing-sort-${option.value}`}
                className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-3 text-sm transition-colors hover:bg-muted"
              >
                <RadioGroupItem
                  id={`listing-sort-${option.value}`}
                  value={option.value}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </RadioGroup>
          <div className="px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => setSortSheetOpen(false)}
            >
              Close
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
};

export default ProductListingToolbar;
