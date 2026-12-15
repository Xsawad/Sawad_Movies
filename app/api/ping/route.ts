import { NextResponse } from "next/server";
import os from "node:os";

export const dynamic = "force-dynamic";

/** تعريف سريع: يخبر الأجهزة الأخرى أن هذا الخادم Sawad Movies. */
export function GET() {
  return NextResponse.json(
    { app: "cinema-time", name: "Sawad Movies", host: os.hostname(), time: Date.now() },
    {
      headers: {
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
      },
    },
  );
}
