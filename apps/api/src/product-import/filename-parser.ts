import { ParsedImageName } from './product-import.types';

const IGNORED_BASENAMES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini']);
const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

/**
 * Maps an image filename to a SKU + slot.
 * Exact SKU match wins, so `sample_1.jpg` is the thumbnail for SKU `sample_1`
 * when that SKU exists; otherwise it is extra 1 for SKU `sample`.
 */
export function parseImageFilename(
  fileName: string,
  knownSkus: Map<string, string>,
): ParsedImageName | null {
  const baseName = fileName.replace(/\\/g, '/').split('/').pop() ?? '';
  if (!baseName) return null;

  const lower = baseName.toLowerCase();
  if (
    lower.startsWith('.') ||
    lower.startsWith('._') ||
    IGNORED_BASENAMES.has(lower)
  ) {
    return null;
  }

  const dot = lower.lastIndexOf('.');
  if (dot <= 0) {
    return { sku: '', slot: 0, ignored: true, reason: 'Missing file extension' };
  }

  const ext = lower.slice(dot);
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return {
      sku: '',
      slot: 0,
      ignored: true,
      reason: `Unsupported file type ${ext}`,
    };
  }

  const stem = baseName.slice(0, dot);
  const exact = knownSkus.get(stem.toLowerCase());
  if (exact) return { sku: exact, slot: 0 };

  const match = /^(.+)_([1-4])$/.exec(stem);
  if (match) {
    const base = knownSkus.get(match[1].toLowerCase());
    if (base) return { sku: base, slot: Number(match[2]) };
  }

  return {
    sku: stem,
    slot: 0,
    ignored: true,
    reason: 'SKU not found in import',
  };
}
