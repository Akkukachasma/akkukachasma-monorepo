"use client";
import React from "react";
import DeleteIcon from "../icons/DeleteIcon";
import EditIcon from "../icons/EditIcon";
import { Button } from "../ui/button";
import { Card, CardContent } from "../ui/card";
import { useAppDispatch } from "@/store";
import { IFile, IRecordMeta, ISeparatedProduct } from "@/lib/types";
import { Skeleton } from "../ui/skeleton";
import { setItemToDelete } from "@/store/articles/data.slice";
import Link from "next/link";
import { Badge } from "../ui/badge";
import { ArchiveIcon, PaperPlaneIcon } from "@radix-ui/react-icons";
import useUpdate from "@/lib/mutations/admin/articles/useUpdate";
export type ArticleStatus = "DRAFT" | "ARCHIVED" | "PUBLISHED";
export interface IArticle extends IRecordMeta {
  title: string;
  seo_title: string;
  description: string;
  content?: string;
  thumbnail_alt?: string;
  category_ids?: string[];
  shape_ids?: string[];
  slug: string;
  keywords: string[];
  tags: string[];
  reading_time?: number | null;
  views: number;
  status: ArticleStatus;
  thumbnail?: IFile;
  related_products?: ISeparatedProduct[];
}

interface ListItemProps {
  data?: IArticle;
}

const ListItem: React.FC<ListItemProps> = ({ data }) => {
  const { id } = data || {};
  const dispatch = useAppDispatch();
  const { mutate: update, isPending: updating } = useUpdate(data?.id || "");

  if (!data) {
    return <ListItemSkeleton />;
  }

  return (
    <Card className="overflow-hidden">
      <CardContent className="!p-0 h-full flex flex-col">
        <div className="relative aspect-video w-full shrink-0 bg-muted">
          {data.thumbnail?.url ? (
            <img
              src={data.thumbnail.url}
              alt={data.thumbnail_alt || data.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="grid h-full place-items-center text-2xl font-semibold text-muted-foreground">
              {data.title?.charAt(0)?.toUpperCase()}
            </div>
          )}
        </div>
        <div className="flex flex-grow flex-col px-4 pb-4 pt-2">
          <div className="flex-grow">
            <Badge
              variant={
                data?.status === "PUBLISHED"
                  ? "success"
                  : data?.status === "DRAFT"
                    ? "secondary"
                    : "destructive"
              }
              title={
                data?.status === "PUBLISHED"
                  ? "This post is currently live and visible on internet."
                  : data?.status === "DRAFT"
                    ? "This post is not published. May be it needs some improvements."
                    : "This post has been archived and it is not visible on page. If not restored it will be removed permanently withing 30 days of archiving."
              }
            >
              {data?.status === "PUBLISHED"
                ? "Live"
                : data?.status === "DRAFT"
                  ? "Unpublished"
                  : "Archived"}
            </Badge>
            <h3 className="mt-2 line-clamp-2 text-lg font-semibold text-gray-800">
              {data?.title}
            </h3>
            <p className="line-clamp-2 text-sm text-gray-500">
              {data?.description}
            </p>
          </div>
          <div className="flex items-baseline flex-shrink-0">
            <div className="flex items-end justify-end gap-2 flex-grow h-full">
              <Button
                variant="ghost"
                size="icon"
                disabled={updating}
                aria-label={
                  data?.status === "PUBLISHED"
                    ? "Revert to draft"
                    : "Publish this post"
                }
                title={
                  data?.status === "PUBLISHED"
                    ? "Revert to draft"
                    : "Publish this post"
                }
                className="bg-success/10 text-success duration-300 ease-linear hover:bg-success hover:text-white"
                onClick={() =>
                  update({
                    status:
                      data?.status === "PUBLISHED" ? "DRAFT" : "PUBLISHED",
                  })
                }
              >
                <PaperPlaneIcon className="-rotate-[30deg]" />
              </Button>
              <Button variant="secondary" size="icon" aria-label="Edit article" title="Edit article" asChild>
                <Link href={`/manage/articles/${id}`} prefetch>
                  <EditIcon />
                </Link>
              </Button>
              <Button
                variant="ghost"
                size="icon"
                disabled={updating}
                aria-label={
                  data?.status === "ARCHIVED"
                    ? "Restore article"
                    : "Archive article"
                }
                title={
                  data?.status === "ARCHIVED"
                    ? "Restore article"
                    : "Archive article"
                }
                className="bg-amber-500/10 text-amber-700 duration-300 ease-linear hover:bg-amber-500 hover:text-white"
                onClick={() =>
                  update({
                    status: data?.status === "ARCHIVED" ? "DRAFT" : "ARCHIVED",
                  })
                }
              >
                <ArchiveIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Delete article"
                title="Delete article"
                onClick={() =>
                  dispatch(
                    setItemToDelete({
                      id: data?.id || "",
                      label: data.title || "",
                    }),
                  )
                }
                className="bg-red-600/10 text-red-600 duration-300 ease-linear hover:bg-red-600 hover:text-white"
              >
                <DeleteIcon />
              </Button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

const ListItemSkeleton = () => {
  return (
    <Card className="overflow-hidden">
      <CardContent className="flex h-full flex-col !p-0">
        <Skeleton className="aspect-video w-full rounded-none" />
        <div className="flex flex-col gap-2 p-4">
          <Skeleton className="h-5 w-16" />
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-4 w-full" />
          <div className="flex justify-end gap-2 pt-2">
            <Skeleton className="size-9" />
            <Skeleton className="size-9" />
            <Skeleton className="size-9" />
            <Skeleton className="size-9" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
export default ListItem;
