"use client";

import React, { useState, useEffect, useMemo } from "react";
import SpinnerIcon from "@/components/icons/SpinnerIcon";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetFooter,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { IProductResultFilters } from "@/store/product-results.slice";
import { ICategoryProductFilters } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useFetchAvailableFilters } from "./useFetchAvailableFilters";
import type { ISearchParams } from "@/store/product-results.slice";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { normalizeListingFilters } from "@/features/products/lib/parse-listing-query";

interface FilterSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  endpoint: string;
  initialSearchParams?: ISearchParams;
  initialFilters?: ICategoryProductFilters;
  currentFilters: IProductResultFilters;
  isApplying?: boolean;
  /** Returns true when a navigation/loading transition actually started. */
  onApply: (filters: IProductResultFilters) => boolean;
}

const FilterSheet: React.FC<FilterSheetProps> = ({
  open,
  onOpenChange,
  endpoint,
  initialSearchParams,
  initialFilters,
  currentFilters,
  isApplying = false,
  onApply,
}) => {
  const isMobile = useIsMobile();
  const [submittingAction, setSubmittingAction] = useState<
    "apply" | "clear" | null
  >(null);
  const [pendingToggleKey, setPendingToggleKey] = useState<string | null>(null);
  const [shapeIds, setShapeIds] = useState<Set<string>>(
    new Set(currentFilters.shape_ids ?? [])
  );
  const [colorIds, setColorIds] = useState<Set<string>>(
    new Set(currentFilters.color_ids ?? [])
  );
  const [frameWidths, setFrameWidths] = useState<Set<number>>(
    new Set(currentFilters.frame_width ?? [])
  );
  const [lensWidths, setLensWidths] = useState<Set<number>>(
    new Set(currentFilters.lens_width ?? [])
  );
  const [frameSizes, setFrameSizes] = useState<Set<string>>(
    new Set(currentFilters.frame_size ?? [])
  );

  const pendingFilters: IProductResultFilters = {
    ...(shapeIds.size ? { shape_ids: Array.from(shapeIds) } : {}),
    ...(colorIds.size ? { color_ids: Array.from(colorIds) } : {}),
    ...(frameWidths.size ? { frame_width: Array.from(frameWidths) } : {}),
    ...(lensWidths.size ? { lens_width: Array.from(lensWidths) } : {}),
    ...(frameSizes.size ? { frame_size: Array.from(frameSizes) } : {}),
  };

  const {
    data: availableFilters,
    isLoading,
    isFetching: isFiltersFetching,
  } = useFetchAvailableFilters(
    endpoint,
    pendingFilters,
    initialSearchParams,
    open
  );

  useEffect(() => {
    if (!isFiltersFetching) setPendingToggleKey(null);
  }, [isFiltersFetching]);

  useEffect(() => {
    if (!submittingAction) return;
    if (!isApplying) {
      setSubmittingAction(null);
      onOpenChange(false);
    }
  }, [isApplying, submittingAction, onOpenChange]);

  const filters: ICategoryProductFilters =
    availableFilters ?? initialFilters ?? {};

  const currentFiltersKey = useMemo(
    () => JSON.stringify(normalizeListingFilters(currentFilters)),
    [currentFilters]
  );

  useEffect(() => {
    if (!open) return;
    setShapeIds(new Set(currentFilters.shape_ids ?? []));
    setColorIds(new Set(currentFilters.color_ids ?? []));
    setFrameWidths(new Set(currentFilters.frame_width ?? []));
    setLensWidths(new Set(currentFilters.lens_width ?? []));
    setFrameSizes(new Set(currentFilters.frame_size ?? []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentFiltersKey, open]);

  const buildFilters = (
    s: Set<string>,
    c: Set<string>,
    fw: Set<number>,
    lw: Set<number>,
    fs: Set<string>
  ): IProductResultFilters => {
    const out: IProductResultFilters = {};
    if (s.size) out.shape_ids = Array.from(s);
    if (c.size) out.color_ids = Array.from(c);
    if (fw.size) out.frame_width = Array.from(fw);
    if (lw.size) out.lens_width = Array.from(lw);
    if (fs.size) out.frame_size = Array.from(fs);
    return out;
  };

  const toggleShape = (id: string) => {
    setPendingToggleKey(`shape:${id}`);
    const next = new Set(shapeIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setShapeIds(next);
    onApply(buildFilters(next, colorIds, frameWidths, lensWidths, frameSizes));
  };

  const toggleColor = (id: string) => {
    setPendingToggleKey(`color:${id}`);
    const next = new Set(colorIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setColorIds(next);
    onApply(buildFilters(shapeIds, next, frameWidths, lensWidths, frameSizes));
  };

  const toggleFrameWidth = (val: number) => {
    setPendingToggleKey(`frame_width:${val}`);
    const next = new Set(frameWidths);
    if (next.has(val)) next.delete(val);
    else next.add(val);
    setFrameWidths(next);
    onApply(buildFilters(shapeIds, colorIds, next, lensWidths, frameSizes));
  };

  const toggleLensWidth = (val: number) => {
    setPendingToggleKey(`lens_width:${val}`);
    const next = new Set(lensWidths);
    if (next.has(val)) next.delete(val);
    else next.add(val);
    setLensWidths(next);
    onApply(buildFilters(shapeIds, colorIds, frameWidths, next, frameSizes));
  };

  const toggleFrameSize = (val: string) => {
    setPendingToggleKey(`frame_size:${val}`);
    const next = new Set(frameSizes);
    if (next.has(val)) next.delete(val);
    else next.add(val);
    setFrameSizes(next);
    onApply(buildFilters(shapeIds, colorIds, frameWidths, lensWidths, next));
  };

  const handleClearAll = () => {
    setShapeIds(new Set());
    setColorIds(new Set());
    setFrameWidths(new Set());
    setLensWidths(new Set());
    setFrameSizes(new Set());
    const started = onApply({});
    if (!started) {
      onOpenChange(false);
      return;
    }
    setSubmittingAction("clear");
  };

  const handleApply = () => {
    const started = onApply(
      buildFilters(
        shapeIds,
        colorIds,
        frameWidths,
        lensWidths,
        frameSizes
      )
    );
    if (!started) {
      onOpenChange(false);
      return;
    }
    setSubmittingAction("apply");
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? "bottom" : "left"}
        className={cn(
          "flex flex-col gap-0 p-0",
          isMobile
            ? "h-[100dvh] max-h-[100dvh] w-full max-w-none border-t-0"
            : "w-full max-w-md border-r sm:max-w-md"
        )}
      >
        <SheetHeader className="flex-shrink-0 border-b px-5 py-4 pr-12 text-left">
          <SheetTitle>Filters</SheetTitle>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-auto px-5 py-5">
          {isLoading &&
            !availableFilters &&
            Object.keys(initialFilters ?? {}).length === 0 && (
              <p className="text-sm text-muted-foreground">Loading filters…</p>
            )}

          {/* Shape */}
          {filters?.shapes && filters.shapes.length > 0 && (
            <div className="space-y-3">
              <Label>Shape</Label>
              <div className="flex flex-col gap-2">
                {filters.shapes.map((s) => {
                  const isTogglePending =
                    isFiltersFetching && pendingToggleKey === `shape:${s.id}`;
                  return (
                    <label
                      key={s.id}
                      className={cn(
                        "flex items-center gap-2 cursor-pointer",
                        isTogglePending && "opacity-70"
                      )}
                    >
                      <Checkbox
                        checked={shapeIds.has(s.id)}
                        onCheckedChange={() => toggleShape(s.id)}
                      />
                      <span className="text-sm">{s.title}</span>
                      {isTogglePending ? (
                        <SpinnerIcon className="size-3.5 shrink-0 text-primary" />
                      ) : null}
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Frame size */}
          {filters?.frame_sizes && filters.frame_sizes.length > 0 && (
            <>
              <Separator />
              <div className="space-y-3">
                <Label>Frame size</Label>
                <div className="flex flex-wrap gap-2">
                  {filters.frame_sizes.map((fs) => (
                    <button
                      key={fs}
                      type="button"
                      onClick={() => toggleFrameSize(fs)}
                      aria-busy={
                        isFiltersFetching &&
                        pendingToggleKey === `frame_size:${fs}`
                      }
                      className={cn(
                        "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-sm transition-colors",
                        frameSizes.has(fs)
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-input hover:bg-accent",
                        isFiltersFetching &&
                          pendingToggleKey === `frame_size:${fs}` &&
                          "opacity-70"
                      )}
                    >
                      {fs.replace(/_/g, " ")}
                      {isFiltersFetching &&
                      pendingToggleKey === `frame_size:${fs}` ? (
                        <SpinnerIcon className="size-3.5 shrink-0" />
                      ) : null}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Color (with swatch) */}
          {filters?.colors && filters.colors.length > 0 && (
            <>
              <Separator />
              <div className="space-y-3">
                <Label>Color</Label>
                <div className="flex flex-wrap gap-2">
                  {filters.colors.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleColor(c.id)}
                      aria-busy={
                        isFiltersFetching && pendingToggleKey === `color:${c.id}`
                      }
                      className={cn(
                        "flex items-center gap-2 px-3 py-1.5 rounded-full border text-sm transition-colors",
                        colorIds.has(c.id)
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-input hover:bg-accent",
                        isFiltersFetching &&
                          pendingToggleKey === `color:${c.id}` &&
                          "opacity-70"
                      )}
                    >
                      <span
                        className="size-4 rounded-full border shrink-0"
                        style={{ backgroundColor: c.color || "#ccc" }}
                      />
                      {c.name
                        ? c.name.charAt(0).toUpperCase() + c.name.slice(1)
                        : c.color}
                      {isFiltersFetching &&
                      pendingToggleKey === `color:${c.id}` ? (
                        <SpinnerIcon className="size-3.5 shrink-0" />
                      ) : null}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Frame width */}
          {filters?.frame_widths && filters.frame_widths.length > 0 && (
            <>
              <Separator />
              <div className="space-y-3">
                <Label>Frame width (mm)</Label>
                <div className="flex flex-wrap gap-2">
                  {filters.frame_widths.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => toggleFrameWidth(w)}
                      aria-busy={
                        isFiltersFetching &&
                        pendingToggleKey === `frame_width:${w}`
                      }
                      className={cn(
                        "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-sm transition-colors",
                        frameWidths.has(w)
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-input hover:bg-accent",
                        isFiltersFetching &&
                          pendingToggleKey === `frame_width:${w}` &&
                          "opacity-70"
                      )}
                    >
                      {w}
                      {isFiltersFetching &&
                      pendingToggleKey === `frame_width:${w}` ? (
                        <SpinnerIcon className="size-3.5 shrink-0" />
                      ) : null}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Lens width */}
          {filters?.lens_widths && filters.lens_widths.length > 0 && (
            <>
              <Separator />
              <div className="space-y-3">
                <Label>Lens width (mm)</Label>
                <div className="flex flex-wrap gap-2">
                  {filters.lens_widths.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => toggleLensWidth(w)}
                      aria-busy={
                        isFiltersFetching &&
                        pendingToggleKey === `lens_width:${w}`
                      }
                      className={cn(
                        "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-sm transition-colors",
                        lensWidths.has(w)
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-input hover:bg-accent",
                        isFiltersFetching &&
                          pendingToggleKey === `lens_width:${w}` &&
                          "opacity-70"
                      )}
                    >
                      {w}
                      {isFiltersFetching &&
                      pendingToggleKey === `lens_width:${w}` ? (
                        <SpinnerIcon className="size-3.5 shrink-0" />
                      ) : null}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
        <SheetFooter className="flex-row gap-2 border-t bg-background px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:justify-between">
          <Button
            type="button"
            variant="outline"
            className="flex-1 sm:flex-none"
            onClick={handleClearAll}
            disabled={submittingAction !== null}
            aria-busy={submittingAction === "clear"}
          >
            {submittingAction === "clear" ? (
              <SpinnerIcon className="mr-2 size-4" />
            ) : null}
            Clear all
          </Button>
          <Button
            type="button"
            className="flex-1 sm:flex-none"
            onClick={handleApply}
            disabled={submittingAction !== null}
            aria-busy={submittingAction === "apply"}
          >
            {submittingAction === "apply" ? (
              <SpinnerIcon className="mr-2 size-4" />
            ) : null}
            Apply
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
};

export default FilterSheet;
