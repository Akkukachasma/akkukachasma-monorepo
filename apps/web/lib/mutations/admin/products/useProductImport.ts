import { getApiClient, getErrorMessage, RequestError } from "@/lib/api";
import ENDPOINTS from "@/lib/endpoints";
import { toast } from "@/lib/hooks/use-toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";

export interface IProductImportJob {
  id: string;
  type: "product_with_images" | "image_zip";
  status: "queued" | "processing" | "completed" | "failed" | "cancelled";
  total_items: number;
  processed_items: number;
  succeeded: number;
  skipped: number;
  failed: number;
  ignored: number;
  overwrite: boolean;
  error_message?: string | null;
  created_at: string;
  started_at?: string | null;
  finished_at?: string | null;
}

export interface IProductImportRow {
  id: string;
  row_number?: number | null;
  file_name?: string | null;
  sku?: string | null;
  slot?: number | null;
  status: "skipped" | "failed";
  reason?: string | null;
  column?: string | null;
  created_at: string;
}

const onError = (error: RequestError) => {
  toast({
    title: "Import failed",
    description: getErrorMessage(error),
    variant: "destructive",
  });
};

export const useCreateProductImport = (onSuccess?: (job: IProductImportJob) => void) => {
  const api = getApiClient({ multipart: true });
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ excel, zip }: { excel: File; zip: File }) => {
      const formData = new FormData();
      formData.append("excel", excel);
      formData.append("zip", zip);
      const response = await api.post(
        ENDPOINTS.admin.products.bulk_import.create,
        formData,
      );
      return response.data as IProductImportJob;
    },
    onSuccess: (job) => {
      toast({ description: "Import started", variant: "success" });
      queryClient.invalidateQueries({ queryKey: ["product-import-history"] });
      onSuccess?.(job);
    },
    onError,
  });
};

export const useCreateImageImport = (
  onSuccess?: (job: IProductImportJob) => void,
) => {
  const api = getApiClient({ multipart: true });
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      zip,
      overwrite,
    }: {
      zip: File;
      overwrite: boolean;
    }) => {
      const formData = new FormData();
      formData.append("zip", zip);
      formData.append("overwrite", String(overwrite));
      const response = await api.post(
        ENDPOINTS.admin.products.bulk_import.images,
        formData,
      );
      return response.data as IProductImportJob;
    },
    onSuccess: (job) => {
      toast({ description: "Image import started", variant: "success" });
      queryClient.invalidateQueries({ queryKey: ["product-import-history"] });
      onSuccess?.(job);
    },
    onError,
  });
};

export const useCancelProductImport = () => {
  const api = getApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (jobId: string) => {
      const response = await api.post(
        ENDPOINTS.admin.products.bulk_import.cancel(jobId),
      );
      return response.data as IProductImportJob;
    },
    onSuccess: () => {
      toast({ description: "Import cancelled", variant: "success" });
      queryClient.invalidateQueries({ queryKey: ["product-import-history"] });
    },
    onError,
  });
};
