import { NextRequest, NextResponse } from "next/server";
import net from "node:net";
import os from "node:os";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* اكتشاف أجهزة Sawad Movies على الشبكة المحلية.
   يفحص عناوين الشبكات الخاصة بالجهاز على منفذ الموقع ويعيد الأجهزة الحيّة فقط. */

const PORT = Number(process.env.CT_PORT ?? 3000);
const PROBE_TIMEOUT = 400;
const CONCURRENCY = 80;
const CACHE_MS = 10000;

type Found = { ip: string; url: string; name: string; ms: number; self: boolean };

let lastScan: { at: number; data: Found[] } = { at: 0, data: [] };

function subnets(): string[] {
  const out: string[] = [];
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const item of list ?? []) {
      if (item.family !== "IPv4" || item.internal) continue;
      const ip = item.address;
      if (ip.startsWith("127.") || ip.startsWith("169.254.")) continue;
      out.push(ip.split(".").slice(0, 3).join("."));
    }
  }
  return Array.from(new Set(out));
}

function selfIps(): string[] {
  const out: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const item of list ?? []) if (item.family === "IPv4") out.push(item.address);
  }
  return out;
}

function probe(ip: string): Promise<number | null> {
  return new Promise((resolve) => {
    const started = Date.now();
    const socket = new net.Socket();
    let done = false;
    const finish = (value: number | null) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(PROBE_TIMEOUT);
    socket.once("connect", () => finish(Date.now() - started));
    socket.once("timeout", () => finish(null));
    socket.once("error", () => finish(null));
    socket.connect(PORT, ip);
  });
}

async function identify(ip: string): Promise<string | null> {
  try {
    const res = await fetch(`http://${ip}:${PORT}/api/ping`, {
      signal: AbortSignal.timeout(1500),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { app?: string; name?: string };
    if (json.app !== "cinema-time") return null;
    return json.name || "Sawad Movies";
  } catch {
    return null;
  }
}

async function scan(): Promise<Found[]> {
  const nets = subnets();
  const self = selfIps();
  const hosts: string[] = [];
  for (const base of nets) {
    for (let i = 1; i <= 254; i++) hosts.push(`${base}.${i}`);
  }

  const alive: Array<{ ip: string; ms: number }> = [];
  let cursor = 0;
  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (cursor < hosts.length) {
      const ip = hosts[cursor++];
      const ms = await probe(ip);
      if (ms !== null) alive.push({ ip, ms });
    }
  });
  await Promise.all(workers);

  const found: Found[] = [];
  await Promise.all(
    alive.slice(0, 16).map(async ({ ip, ms }) => {
      const name = await identify(ip);
      if (!name) return;
      found.push({ ip, url: `http://${ip}:${PORT}`, name, ms, self: self.includes(ip) });
    }),
  );

  found.sort((a, b) => (b.self ? 1 : 0) - (a.self ? 1 : 0) || a.ms - b.ms);
  return found;
}

export async function GET(request: NextRequest) {
  const force = request.nextUrl.searchParams.get("force") === "1";
  const now = Date.now();
  if (!force && lastScan.data.length && now - lastScan.at < CACHE_MS) {
    return NextResponse.json({
      ok: true,
      cached: true,
      devices: lastScan.data,
      nets: subnets(),
      port: PORT,
    });
  }
  try {
    const devices = await scan();
    lastScan = { at: Date.now(), data: devices };
    return NextResponse.json(
      { ok: true, cached: false, devices, nets: subnets(), port: PORT },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message.slice(0, 80) : "scan_failed",
        devices: lastScan.data,
        nets: subnets(),
        port: PORT,
      },
      { status: 500 },
    );
  }
}
