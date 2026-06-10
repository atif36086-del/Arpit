/**
 * Image utility — handles CDN prefix and generates optimized srcset URLs.
 *
 * Set VITE_CDN_URL in your .env to prefix all asset image URLs.
 * Example: VITE_CDN_URL=https://cdn.arpitthrift.com
 */

const CDN = (import.meta.env.VITE_CDN_URL ?? "").replace(/\/$/, "");

/**
 * Returns the image URL with optional CDN prefix.
 * Absolute HTTP URLs and data: URIs are returned unchanged.
 */
export function imageUrl(src: string): string {
  if (!src) return "";
  if (!CDN) return src;
  if (src.startsWith("http://") || src.startsWith("https://") || src.startsWith("data:")) {
    return src;
  }
  return `${CDN}${src.startsWith("/") ? "" : "/"}${src}`;
}

/**
 * Returns a fallback placeholder URL for a product (seeded picsum).
 */
export function productPlaceholder(productId: number, seed?: string): string {
  return `https://picsum.photos/seed/${seed ?? `cap${productId}`}/800/900`;
}

/**
 * Returns the best image src for a product, with CDN applied.
 */
export function productImageSrc(images: string[], productId: number): string {
  const src = images?.[0];
  if (src) return imageUrl(src);
  return productPlaceholder(productId);
}

/**
 * Returns a simple srcset string for responsive images.
 * Only works with picsum or similar services that accept width parameters.
 * For CDN images, configure srcset at the CDN level.
 */
export function picSrcSet(src: string, widths: number[] = [400, 800, 1200]): string {
  if (!src.includes("picsum.photos")) return "";
  return widths.map((w) => {
    const url = src.replace(/\/\d+\/\d+$/, `/${w}/${Math.round(w * 1.125)}`);
    return `${url} ${w}w`;
  }).join(", ");
}
