import { useState } from "react";
import { imageUrl, picSrcSet } from "@/lib/image";
import { cn } from "@/lib/utils";

interface OptimizedImageProps {
  src: string;
  alt: string;
  className?: string;
  width?: number;
  height?: number;
  fallback?: string;
  eager?: boolean;
  objectFit?: "cover" | "contain" | "fill" | "none" | "scale-down";
}

export function OptimizedImage({
  src,
  alt,
  className,
  width,
  height,
  fallback = "/logo.png",
  eager = false,
  objectFit = "cover",
}: OptimizedImageProps) {
  const [errored, setErrored] = useState(false);
  const finalSrc = errored ? fallback : imageUrl(src);
  const srcSet = !errored ? picSrcSet(finalSrc) : undefined;

  const sizesAttr =
    width && width <= 200 ? "100vw" :
    width && width <= 400 ? "(max-width: 640px) 50vw, 400px" :
    "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 800px";

  return (
    <img
      src={finalSrc}
      srcSet={srcSet || undefined}
      sizes={srcSet ? sizesAttr : undefined}
      alt={alt}
      width={width}
      height={height}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onError={() => setErrored(true)}
      className={cn(className)}
      style={{ objectFit }}
    />
  );
}
