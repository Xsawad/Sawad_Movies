/* Server-only helpers that read the verified live API directly (server components + metadata). */

import { parseSeriesDetail } from "./api-client";
import type { SeriesDetail } from "./types";

const API_BASE_URL = (process.env.API_BASE_URL ?? "http://198.84.104.25:2005").replace(/\/$/, "");
const BASE_PREFIX = "/api/iraq-golden";

export async function serverGetDetail(id: string): Promise<SeriesDetail | null> {
  const qs = new URLSearchParams({ id });
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${BASE_PREFIX}/hackers-iq/api/detail?${qs.toString()}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(30000),
      cache: "no-store",
    });
  } catch { return null; }
  if (!response.ok) return null;
  let data: unknown;
  try { data = await response.json(); } catch { return null; }
  return parseSeriesDetail(data);
}
