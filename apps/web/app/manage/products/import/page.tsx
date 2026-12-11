"use client";

import HeaderWrapper from "@/components/navigation/admin/HeaderWrapper";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import ENDPOINTS from "@/lib/endpoints";
import {
  IProductImportJob,
  useCancelProductImport,
  useCreateImageImport,
  useCreateProductImport,
} from "@/lib/mutations/admin/products/useProductImport";
import { downloadImportFile } from "@/lib/product-import";
import {
  useProductImportHistory,
  useProductImportJob,
  useProductImportRows,
} from "@/lib/queries/admin/products/useProductImport";
import { cn } from "@/lib/utils";
import { Download, Upload } from "lucide-react";
import React from "react";

const statusVariant = (
  status: IProductImportJob["status"],
): "default" | "secondary" | "destructive" | "success" | "outline" => {
  if (status === "completed") return "success";
  if (status === "failed") return "destructive";
  if (status === "cancelled") return "outline";
  if (status === "processing") return "default";
  return "secondary";
};

const BulkImportPage = () => {
  const [mode, setMode] = React.useState<"products" | "images">("products");
  const [excel, setExcel] = React.useState<File | null>(null);
  const [zip, setZip] = React.useState<File | null>(null);
  const [overwrite, setOverwrite] = React.useState(false);
  const [activeJobId, setActiveJobId] = React.useState<string | undefined>();

  const history = useProductImportHistory();
  const activeJob = useProductImportJob(activeJobId);
  const rows = useProductImportRows(activeJobId);
  const cancelJob = useCancelProductImport();

  const createProducts = useCreateProductImport((job) =>
    setActiveJobId(job.id),
  );
  const createImages = useCreateImageImport((job) => setActiveJobId(job.id));

  const job = activeJob.data;
  const progress =
    job && job.total_items > 0
      ? Math.min(100, Math.round((job.processed_items / job.total_items) * 100))
      : 0;

  const handleProductImport = () => {
    if (!excel || !zip) return;
    createProducts.mutate({ excel, zip });
  };

  const handleImageImport = () => {
    if (!zip) return;
    createImages.mutate({ zip, overwrite });
  };

  return (
    <div className="flex h-full flex-col overflow-auto">
      <HeaderWrapper
        breadcrumbs={[
          { label: "Products", href: "/manage/products" },
          { label: "Bulk Import" },
        ]}
      >
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            downloadImportFile(
              ENDPOINTS.admin.products.bulk_import.template,
              "product-import-template.xlsx",
            )
          }
        >
          <Download className="mr-2 size-4" />
          Template
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            downloadImportFile(
              ENDPOINTS.admin.products.bulk_import.sample_template,
              "product-import-sample.zip",
            )
          }
        >
          <Download className="mr-2 size-4" />
          Sample
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            downloadImportFile(
              ENDPOINTS.admin.products.bulk_import.failure_template,
              "product-import-failure.zip",
            )
          }
        >
          <Download className="mr-2 size-4" />
          Failure test
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            downloadImportFile(
              ENDPOINTS.admin.products.bulk_import.missing_images,
              "missing-images.csv",
            )
          }
        >
          <Download className="mr-2 size-4" />
          Missing images
        </Button>
      </HeaderWrapper>

      <div className="grid gap-4 px-4 pb-8 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Upload</CardTitle>
              <CardDescription>
                Products are imported per SKU. A failed SKU does not stop the
                rest.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="inline-flex rounded-lg bg-muted p-1">
                <button
                  type="button"
                  className={cn(
                    "rounded-md px-3 py-1.5 text-sm font-medium",
                    mode === "products"
                      ? "bg-background shadow-sm"
                      : "text-muted-foreground",
                  )}
                  onClick={() => setMode("products")}
                >
                  Products + images
                </button>
                <button
                  type="button"
                  className={cn(
                    "rounded-md px-3 py-1.5 text-sm font-medium",
                    mode === "images"
                      ? "bg-background shadow-sm"
                      : "text-muted-foreground",
                  )}
                  onClick={() => setMode("images")}
                >
                  Images only
                </button>
              </div>

              {mode === "products" ? (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="excel">products.xlsx</Label>
                    <Input
                      id="excel"
                      type="file"
                      accept=".xlsx"
                      onChange={(event) =>
                        setExcel(event.target.files?.[0] ?? null)
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="zip">images.zip</Label>
                    <Input
                      id="zip"
                      type="file"
                      accept=".zip"
                      onChange={(event) =>
                        setZip(event.target.files?.[0] ?? null)
                      }
                    />
                  </div>
                  <Button
                    onClick={handleProductImport}
                    disabled={!excel || !zip || createProducts.isPending}
                  >
                    <Upload className="mr-2 size-4" />
                    {createProducts.isPending ? "Uploading…" : "Start import"}
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="image-zip">images.zip</Label>
                    <Input
                      id="image-zip"
                      type="file"
                      accept=".zip"
                      onChange={(event) =>
                        setZip(event.target.files?.[0] ?? null)
                      }
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <Switch
                      id="overwrite"
                      checked={overwrite}
                      onCheckedChange={setOverwrite}
                    />
                    <Label htmlFor="overwrite">
                      Overwrite existing image slots
                    </Label>
                  </div>
                  <Button
                    onClick={handleImageImport}
                    disabled={!zip || createImages.isPending}
                  >
                    <Upload className="mr-2 size-4" />
                    {createImages.isPending ? "Uploading…" : "Update images"}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {job ? (
            <Card>
              <CardHeader className="flex-row items-start justify-between space-y-0">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    Import {job.id.slice(-6)}
                    <Badge variant={statusVariant(job.status)}>
                      {job.status}
                    </Badge>
                  </CardTitle>
                  <CardDescription>
                    {job.type === "product_with_images"
                      ? "Products + images"
                      : "Images only"}
                  </CardDescription>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      downloadImportFile(
                        ENDPOINTS.admin.products.bulk_import.report(job.id),
                        `product-import-${job.id}.csv`,
                      )
                    }
                  >
                    Report
                  </Button>
                  {(job.status === "queued" || job.status === "processing") && (
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => cancelJob.mutate(job.id)}
                      disabled={cancelJob.isPending}
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
                  <Stat label="Total" value={job.total_items} />
                  <Stat label="Processed" value={job.processed_items} />
                  <Stat label="Added" value={job.succeeded} />
                  <Stat label="Skipped" value={job.skipped} />
                  <Stat label="Failed" value={job.failed} />
                </div>
                {job.error_message ? (
                  <p className="text-sm text-destructive">
                    {job.error_message}
                  </p>
                ) : null}

                {rows.data?.data.length ? (
                  <div className="max-h-80 overflow-auto rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Row</TableHead>
                          <TableHead>SKU / file</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Reason</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {rows.data.data.map((row) => (
                          <TableRow key={row.id}>
                            <TableCell>{row.row_number ?? "—"}</TableCell>
                            <TableCell>
                              {row.sku ?? row.file_name ?? "—"}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={
                                  row.status === "failed"
                                    ? "destructive"
                                    : "secondary"
                                }
                              >
                                {row.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="max-w-[360px] whitespace-normal">
                              {row.reason ?? "—"}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>History</CardTitle>
            <CardDescription>Recent import jobs.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {history.data?.data.length ? (
              history.data.data.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveJobId(item.id)}
                  className={cn(
                    "flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-sm hover:bg-muted",
                    activeJobId === item.id && "border-primary",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {item.type === "product_with_images"
                        ? "Products + images"
                        : "Images only"}
                    </span>
                    <span
                      className="block truncate text-xs text-muted-foreground"
                      suppressHydrationWarning
                    >
                      {new Date(item.created_at).toLocaleString()}
                    </span>
                  </span>
                  <Badge variant={statusVariant(item.status)}>
                    {item.status}
                  </Badge>
                </button>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">No imports yet.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border p-2">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
    </div>
  );
}

export default BulkImportPage;
