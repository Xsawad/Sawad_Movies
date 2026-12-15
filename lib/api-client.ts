/* Centralized Sawad Movies API client. All browser calls go through /api/cinema. */

import type {
  Category,
  MediaMeta,
  MediaPost,
  PostsQuery,
  PostsResponse,
  Season,
  SeriesDetail,
  StreamInfo,
} from "./types";

export type ApiErrorKind = "network" | "timeout" | "http" | "invalid" | "aborted";

export class ApiError extends Error {
  kind: ApiErrorKind;
  status?: number;

  constructor(message: string, kind: ApiErrorKind = "network", status?: number) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof ApiError && error.kind === "aborted") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

/* ------------------------------- validation ------------------------------- */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function asString(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function asNumber(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function asBoolean(value: unknown): boolean {
  return value === true || value === "true";
}

function asMeta(value: unknown): MediaMeta {
  if (!isRecord(value)) return {};
  return { ...value } as MediaMeta;
}

export function parseMediaPost(value: unknown): MediaPost | null {
  if (!isRecord(value)) return null;
  const id = asString(value.id ?? value.realid);
  if (!id) return null;
  const realid = asString(value.realid ?? value.id);
  return {
    id,
    realid: realid || id,
    title: asString(value.title),
    thumbnail: asString(value.thumbnail),
    year: asString(value.year),
    is_series: asBoolean(value.is_series),
    series_slug: asString(value.series_slug),
    season_slug: asString(value.season_slug),
    story: asString(value.story),
    meta: asMeta(value.meta),
    season_label: asString(value.season_label) || undefined,
  };
}

export function parsePostsResponse(value: unknown): PostsResponse | null {
  if (!isRecord(value)) return null;
  if (!Array.isArray(value.posts)) return null;
  const posts = value.posts
    .map((p) => parseMediaPost(p))
    .filter((p): p is MediaPost => p !== null);
  return {
    posts,
    total: asNumber(value.total, posts.length),
    total_pages: Math.max(1, asNumber(value.total_pages, 1)),
    page: Math.max(1, asNumber(value.page, 1)),
  };
}

export function parseCategories(value: unknown): Category[] {
  if (!Array.isArray(value)) return [];
  const out: Category[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const name = asString(item.name ?? item.label ?? item.title);
    const slug = asString(item.slug ?? item.url ?? item.id);
    if (!name && !slug) continue;
    out.push({ name: name || slug, slug });
  }
  return out;
}

export function parseSeasons(value: unknown): Season[] {
  if (!Array.isArray(value)) return [];
  const out: Season[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const slug = asString(item.slug ?? item.season_slug);
    const name = asString(item.name ?? item.title ?? slug);
    if (!slug && !name) continue;
    out.push({
      slug,
      name: name || slug,
      parent: asString(item.parent) || undefined,
      season_slug: asString(item.season_slug) || undefined,
      title: asString(item.title) || undefined,
    });
  }
  return out;
}

export function parseSeriesDetail(value: unknown): SeriesDetail | null {
  if (!isRecord(value)) return null;
  return {
    post: parseMediaPost(value.post),
    seasons: parseSeasons(value.seasons),
  };
}

export function parseEpisodes(value: unknown): MediaPost[] {
  if (!Array.isArray(value)) return [];
  return value.map((p) => parseMediaPost(p)).filter((p): p is MediaPost => p !== null);
}

export function parseStream(value: unknown): StreamInfo | null {
  if (!isRecord(value)) return null;
  return {
    url: asString(value.url),
    is_premium: asBoolean(value.is_premium),
    free_player_type: asString(value.free_player_type),
    user_agent: asString(value.user_agent),
  };
}

/* ------------------------------ request layer ----------------------------- */

export type QueryValue = string | number | boolean | null | undefined;

export interface RequestOptions {
  query?: Record<string, QueryValue>;
  signal?: AbortSignal;
  timeoutMs?: number;
  retries?: number;
}

export function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const qs = new URLSearchParams();
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === "") continue;
      qs.set(key, String(value));
    }
  }
  const search = qs.toString();
  return `/api/cinema/${path.replace(/^\//, "")}${search ? `?${search}` : ""}`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function apiFetch<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
  const { query, signal, timeoutMs = 20000, retries = 1 } = options;
  const url = buildUrl(path, query);

  let attempt = 0;
  for (;;) {
    if (signal?.aborted) throw new ApiError("Request cancelled.", "aborted");

    const controller = new AbortController();
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const onAbort = () => controller.abort();
    signal?.addEventListener("abort", onAbort, { once: true });

    try {
      let response: Response;
      try {
        response = await fetch(url, {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
      } catch {
        if (signal?.aborted) throw new ApiError("Request cancelled.", "aborted");
        if (timedOut) throw new ApiError("The request timed out. Please try again.", "timeout");
        throw new ApiError("Connection unavailable. Please check your connection and try again.", "network");
      }

      let rawBody: string;
      try {
        rawBody = await response.text();
      } catch {
        throw new ApiError("The service response could not be read.", "network");
      }

      let data: unknown;
      try {
        data = rawBody ? JSON.parse(rawBody) : null;
      } catch {
        throw new ApiError("The service returned an invalid response.", "invalid", response.status);
      }

      if (!response.ok) {
        let message = "The cinema service could not complete this request.";
        if (isRecord(data) && typeof data.error === "string" && data.error.trim()) {
          message = data.error;
        } else if (response.status === 404) message = "This title or section could not be found.";
        else if (response.status === 429) message = "The service is busy. Please try again shortly.";
        else if (response.status >= 500) message = "The service is temporarily unavailable.";
        throw new ApiError(message, "http", response.status);
      }

      return data as T;
    } catch (error) {
      if (error instanceof ApiError) {
        const retryable =
          error.kind === "network" ||
          error.kind === "timeout" ||
          (error.kind === "http" && (error.status ?? 0) >= 500);
        if (retryable && attempt < retries && !signal?.aborted) {
          attempt += 1;
          clearTimeout(timeout);
          signal?.removeEventListener("abort", onAbort);
          await sleep(400 * attempt);
          continue;
        }
        throw error;
      }
      throw new ApiError("Something went wrong. Please try again.", "network");
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", onAbort);
    }
  }
}

/* ----------------------------- typed endpoints ---------------------------- */

export async function getCategories(signal?: AbortSignal): Promise<Category[]> {
  const data = await apiFetch("hackers-iq/api/categories", { signal, timeoutMs: 20000 });
  return parseCategories(data);
}

export async function getPosts(query: PostsQuery = {}, signal?: AbortSignal): Promise<PostsResponse> {
  const hasFilter = Boolean(query.search?.trim() || query.category?.trim());
  const data = await apiFetch("hackers-iq/api/posts", {
    query: {
      page: query.page ?? 1,
      type: query.type ?? "all",
      category: query.category?.trim(),
      search: query.search?.trim(),
    },
    signal,
    timeoutMs: 45000,
    retries: hasFilter ? 0 : 1,
  });
  const parsed = parsePostsResponse(data);
  if (!parsed) throw new ApiError("The service returned an invalid response.", "invalid");
  return parsed;
}

export async function getDetail(id: string, signal?: AbortSignal): Promise<SeriesDetail> {
  const data = await apiFetch("hackers-iq/api/detail", { query: { id }, signal, timeoutMs: 30000 });
  const parsed = parseSeriesDetail(data);
  if (!parsed) throw new ApiError("The service returned an invalid response.", "invalid");
  return parsed;
}

export async function getEpisodes(seasonSlug: string, signal?: AbortSignal): Promise<MediaPost[]> {
  const data = await apiFetch("hackers-iq/api/episodes", {
    query: { season_slug: seasonSlug },
    signal,
    timeoutMs: 45000,
  });
  return parseEpisodes(data);
}

export async function getAllSeasonsEpisodes(seriesSlug: string, signal?: AbortSignal): Promise<MediaPost[]> {
  const data = await apiFetch("hackers-iq/api/all-seasons-episodes", {
    query: { series_slug: seriesSlug },
    signal,
    timeoutMs: 60000,
  });
  return parseEpisodes(data);
}

export async function getStream(realid: string, signal?: AbortSignal): Promise<StreamInfo> {
  const data = await apiFetch("hackers-iq/api/stream", { query: { realid }, signal, timeoutMs: 30000, retries: 0 });
  const parsed = parseStream(data);
  if (!parsed) throw new ApiError("The service returned an invalid response.", "invalid");
  return parsed;
}

export async function getSeriesEpisodesSafe(seriesSlug: string, seasonSlug: string, signal?: AbortSignal): Promise<MediaPost[]> {
  if (!seriesSlug) return [];
  const all = await getAllSeasonsEpisodes(seriesSlug, signal);
  if (all.length > 0) return all;
  if (seasonSlug) return getEpisodes(seasonSlug, signal);
  return [];
}
