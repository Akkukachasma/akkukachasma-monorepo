"use client";
import React from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import useUpdate from "@/lib/mutations/admin/articles/useUpdate";
import useCreate from "@/lib/mutations/admin/articles/useCreate";
import { formSchema } from "@/lib/validations/admin/articles.validation";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import FileInput from "@/components/ui/file-input";
import FilePreview from "@/components/ui/file-input/FilePreview";
import { Button, ProcessIndicator } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { Input } from "../ui/input";
import TextEditor from "../ui/text-editor";
import MultiTextInput from "../ui/mult-text-input";
import MultiSelect from "../ui/multi-select";
import DragDropIcon from "../icons/DragDropIcon";
import useShapes from "@/lib/queries/admin/shapes/useItems";
import useCategories from "@/lib/queries/admin/categories/useItems";
import useFetch from "@/lib/hooks/use-fetch";
import ENDPOINTS from "@/lib/endpoints";
import { ArticleStatus, IArticle } from "./ListItem";
import { Badge } from "../ui/badge";
import { useRouter } from "next/navigation";
import useSessionStorage from "@/hooks/use-session-storage";
import { IFile } from "@/lib/types";
import useUpload from "@/lib/mutations/useUpload";
import {
  compressImageFile,
  compressionLabel,
  stripCompressionNotes,
} from "@/lib/images/compress-image";

interface ArticleFormProps {
  id?: string;
}

const ArticleForm: React.FC<ArticleFormProps> = ({ id = "" }) => {
  const {
    value: uploadedImage,
    setValue: setUploadedImage,
    removeValue: removeUploadedImageFromSession,
  } = useSessionStorage<IFile>("article_image");
  const router = useRouter();
  const form = useForm<z.infer<typeof formSchema>>({
    defaultValues: {
      title: "",
      description: "",
      seo_title: "",
      slug: "",
      category_ids: [],
      content: "",
      keywords: [],
      shape_ids: [],
      status: "DRAFT",
    },
    mode: "onBlur",
    resolver: zodResolver(formSchema),
  });

  // article data to reset the article form
  const { data } = useFetch<IArticle>({
    endpoint: ENDPOINTS.admin.articles.fetch_single(id),
    enabledKey: id,
    validate: true,
  });

  // shape, categories and product data to craft shapeOption, categoryOption and productOption respectively
  const { data: shapes } = useShapes({ completeFetch: true });
  const { data: categories } = useCategories({ completeFetch: true });
  const shapeOptions = shapes?.map((s) => ({
    value: s.id,
    label: s.title,
  }));
  const categoryOptions = categories?.map((s) => ({
    value: s.id,
    label: s.title,
  }));

  const [thumbnailCompression, setThumbnailCompression] = React.useState<
    string | null
  >(null);
  const { mutate: upload, isPending: uploading } = useUpload();
  const { mutate: update, isPending: updating } = useUpdate(id);
  const { mutate: create, isPending: creating } = useCreate();
  const isPending = updating || creating;
  const status = form.watch("status");
  const [intent, setIntent] = React.useState<"save" | "publish" | null>(null);

  const onSubmit = (data: z.infer<typeof formSchema>) => {
    const payload = {
      ...data,
      content: stripCompressionNotes(data.content ?? ""),
    };
    if (id) {
      update(payload, { onSuccess: () => router.replace("/manage/articles") });
    } else {
      create(payload, { onSuccess: () => router.replace("/manage/articles") });
    }
  };
  const discard = () => {
    removeUploadedImageFromSession();
    router.replace("/manage/articles");
  };

  const saveAs = (next: ArticleStatus, nextIntent: "save" | "publish") => {
    form.setValue("status", next);
    void form.handleSubmit((values) => {
      setIntent(nextIntent);
      onSubmit(values);
    })();
  };

  React.useEffect(() => {
    if (data) {
      form.reset({
        title: data?.title,
        description: data?.description,
        content: data?.content,
        seo_title: data?.seo_title,
        shape_ids: data?.shape_ids || [],
        category_ids: data?.category_ids || [],
        slug: data?.slug,
        keywords: data?.keywords,
        status: data?.status || "DRAFT",
      });
    }
  }, [data, form]);

  React.useEffect(() => {
    if (data?.thumbnail) {
      setUploadedImage({
        id: data.thumbnail.id,
        url: data.thumbnail.url,
        fieldname: data.thumbnail.fieldname || "",
      });
    }
  }, [data]);

  return (
    <Form {...form}>
      <form
        className="w-full grid grid-cols-12 gap-6"
        onSubmit={form.handleSubmit((values) => {
          setIntent("save");
          onSubmit(values);
        })}
      >
        <div className="col-span-12 flex flex-col gap-4 lg:col-span-8">
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">Cover image</p>
          <FileInput
            onChange={(files) => {
              if (
                Array.isArray(files) &&
                !isNaN(files?.length) &&
                files?.length > 0
              ) {
                void Promise.all(files.map((file) => compressImageFile(file))).then(
                  (compressed) => {
                    const note = compressed
                      .map((image) => compressionLabel(image))
                      .join("\n");
                    upload(
                      {
                        files: compressed.map((image) => image.file),
                        name: "thumbnail",
                      },
                      {
                        onSuccess: (data) => {
                          setThumbnailCompression(note);
                          setUploadedImage({
                            id: data[0].id,
                            url: data[0].url,
                            fieldname: data[0].fieldname,
                            is_temp: data[0].is_temp,
                          });
                        },
                      },
                    );
                  },
                );
              }
            }}
            className="aspect-video h-auto w-full max-w-md"
          >
            <FilePreview
              file={null}
              imageClassName="object-contain"
              {...(uploadedImage && {
                defaultValue: {
                  type: "image",
                  url: uploadedImage?.url,
                },
              })}
              className="grid size-full place-content-center bg-muted/40"
            >
              <div className="flex flex-col items-center gap-2 text-sm text-muted-foreground">
                <DragDropIcon className="size-[25px]" />
                <span>Click or drop a cover image</span>
              </div>
            </FilePreview>
          </FileInput>
          {thumbnailCompression && (
            <p className="whitespace-pre-line text-[11px] leading-4 text-muted-foreground">
              {thumbnailCompression}
            </p>
          )}
          <p className="text-[11px] text-secondary-foreground/70 mt-2">
            Thumbnail: use{" "}
            <span className="font-medium text-foreground/80">
              1200 × 630 px
            </span>{" "}
            (16∶9) or larger for sharp listing cards; JPG, PNG, or WebP.
          </p>
          </div>
          <FormField
            name="title"
            control={form.control}
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-sm font-medium">
                  Title
                </FormLabel>
                <FormControl>
                  <Textarea
                    placeholder="Article title"
                    className="!min-h-fit border bg-background text-2xl font-semibold shadow-sm placeholder:text-muted-foreground/60"
                    value={field.value}
                    onChange={(event) => {
                      form.setValue("slug", generateSlug(event.target.value));
                      field.onChange(event.target.value);
                    }}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            name="content"
            control={form.control}
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-sm font-medium">
                  Article
                </FormLabel>
                <FormControl>
                  <TextEditor
                    placeholder="Write the article..."
                    value={field.value}
                    onChange={field.onChange}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <div className="col-span-12 flex flex-col gap-5 rounded-lg border border-border bg-card p-5 text-card-foreground shadow-sm lg:col-span-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium">Status</p>
            <Badge variant={statusVariant(status)}>{statusLabel(status)}</Badge>
          </div>
          <div className="flex flex-col gap-5">
            <FormField
              name="seo_title"
              control={form.control}
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium">
                    Title (For SEO)
                  </FormLabel>
                  <FormControl>
                    <Input placeholder="Title used in search results" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              name="description"
              control={form.control}
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium">
                    Description (SEO Friendly)
                  </FormLabel>
                  <FormControl>
                    <Textarea
                      className="h-28 text-sm"
                      placeholder="Short summary for the blog card"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              name="slug"
              control={form.control}
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium">
                    Slug
                  </FormLabel>
                  <FormControl>
                    <Input placeholder="article-title" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="keywords"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium">
                    Keywords
                  </FormLabel>
                  <FormControl>
                    <MultiTextInput
                      id="keyword-input"
                      value={field.value}
                      onChange={field.onChange}
                    />
                  </FormControl>
                  <FormMessage />
                  <p className="text-[11px] text-muted-foreground">
                    Type a keyword, then press comma to add it.
                  </p>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="shape_ids"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium">
                    Select Shapes
                  </FormLabel>
                  <FormControl>
                    <MultiSelect
                      id="shapes-input"
                      value={field.value}
                      onChange={field.onChange}
                      options={shapeOptions || []}
                    />
                  </FormControl>
                  <FormMessage />
                  <p className="text-[11px] text-muted-foreground">
                    Optional. Pick the frame shapes this article mentions.
                  </p>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="category_ids"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium">
                    Select Categories
                  </FormLabel>
                  <FormControl>
                    <MultiSelect
                      id="category-input"
                      value={field.value}
                      onChange={field.onChange}
                      options={categoryOptions || []}
                    />
                  </FormControl>
                  <FormMessage />
                  <p className="text-[11px] text-muted-foreground">
                    Optional. Choose the categories this article belongs to.
                  </p>
                </FormItem>
              )}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              className="flex-1"
              disabled={isPending}
              onClick={discard}
            >
              Discard
            </Button>
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              disabled={isPending}
              onClick={() =>
                saveAs(
                  status === "PUBLISHED" || status === "ARCHIVED"
                    ? status
                    : "DRAFT",
                  "save",
                )
              }
            >
              <ProcessIndicator
                isProcessing={isPending && intent === "save"}
                btnText={
                  status === "PUBLISHED" || status === "ARCHIVED"
                    ? "Save"
                    : "Save draft"
                }
              />
            </Button>
            {status !== "PUBLISHED" && (
              <Button
                type="button"
                className="flex-1"
                disabled={isPending}
                onClick={() => saveAs("PUBLISHED", "publish")}
              >
                <ProcessIndicator
                  isProcessing={isPending && intent === "publish"}
                  btnText="Publish"
                />
              </Button>
            )}
          </div>
        </div>
      </form>
    </Form>
  );
};

function statusLabel(status: ArticleStatus | undefined) {
  if (status === "PUBLISHED") return "Live";
  if (status === "ARCHIVED") return "Archived";
  return "Draft";
}

function statusVariant(
  status: ArticleStatus | undefined,
): "success" | "secondary" | "destructive" {
  if (status === "PUBLISHED") return "success";
  if (status === "ARCHIVED") return "destructive";
  return "secondary";
}

export const generateSlug = (str: string) => {
  try {
    return str
      .toLowerCase()
      .replace(/\s+/g, "-")
      .replace(/[^\w-]+/g, "");
  } catch {
    return "";
  }
};

export default ArticleForm;
