import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

/* وسيط سينمانا الداخلي: يخدم من الخدمة المحلية عبر النفق،
   ويحفظ آخر نسخة ناجحة على القرص ليظل الموقع يعمل لو انقطع النفق. */

const BASE = (process.env.CINEMANA_API_URL ?? "http://127.0.0.1:5055").replace(/\/$/, "");
const CACHE_DIR = path.join(process.cwd(), "data", "cine-cache");

const ALLOWED_GET = [
  /^endpoints$/, /^health$/,
  /^video\/(info|files|seasons|seasonNumbers|related|translations|thumbnails|comments)\/[\w-]+$/,
  /^groups\/(banner|home|newly|latest|latestMovies|latestSeries|popular|featured)$/,
  /^groups\/animation\/(movies|series)$/,
  /^groups\/(byCategory|allVideos|byCategoryLanguage)$/,
  /^groups\/group\/[\w-]+$/,
  /^search\/(simple|advanced)$/,
  /^category(\/main|\/sub|\/freq)?$/,
  /^collections(\/[\w-]+)?$/, /^collections\/list$/,
  /^staff\/[\w-]+$/, /^faq$/, /^find$/,
];

const ALLOWED_POST = [/^rating\/(summary|add|check)$/];

function isAllowed(path: string, method: "GET" | "POST") {
  return (method === "GET" ? ALLOWED_GET : ALLOWED_POST).some((rx) => rx.test(path));
}

const cachePath = (key: string) => path.join(CACHE_DIR, `${key}.json`);

function keyOf(path: string, search: string) {
  return crypto.createHash("sha256").update(`${path}?${search}`).digest("hex").slice(0, 40);
}

async function readCache(key: string): Promise<string | null> {
  try {
    const raw = await fs.readFile(cachePath(key), "utf8");
    return raw.length > 40 ? raw : null;
  } catch {
    return null;
  }
}

async function writeCache(key: string, body: string) {
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.writeFile(cachePath(key), body);
  } catch {
    /* تجاهل */
  }
}

function jsonOut(body: string, stale: boolean) {
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Cache": stale ? "STALE" : "FRESH",
    },
  });
}

async function handle(request: NextRequest, ctx: { params: Promise<{ path: string[] }> }, method: "GET" | "POST") {
  const { path } = await ctx.params;
  const joined = (path ?? []).join("/");
  if (!joined || !isAllowed(joined, method)) {
    return NextResponse.json({ ok: false, error: "not_allowed" }, { status: 404 });
  }

  const target = new URL(`${BASE}/api/${joined}`);
  request.nextUrl.searchParams.forEach((value, key) => target.searchParams.append(key, value));

  const init: RequestInit = {
    method,
    headers: { Accept: "application/json" } as Record<string, string>,
    cache: "no-store",
    signal: AbortSignal.timeout(18000),
  };
  if (method === "POST") {
    (init.headers as Record<string, string>)["Content-Type"] = "application/json";
    init.body = await request.text();
  }

  const key = keyOf(joined, target.search);

  try {
    const upstream = await fetch(target, init);
    const text = await upstream.text();
    if (upstream.ok && text.length > 40 && method === "GET") await writeCache(key, text);
    if (upstream.ok && text) {
      return jsonOut(text, false);
    }
  } catch {
    /* سقوط الشبكة أو النفق */
  }

  if (method === "GET") {
    const cached = await readCache(key);
    if (cached) return jsonOut(cached, true);
  }

  return NextResponse.json({ ok: false, error: "upstream_unavailable" }, { status: 502 });
}

export async function GET(request: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return handle(request, ctx, "GET");
}

export async function POST(request: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return handle(request, ctx, "POST");
}
