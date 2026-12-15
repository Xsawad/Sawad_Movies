"use client";

import { useEffect, useState } from "react";
import { imageProxyUrl, POSTER_FALLBACK } from "@/lib/image";
import { cn } from "@/lib/utils";

interface PosterImageProps {
  src?: string | null;
  title: string;
  className?: string;
  priority?: boolean;
  alt?: string;
}

/** صورة غلاف عبر البروكسي مع بديل مصمّم عند الفشل وتحميل تدريجي. */
export function PosterImage({ src, title, className, priority = false, alt }: PosterImageProps) {
  const primary = imageProxyUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => { setFailed(false); }, [primary]);

  return (
    // eslint-disable-next-line @next/next/no-img-element -- proxy + fallback + relative sizing
    <img
      src={failed ? POSTER_FALLBACK : primary}
      alt={alt ?? title}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      fetchPriority={priority ? "high" : "auto"}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={cn("block h-full w-full object-cover", className)}
    />
  );
}
