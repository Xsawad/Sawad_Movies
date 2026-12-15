import { NextRequest, NextResponse } from "next/server";
import { isSafePublicUrl } from "@/lib/safe-url";

const API_BASE_URL = (process.env.API_BASE_URL ?? "http://198.84.104.25:2005").replace(/\/$/, "");
const BASE_PREFIX = "/api/iraq-golden";
const MAX_BYTES = 8 * 1024 * 1024;

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("url") ?? "";
  const target = isSafePublicUrl(raw);
  if (!target) return NextResponse.json({ error: "Invalid image URL." }, { status: 400 });

  // reuse the verified backend image proxy (caching + upstream fetching); our
  // wrapper validates targets, restricts content type, and adds same-origin delivery.
  const upstream = new URL(`${API_BASE_URL}${BASE_PREFIX}/hackers-iq/img-proxy`);
  upstream.searchParams.set("url", target.toString());

  let response: Response;
  try {
    response = await fetch(upstream, { method: "GET", signal: AbortSignal.timeout(20000), cache: "no-store" });
  } catch { return NextResponse.json({ error: "Image unavailable." }, { status: 502 }); }

  if (!response.ok) return NextResponse.json({ error: "Image unavailable." }, { status: 404 });

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("image/")) return NextResponse.json({ error: "Invalid image response." }, { status: 415 });

  let body: ArrayBuffer;
  try { body = await response.arrayBuffer(); } catch { return NextResponse.json({ error: "Image unavailable." }, { status: 502 }); }
  if (body.byteLength === 0 || body.byteLength > MAX_BYTES) return NextResponse.json({ error: "Image unavailable." }, { status: 413 });

  return new NextResponse(body, {
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
