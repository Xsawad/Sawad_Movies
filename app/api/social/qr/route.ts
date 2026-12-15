import { NextRequest, NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const run = promisify(execFile);

/** باركود PNG محلي (بلا إنترنت ولا خدمة خارجية). */
export async function GET(request: NextRequest) {
  const text = (request.nextUrl.searchParams.get("text") ?? "").slice(0, 500);
  if (!text) return new NextResponse("missing text", { status: 400 });

  const script = `import sys, io, qrcode
from qrcode.constants import ERROR_CORRECT_M
qr = qrcode.QRCode(version=None, error_correction=ERROR_CORRECT_M, box_size=10, border=3)
qr.add_data(sys.argv[1]); qr.make(fit=True)
img = qr.make_image(fill_color="#0b0b0d", back_color="#ffffff")
buf = io.BytesIO(); img.save(buf, format="PNG")
sys.stdout.buffer.write(buf.getvalue())`;

  try {
    const { stdout } = await run("python3", ["-c", script, text], { encoding: "buffer", maxBuffer: 4 * 1024 * 1024 });
    return new NextResponse(new Uint8Array(stdout as unknown as Buffer), {
      headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=3600" },
    });
  } catch {
    return new NextResponse("qr_failed", { status: 500 });
  }
}
