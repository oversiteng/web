/**
 * Normalizes stored media URLs for safe, fast authenticated display in browsers.
 * Private AWS S3 URLs (`*.amazonaws.com/...`) are routed through `/api/v1/media?url=...`
 * with optional width resizing (`?w=...`) for instant WebP thumbnail/card rendering.
 */
export function resolveMediaUrl(
  rawUrl?: string | null,
  options?: { width?: number }
): string {
  if (!rawUrl) return "";
  const trimmed = String(rawUrl).trim();
  if (!trimmed) return "";

  if (
    trimmed.startsWith("data:") ||
    trimmed.startsWith("blob:") ||
    trimmed.startsWith("/api/v1/media") ||
    trimmed.startsWith("/")
  ) {
    return trimmed;
  }

  if (trimmed.includes(".amazonaws.com/")) {
    const widthParam =
      options?.width && options.width > 0 ? `&w=${Math.round(options.width)}` : "";
    return `/api/v1/media?url=${encodeURIComponent(trimmed)}${widthParam}`;
  }

  return trimmed;
}
