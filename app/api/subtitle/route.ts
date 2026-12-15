import { NextRequest, NextResponse } from "next/server";
import { isSafePublicUrl } from "@/lib/safe-url";

/* تحويل ترجمة SRT إلى VTT داخل الموقع مع دعم ترميزات العربية. */

export const dynamic = "force-dynamic";

function decode(buffer: ArrayBuffer): string {
  const b = new Uint8Array(buffer);
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return new TextDecoder("utf-8").decode(b.subarray(3));
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);

  const utf8 = new TextDecoder("utf-8", { fatal: false }).decode(b);
  if (!utf8.includes("\uFFFD")) return utf8;
  for (const enc of ["windows-1256", "iso-8859-6"]) {
    try {
      const decoded = new TextDecoder(enc).decode(b);
      if (!decoded.includes("\uFFFD")) return decoded;
    } catch { /* غير مدعوم */ }
  }
  return utf8;
}

function toVtt(srt: string): string {
  const blocks = srt.replace(/\r\n|\r/g, "\n").replace(/^\uFEFF/, "").split(/\n{2,}/);
  const out: string[] = ["WEBVTT", ""];
  for (const block of blocks) {
    const lines = block.split("\n").filter((l, i) => !(i === 0 && /^\d+$/.test(l.trim())) && l.trim() !== "");
    if (!lines.length) continue;
    const idx = lines.findIndex((l) => l.includes("-->"));
    if (idx === -1) continue;
    const timing = lines[idx]
      .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2")
      .replace(/(\d{1}:\d{2}:\d{2}),(\d{3})/g, "0$1.$2")
      .replace(/\s+/g, " ");
    const text = lines.slice(idx + 1).join("\n");
    if (!text.trim()) continue;
    out.push(timing, text, "");
  }
  return out.join("\n");
}

export async function GET(request: NextRequest) {
  const target = isSafePublicUrl(request.nextUrl.searchParams.get("url") ?? "");
  if (!target) return NextResponse.json({ error: "invalid" }, { status: 400 });

  let upstream: Response;
  const proxyBase = process.env.MEDIA_PROXY_BASE;
  const dest = proxyBase ? `${proxyBase}?url=${encodeURIComponent(target.toString())}` : target.toString();
  try {
    upstream = await fetch(dest, {
      headers: { "User-Agent": "Mozilla/5.0 CinemaTime", Accept: "*/*" },
      signal: AbortSignal.timeout(20000),
      cache: "no-store",
    });
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 502 });
  }
  if (!upstream.ok) return NextResponse.json({ error: "unavailable" }, { status: 502 });

  const buffer = await upstream.arrayBuffer();
  if (!buffer.byteLength || buffer.byteLength > 4 * 1024 * 1024) {
    return NextResponse.json({ error: "too_large" }, { status: 413 });
  }

  return new NextResponse(toVtt(decode(buffer)), {
    headers: { "Content-Type": "text/vtt; charset=utf-8", "Cache-Control": "public, max-age=86400", "Access-Control-Allow-Origin": "*" },
  });
}
