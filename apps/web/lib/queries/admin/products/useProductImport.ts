import { getApiClient } from "@/lib/api";
import ENDPOINTS from "@/lib/endpoints";
import { useQuery } from "@tanstack/react-query";
import {
  IProductImportJob,
  IProductImportRow,
} from "@/lib/mutations/admin/products/useProductImport";

export const useProductImportJob = (jobId?: string) => {
  const api = getApiClient();

  return useQuery({
    queryKey: ["product-import-job", jobId],
    queryFn: async () => {
      const response = await api.get(
        ENDPOINTS.admin.products.bulk_import.status(jobId!),
      );
      return response.data as IProductImportJob;
    },
    enabled: Boolean(jobId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "queued" || status === "processing" ? 1000 : false;
    },
  });
};

export const useProductImportHistory = (page = 1, pageSize = 20) => {
  const api = getApiClient();

  return useQuery({
    queryKey: ["product-import-history", page, pageSize],
    queryFn: async () => {
      const response = await api.get(
        ENDPOINTS.admin.products.bulk_import.history(
          `page=${page}&page_size=${pageSize}`,
        ),
      );
      return response.data as {
        data: IProductImportJob[];
        total: number;
        page: number;
        page_size: number;
      };
    },
  });
};

export const useProductImportRows = (jobId?: string, page = 1) => {
  const api = getApiClient();

  return useQuery({
    queryKey: ["product-import-rows", jobId, page],
    queryFn: async () => {
      const response = await api.get(
        ENDPOINTS.admin.products.bulk_import.rows(
          jobId!,
          `page=${page}&page_size=50`,
        ),
      );
      return response.data as {
        data: IProductImportRow[];
        total: number;
        page: number;
        page_size: number;
      };
    },
    enabled: Boolean(jobId),
  });
};
