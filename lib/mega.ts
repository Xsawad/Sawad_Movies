/* مصادر مكتبات إضافية (مجانية وبلا مفاتيح): TVMaze للمسلسلات، AniList للأنمي.
   كل الاستدعاءات تمرّ عبر /api/mega (وسيط داخلي) لتفادي CORS وCSP. */

export type MegaKind = "series" | "anime";

export interface MegaItem {
  uid: string;
  source: "tvmaze" | "anilist";
  sourceId: string;
  title: string;
  originalTitle: string;
  poster: string;
  banner: string;
  story: string;
  year: string;
  rating: number;
  genres: string[];
  episodes: number;
  kind: MegaKind;
  trailer: string;
  status: string;
  language: string;
}

interface Envelope<T> {
  ok?: boolean;
  data?: T;
  error?: string;
}

const BASE = "/api/mega";

async function call<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${BASE}/${path}`, { signal, headers: { Accept: "application/json" }, cache: "no-store" });
  if (!res.ok) throw new Error("mega_unavailable");
  const json = (await res.json()) as Envelope<T>;
  if (json?.ok === false) throw new Error(json.error || "mega_error");
  return (json?.data ?? (json as unknown)) as T;
}

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const numOf = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

interface TvShow {
  id?: number;
  name?: string;
  language?: string;
  status?: string;
  genres?: string[];
  premiered?: string;
  summary?: string;
  image?: { original?: string; medium?: string };
  rating?: { average?: number | null };
  runtime?: number | null;
}

function stripHtml(value: string): string {
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeShow(raw: TvShow | null | undefined): MegaItem | null {
  if (!raw?.id || !raw?.name) return null;
  return {
    uid: `tvmaze-${raw.id}`,
    source: "tvmaze",
    sourceId: String(raw.id),
    title: text(raw.name),
    originalTitle: text(raw.name),
    poster: text(raw.image?.original) || text(raw.image?.medium),
    banner: text(raw.image?.original),
    story: stripHtml(text(raw.summary)).slice(0, 420),
    year: text(raw.premiered).slice(0, 4),
    rating: numOf(raw.rating?.average),
    genres: Array.isArray(raw.genres) ? raw.genres : [],
    episodes: 0,
    kind: "series",
    trailer: "",
    status: text(raw.status),
    language: text(raw.language),
  };
}

export async function tvShows(page = 0, signal?: AbortSignal): Promise<MegaItem[]> {
  const list = await call<TvShow[]>(`tvmaze/shows?page=${page}`, signal);
  if (!Array.isArray(list)) return [];
  return list.map(normalizeShow).filter((x): x is MegaItem => x !== null);
}

export async function tvSearch(term: string, signal?: AbortSignal): Promise<MegaItem[]> {
  const list = await call<Array<{ show?: TvShow }>>(`tvmaze/search?q=${encodeURIComponent(term)}`, signal);
  if (!Array.isArray(list)) return [];
  return list.map((row) => normalizeShow(row?.show)).filter((x): x is MegaItem => x !== null);
}

interface AniMedia {
  id?: number;
  title?: { romaji?: string; english?: string; native?: string };
  coverImage?: { extraLarge?: string; large?: string };
  bannerImage?: string;
  averageScore?: number;
  description?: string;
  genres?: string[];
  seasonYear?: number;
  episodes?: number;
  format?: string;
  status?: string;
  trailer?: { id?: string; site?: string };
}

const ANI_FIELDS = `id title { romaji english native } coverImage { extraLarge large } bannerImage averageScore description(asHtml: false) genres seasonYear episodes format status trailer { id site }`;

export function normalizeAnime(raw: AniMedia | null | undefined): MegaItem | null {
  if (!raw?.id) return null;
  const title = text(raw.title?.english) || text(raw.title?.romaji) || text(raw.title?.native);
  if (!title) return null;
  const trailerId = text(raw.trailer?.id);
  return {
    uid: `anilist-${raw.id}`,
    source: "anilist",
    sourceId: String(raw.id),
    title,
    originalTitle: text(raw.title?.romaji) || title,
    poster: text(raw.coverImage?.extraLarge) || text(raw.coverImage?.large),
    banner: text(raw.bannerImage),
    story: text(raw.description).replace(/<[^>]+>/g, " ").slice(0, 420),
    year: raw.seasonYear ? String(raw.seasonYear) : "",
    rating: numOf(raw.averageScore) / 10,
    genres: Array.isArray(raw.genres) ? raw.genres : [],
    episodes: numOf(raw.episodes),
    kind: "anime",
    trailer: trailerId && text(raw.trailer?.site) === "youtube" ? `https://www.youtube.com/watch?v=${trailerId}` : "",
    status: text(raw.status),
    language: "日本語",
  };
}

async function anilistMedia(sort: string, page: number, signal?: AbortSignal, search?: string): Promise<MegaItem[]> {
  const term = search ? `, search: ${JSON.stringify(search)}` : "";
  const query = `{ Page(page: ${page}, perPage: 24) { media(type: ANIME, sort: ${sort}, isAdult: false${term}) { ${ANI_FIELDS} } } }`;
  const data = await call<{ Page?: { media?: AniMedia[] } }>(`anilist?q=${encodeURIComponent(query)}`, signal);
  const list = data?.Page?.media ?? [];
  return list.map(normalizeAnime).filter((x): x is MegaItem => x !== null);
}

export const aniTrending = (page = 1, signal?: AbortSignal) => anilistMedia("TRENDING_DESC", page, signal);
export const aniTop = (page = 1, signal?: AbortSignal) => anilistMedia("SCORE_DESC", page, signal);
export const aniSearch = (term: string, page = 1, signal?: AbortSignal) => anilistMedia("SEARCH_MATCH", page, signal, term);

export async function tvShow(id: string, signal?: AbortSignal): Promise<MegaItem | null> {
  const raw = await call<TvShow>(`tvmaze/show?id=${encodeURIComponent(id)}`, signal);
  return normalizeShow(raw);
}

export async function aniById(id: string, signal?: AbortSignal): Promise<MegaItem | null> {
  const raw = await call<AniMedia>(`anilist/id?id=${encodeURIComponent(id)}`, signal);
  return normalizeAnime(raw);
}

export function megaPoster(url: string): string {
  if (!url) return "/poster-fallback.svg";
  return `/api/thumb?url=${encodeURIComponent(url)}`;
}
