import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { isSafePublicUrl } from "@/lib/safe-url";

/* وسيط صور سينمانا + كاش قرصي محلي.
   كل صورة تُجلب مرة واحدة عبر النفق (جهاز المالك) ثم تُخدم من القرص فوراً. */

const MAX_BYTES = 8 * 1024 * 1024;
const CACHE_DIR = path.join(process.cwd(), "data", "thumbs");
const MAX_FILES = 20000;

const EXT_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

const TYPE_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
};

const memory = new Map<string, { body: Buffer; type: string }>();
const MEMORY_LIMIT = 240;

function keyOf(url: string): string {
  return crypto.createHash("sha256").update(url).digest("hex").slice(0, 40);
}

async function ensureDir() {
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
  } catch {
    /* تجاهل */
  }
}

async function readCache(key: string): Promise<{ body: Buffer; type: string } | null> {
  for (const ext of Object.keys(TYPE_BY_EXT)) {
    try {
      const body = await fs.readFile(path.join(CACHE_DIR, `${key}.${ext}`));
      if (body.byteLength) return { body, type: TYPE_BY_EXT[ext] };
    } catch {
      continue;
    }
  }
  return null;
}

async function writeCache(key: string, body: Buffer, type: string) {
  const ext = EXT_BY_TYPE[type];
  if (!ext) return;
  try {
    await ensureDir();
    const entries = await fs.readdir(CACHE_DIR);
    if (entries.length > MAX_FILES) return;
    await fs.writeFile(path.join(CACHE_DIR, `${key}.${ext}`), body);
  } catch {
    /* تجاهل */
  }
}

function remember(key: string, body: Buffer, type: string) {
  if (memory.size >= MEMORY_LIMIT) {
    const oldest = memory.keys().next().value;
    if (oldest) memory.delete(oldest);
  }
  memory.set(key, { body, type });
}

function respond(body: Buffer, type: string, cached: boolean) {
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": type,
      "Content-Length": String(body.byteLength),
      "Cache-Control": "public, max-age=604800, immutable",
      "X-Content-Type-Options": "nosniff",
      "X-Cache": cached ? "HIT" : "MISS",
    },
  });
}

export async function GET(request: NextRequest) {
  const target = isSafePublicUrl(request.nextUrl.searchParams.get("url") ?? "");
  if (!target) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const key = keyOf(target.toString());

  const hot = memory.get(key);
  if (hot) {
    memory.delete(key);
    memory.set(key, hot);
    return respond(hot.body, hot.type, true);
  }

  const disk = await readCache(key);
  if (disk) {
    remember(key, disk.body, disk.type);
    return respond(disk.body, disk.type, true);
  }

  /* الطلب الأول: يمر عبر نفق جهاز المالك */
  const proxyBase = process.env.MEDIA_PROXY_BASE;
  const dest = proxyBase ? `${proxyBase}?url=${encodeURIComponent(target.toString())}` : target.toString();

  let upstream: Response;
  try {
    upstream = await fetch(dest, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/122 Safari/537.36",
        Accept: "image/avif,image/webp,image/*,*/*;q=0.8",
        Referer: `${target.origin}/`,
      },
      signal: AbortSignal.timeout(20000),
      cache: "no-store",
    });
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 502 });
  }
  if (!upstream.ok) return NextResponse.json({ error: "unavailable" }, { status: 404 });

  const type = (upstream.headers.get("content-type") ?? "").toLowerCase().split(";")[0].trim();
  if (!type.startsWith("image/")) return NextResponse.json({ error: "invalid_type" }, { status: 415 });

  const raw = await upstream.arrayBuffer();
  if (!raw.byteLength || raw.byteLength > MAX_BYTES) return NextResponse.json({ error: "too_large" }, { status: 413 });

  const body = Buffer.from(raw);
  remember(key, body, type);
  await writeCache(key, body, type);
  return respond(body, type, false);
}
