import { isHttpUrl } from "./utils";

export const POSTER_FALLBACK = "/poster-fallback.svg";

/** Route remote artwork through our same-origin image proxy; local assets pass through. */
export function imageProxyUrl(url: string | null | undefined): string {
  if (!url) return POSTER_FALLBACK;
  if (url.startsWith("/")) return url;
  if (!isHttpUrl(url)) return POSTER_FALLBACK;
  return `/api/img?url=${encodeURIComponent(url)}`;
}
