/** Public S3 URL for an object key. The key itself is what we store. */
export function publicObjectUrl(
  region: string,
  bucket: string,
  key: string,
): string {
  const encoded = key
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
  return `https://s3.${region}.amazonaws.com/${bucket}/${encoded}`;
}

function bucketPrefix(region: string, bucket: string): string {
  return `https://s3.${region}.amazonaws.com/${bucket}/`;
}

function keyFromPublicUrl(src: string, prefix: string): string | null {
  const withoutQuery = src.split('?')[0];
  if (!withoutQuery.startsWith(prefix)) return null;
  return decodeURIComponent(withoutQuery.slice(prefix.length));
}

/** Drop the editor caption that reports how much Uppy compressed an image. */
export function stripCompressionNotes(html: string): string {
  if (!html) return html;
  return html.replace(/<p\b[^>]*\bcompress-note\b[^>]*>[\s\S]*?<\/p>/gi, '');
}

/**
 * Replace this bucket's image URLs with the S3 key before the HTML is saved.
 * External http(s) images and any remaining data URLs are left unchanged.
 */
export function storeArticleImageKeys(
  html: string,
  region: string,
  bucket: string,
): string {
  if (!html || !region || !bucket) return html;
  const prefix = bucketPrefix(region, bucket);
  return html.replace(
    /(<img\b[^>]*\bsrc\s*=\s*)(['"])([^'"]+)\2/gi,
    (full, before: string, quote: string, src: string) => {
      const key = keyFromPublicUrl(src.trim(), prefix);
      if (!key) return full;
      return `${before}${quote}${key}${quote}`;
    },
  );
}

/**
 * Replace stored S3 keys with a public URL when an article is read.
 * http(s), data, and protocol-relative sources are left unchanged.
 */
export function renderArticleImageUrls(
  html: string,
  region: string,
  bucket: string,
): string {
  if (!html || !region || !bucket) return html;
  return html.replace(
    /(<img\b[^>]*\bsrc\s*=\s*)(['"])([^'"]+)\2/gi,
    (full, before: string, quote: string, src: string) => {
      const value = src.trim();
      if (!value || /^(https?:|data:|blob:|\/\/)/i.test(value)) return full;
      return `${before}${quote}${publicObjectUrl(region, bucket, value)}${quote}`;
    },
  );
}
