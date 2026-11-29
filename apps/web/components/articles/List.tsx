"use client";
import React from "react";
import ListItem, { ArticleStatus } from "./ListItem";
import useItems from "@/lib/queries/admin/articles/useItems";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/empty-state";
import { cn } from "@/lib/utils";
import { Search } from "lucide-react";

const STATUS_FILTERS: { id: "ALL" | ArticleStatus; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "PUBLISHED", label: "Live" },
  { id: "DRAFT", label: "Draft" },
  { id: "ARCHIVED", label: "Archived" },
];

const List = () => {
  const { data, isLoading } = useItems({ completeFetch: true });
  const [query, setQuery] = React.useState("");
  const [status, setStatus] = React.useState<"ALL" | ArticleStatus>("ALL");

  const articles = data ?? [];
  const needle = query.trim().toLowerCase();
  const filtered = articles.filter((article) => {
    const matchesStatus = status === "ALL" || article.status === status;
    if (!matchesStatus) return false;
    if (!needle) return true;
    return [article.title, article.description, article.slug]
      .filter(Boolean)
      .some((value) => value.toLowerCase().includes(needle));
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="inline-flex h-9 w-full rounded-lg bg-muted p-1 sm:w-auto"
          role="tablist"
          aria-label="Filter by status"
        >
          {STATUS_FILTERS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={status === id}
              className={cn(
                "inline-flex flex-1 items-center justify-center rounded-md px-3 py-1.5 text-sm font-medium transition-colors sm:flex-initial sm:px-4",
                status === id
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
              onClick={() => setStatus(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search articles"
            aria-label="Search articles"
            className="h-9 pl-9"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, index) => (
            <ListItem key={index} />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title={articles.length === 0 ? "No articles yet" : "No matching articles"}
          description={
            articles.length === 0
              ? "Create an article to see it here."
              : "Try another status or a different search."
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {filtered.map((article) => (
            <ListItem key={article.id} data={article} />
          ))}
        </div>
      )}
    </div>
  );
};

export default List;
