import { NextRequest, NextResponse } from "next/server";

/* Secure server-side proxy for the verified GET-only CinemaTime (hackers-iq) API.
   Solves cross-origin + mixed-content without disabling browser security. */

const API_BASE_URL = (process.env.API_BASE_URL ?? "http://198.84.104.25:2005").replace(/\/$/, "");
const BASE_PREFIX = "/api/iraq-golden";
const SERVICE = "hackers-iq";

const ALLOWED_ENDPOINTS = new Set([
  "api/categories",
  "api/posts",
  "api/detail",
  "api/episodes",
  "api/all-seasons-episodes",
  "api/stream",
  "api/bulk-streams",
]);

function json(code: number, body: { error: string }) {
  return NextResponse.json(body, { status: code, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  if (!path || path.length === 0) return json(404, { error: "Not found." });

  const [service, ...rest] = path;
  if (service !== SERVICE) return json(404, { error: "Not found." });
  const endpoint = rest.join("/");
  if (!ALLOWED_ENDPOINTS.has(endpoint)) return json(404, { error: "Not found." });

  // forward only safe query parameters; never forward arbitrary headers/credentials
  const upstream = new URL(`${API_BASE_URL}${BASE_PREFIX}/${SERVICE}/${endpoint}`);
  for (const [key, value] of request.nextUrl.searchParams.entries()) upstream.searchParams.append(key, value);

  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetch(upstream, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(45000)]),
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") return json(504, { error: "The request timed out. Please try again." });
    if (request.signal.aborted) return json(499, { error: "Request cancelled." });
    console.error("[cinema-api] upstream request failed", error instanceof Error ? error.message : "unknown");
    return json(502, { error: "Connection unavailable. Please try again." });
  }

  let rawBody: string;
  try { rawBody = await upstreamResponse.text(); } catch { return json(502, { error: "The service response could not be read." }); }

  let body: unknown;
  try { body = rawBody ? JSON.parse(rawBody) : null; } catch { return json(502, { error: "The service returned an invalid response." }); }

  if (!upstreamResponse.ok) {
    const status = upstreamResponse.status >= 500 ? 503 : upstreamResponse.status === 404 ? 404 : 502;
    let message = "The cinema service could not complete this request.";
    if (upstreamResponse.status === 429) message = "The service is busy. Please try again shortly.";
    else if (upstreamResponse.status === 404) message = "This title or section could not be found.";
    else if (upstreamResponse.status >= 500) message = "The service is temporarily unavailable.";
    return json(status, { error: message });
  }

  // Backend may embed `{error}` payloads; surface only safe generated messages.
  if (typeof body === "object" && body !== null && "error" in body) {
    const err = (body as { error?: unknown }).error;
    if (typeof err === "string" && err.trim()) return json(502, { error: "The service is temporarily unavailable." });
  }

  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
