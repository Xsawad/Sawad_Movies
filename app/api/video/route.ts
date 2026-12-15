import { NextRequest, NextResponse } from "next/server";
import { isSafePublicUrl } from "@/lib/safe-url";

/* وسيط بث الفيديو: يضيف ترويسات المرجع التي يطلبها CDN ويدعم Range للتقديم/الإرجاع. */

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const UPSTREAM_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
  Referer: "https://cinemana.shabakaty.com/",
  Origin: "https://cinemana.shabakaty.com",
  Accept: "*/*",
};

export async function GET(request: NextRequest) {
  const target = isSafePublicUrl(request.nextUrl.searchParams.get("url") ?? "");
  if (!target) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const proxyBase = process.env.MEDIA_PROXY_BASE;
  const dest = proxyBase ? `${proxyBase}?url=${encodeURIComponent(target.toString())}` : target.toString();

  const headers: Record<string, string> = { ...UPSTREAM_HEADERS };
  const range = request.headers.get("range");
  if (range) headers.Range = range;

  let upstream: Response;
  try {
    upstream = await fetch(dest, { headers, redirect: "follow", cache: "no-store" });
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 502 });
  }

  if (!upstream.ok || !upstream.body) {
    return NextResponse.json({ error: "unavailable" }, { status: upstream.status === 416 ? 416 : 502 });
  }

  const out = new Headers();
  for (const key of ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified"]) {
    const value = upstream.headers.get(key);
    if (value) out.set(key, value);
  }
  out.set("Cache-Control", "no-store");
  out.set("Access-Control-Allow-Origin", "*");

  return new NextResponse(upstream.body, { status: upstream.status, headers: out });
}
