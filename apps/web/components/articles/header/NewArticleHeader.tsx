"use client";
import React from "react";
import { Button } from "@/components/ui/button";
import AdminHeaderWrapper from "@/components/navigation/admin/HeaderWrapper";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Eye } from "lucide-react";
import useFetch from "@/lib/hooks/use-fetch";
import ENDPOINTS from "@/lib/endpoints";

const Header = () => {
  const params = useParams<{ id?: string }>();
  const id = typeof params?.id === "string" ? params.id : "";
  const { data } = useFetch<{ slug?: string }>({
    endpoint: ENDPOINTS.admin.articles.fetch_single(id),
    enabledKey: id,
    validate: true,
  });
  const previewHref = data?.slug ? `/blog/${data.slug}` : "";

  return (
    <AdminHeaderWrapper title={id ? "Edit article" : "New article"}>
      <div className={cn("flex items-center gap-1")}>
        {previewHref ? (
          <Button variant="outline" className="gap-2" asChild>
            <Link href={previewHref} target="_blank" rel="noreferrer">
              <Eye className="size-4" />
              Preview
            </Link>
          </Button>
        ) : (
          <Button variant="outline" className="gap-2" disabled>
            <Eye className="size-4" />
            Preview
          </Button>
        )}
      </div>
    </AdminHeaderWrapper>
  );
};

export default Header;
