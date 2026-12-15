import { NextRequest, NextResponse } from "next/server";
import { isSafePublicUrl } from "@/lib/safe-url";

const MAX_PLAYLIST_BYTES = 4 * 1024 * 1024;

function proxied(uri: string, baseUrl: URL, userAgent: string): string {
  const trimmed = uri.trim();
  if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("skid:") || trimmed.startsWith("blob:")) return uri;
  let absolute: URL;
  try { absolute = new URL(trimmed, baseUrl); } catch { return uri; }
  if (absolute.protocol !== "http:" && absolute.protocol !== "https:") return uri;
  const params = new URLSearchParams({ url: absolute.toString() });
  if (userAgent) params.set("ua", userAgent);
  return `/api/hls?${params.toString()}`;
}

function rewritePlaylist(text: string, baseUrl: URL, userAgent: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => {
      if (!line.trim()) return line;
      if (line.startsWith("#")) {
        return line.replace(/URI="([^"]+)"/gi, (_m, uri: string) => `URI="${proxied(uri, baseUrl, userAgent)}"`);
      }
      return proxied(line, baseUrl, userAgent);
    })
    .join("\n");
}

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("url") ?? "";
  const userAgent = (request.nextUrl.searchParams.get("ua") ?? "").slice(0, 512);
  const target = isSafePublicUrl(raw);
  if (!target) return NextResponse.json({ error: "Invalid stream URL." }, { status: 400 });

  const proxyBase = process.env.MEDIA_PROXY_BASE;
  const dest = proxyBase ? `${proxyBase}?url=${encodeURIComponent(target.toString())}` : target.toString();

  const headers: Record<string, string> = {
    "User-Agent": userAgent || "CinemaTime/1.0",
    Accept: "*/*",
    Referer: target.origin + "/",
  };
  const range = request.headers.get("Range");
  if (range) headers.Range = range;

  let response: Response;
  try {
    response = await fetch(dest, { method: "GET", headers, signal: AbortSignal.timeout(30000), cache: "no-store" });
  } catch { return NextResponse.json({ error: "Stream unavailable." }, { status: 502 }); }

  if (!response.ok && response.status !== 206) return NextResponse.json({ error: "Stream unavailable." }, { status: 502 });

  const contentType = response.headers.get("content-type") ?? "";
  const isPlaylist = contentType.toLowerCase().includes("mpegurl") || target.pathname.toLowerCase().endsWith(".m3u8");

  if (isPlaylist) {
    let text: string;
    try { text = await response.text(); } catch { return NextResponse.json({ error: "Stream unavailable." }, { status: 502 }); }
    if (text.length > MAX_PLAYLIST_BYTES) return NextResponse.json({ error: "Stream playlist too large." }, { status: 413 });
    const rewritten = rewritePlaylist(text, target, userAgent);
    return new NextResponse(rewritten, {
      status: 200,
      headers: { "Content-Type": "application/vnd.apple.mpegurl", "Cache-Control": "no-store" },
    });
  }

  const outHeaders = new Headers();
  outHeaders.set("Content-Type", contentType || "video/mp2t");
  outHeaders.set("Cache-Control", "no-store");
  for (const name of ["Content-Length", "Content-Range", "Accept-Ranges"]) {
    const value = response.headers.get(name);
    if (value) outHeaders.set(name, value);
  }

  return new NextResponse(response.body, { status: response.status, headers: outHeaders });
}
