import Uppy from "@uppy/core";
import Compressor from "@uppy/compressor";
import { getApiClient } from "@/lib/api";
import ENDPOINTS from "@/lib/endpoints";
import {
  isWithinUploadLimit,
  uploadLimitExceededMessage,
} from "@/lib/upload-limits";

export type ImageCompression = {
  file: File;
  originalName: string;
  originalBytes: number;
  compressedBytes: number;
};

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${Math.max(0, Math.round(bytes))} B`;
  if (bytes < 1024 * 1024) {
    const kb = bytes / 1024;
    return `${kb >= 10 ? Math.round(kb) : kb.toFixed(1)} KB`;
  }
  const mb = bytes / (1024 * 1024);
  return `${mb >= 10 ? mb.toFixed(1) : mb.toFixed(2)} MB`;
}

/** One line shown under the image that was just compressed. */
export function compressionLabel(image: ImageCompression): string {
  const saved = image.originalBytes - image.compressedBytes;
  const from = formatBytes(image.originalBytes);
  const to = formatBytes(image.compressedBytes);
  if (saved <= 0 || image.originalBytes <= 0) {
    return `${image.originalName} · ${to} · no size change`;
  }
  const percent = Math.round((saved / image.originalBytes) * 100);
  return `${image.originalName} · ${from} → ${to} · ${percent}% smaller`;
}

/** Editor-only caption. It is removed before the article is stored. */
export function stripCompressionNotes(html: string): string {
  if (!html) return "";
  return html.replace(/<p\b[^>]*\bcompress-note\b[^>]*>[\s\S]*?<\/p>/gi, "");
}

export async function compressImageFile(file: File): Promise<ImageCompression> {
  const original = {
    file,
    originalName: file.name,
    originalBytes: file.size,
    compressedBytes: file.size,
  };
  if (!file.type.startsWith("image/")) return original;

  const uppy = new Uppy({ autoProceed: false });
  uppy.use(Compressor, { quality: 0.6 });

  try {
    const fileId = uppy.addFile({
      name: file.name,
      type: file.type,
      data: file,
    });
    await uppy.upload();
    const result = uppy.getFile(fileId);
    const data = result?.data;
    if (!(data instanceof Blob)) return original;
    const compressed = new File([data], result.name || file.name, {
      type: data.type || file.type,
      lastModified: Date.now(),
    });
    return {
      file: compressed,
      originalName: file.name,
      originalBytes: file.size,
      compressedBytes: compressed.size,
    };
  } catch {
    return original;
  } finally {
    uppy.destroy();
  }
}

export async function uploadCompressedImage(file: File): Promise<{
  id: string;
  key: string;
  url: string;
  fieldname: string;
  compression: ImageCompression;
}> {
  const compression = await compressImageFile(file);
  if (!isWithinUploadLimit(compression.file.size)) {
    throw new Error(uploadLimitExceededMessage());
  }
  const api = getApiClient({ multipart: true });
  const formData = new FormData();
  formData.append("image", compression.file);
  const response = await api.post(ENDPOINTS.upload, formData);
  return { ...response.data.data, compression };
}
