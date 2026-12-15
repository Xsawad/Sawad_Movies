/* عميل سينمانا — يقرأ من الوسيط الداخلي /api/cinemana فقط. */

export interface CineCategory { ar_title?: string; en_title?: string }

export interface CineRaw {
  nb?: string | number;
  id?: string | number;
  kind?: string;
  ar_title?: string;
  en_title?: string;
  custom_ar_title?: string;
  ar_content?: string;
  en_content?: string;
  year?: string;
  duration?: string;
  filmRating?: string;
  rate?: string;
  seriesRating?: string;
  Likes?: string;
  DisLikes?: string;
  img?: string;
  imgObjUrl?: string;
  imgThumbObjUrl?: string;
  imgMediumThumbObjUrl?: string;
  categories?: CineCategory[];
  arTranslationFile?: string;
  enTranslationFile?: string;
  imdbUrlRef?: string;
  episodeNummer?: string;
  season?: string;
  publishDate?: string;
  isSpecial?: string;
  stars?: unknown;
  [key: string]: unknown;
}

export interface CineItem {
  id: string;
  title: string;
  originalTitle: string;
  story: string;
  poster: string;
  thumb: string;
  year: string;
  duration: number;
  rating: number;         // 0..5
  likes: number;
  dislikes: number;
  categories: string[];
  isSeries: boolean;
  hasArabicSub: boolean;
  hasEnglishSub: boolean;
  imdb: string;
  episodeNumber: string;
}

export interface CineGroup { title: string; content: CineItem[] }
export interface CineFile { resolution: string; container: string; videoUrl: string; name: string }
export interface CineTranslations { ar?: string; en?: string }

const num = (v: unknown, fallback = 0): number => {
  const n = Number(String(v ?? "").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : fallback;
};

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

export function normalizeCine(raw: CineRaw | null | undefined, fallbackKind?: "movie" | "series"): CineItem | null {
  if (!raw) return null;
  const id = str(raw.nb ?? raw.id);
  if (!id) return null;

  const title = str(raw.custom_ar_title) || str(raw.ar_title) || str(raw.en_title) || "";
  const originalTitle = str(raw.en_title) || str(raw.ar_title);
  const categories = Array.isArray(raw.categories)
    ? raw.categories.map((c) => str(c?.ar_title) || str(c?.en_title)).filter(Boolean)
    : [];

  const kind = str(raw.kind);
  const isSeries = kind === "2" || (kind === "" && fallbackKind === "series");

  const ratingRaw = num(raw.filmRating ?? raw.seriesRating ?? raw.rate);
  const rating = ratingRaw > 5 ? Math.round((ratingRaw / 10) * 10) / 10 : ratingRaw;

  return {
    id,
    title,
    originalTitle,
    story: str(raw.ar_content) || str(raw.en_content),
    poster: str(raw.imgObjUrl) || str(raw.imgMediumThumbObjUrl) || str(raw.imgThumbObjUrl) || "",
    thumb: str(raw.imgMediumThumbObjUrl) || str(raw.imgThumbObjUrl) || str(raw.imgObjUrl) || "",
    year: str(raw.year),
    duration: num(raw.duration),
    rating,
    likes: num(raw.Likes),
    dislikes: num(raw.DisLikes),
    categories,
    isSeries,
    hasArabicSub: Boolean(str(raw.arTranslationFile)),
    hasEnglishSub: Boolean(str(raw.enTranslationFile)),
    imdb: str(raw.imdbUrlRef),
    episodeNumber: str(raw.episodeNummer),
  };
}

export function normalizeList(data: unknown, kind?: "movie" | "series"): CineItem[] {
  if (!Array.isArray(data)) return [];
  return data.map((x) => normalizeCine(x as CineRaw, kind)).filter((x): x is CineItem => x !== null);
}

/* ------------------------------- transport -------------------------------- */

const BASE = "/api/cinemana";

export class CineError extends Error {
  kind: "offline" | "empty" | "http";
  constructor(message: string, kind: "offline" | "empty" | "http" = "http") {
    super(message);
    this.name = "CineError";
    this.kind = kind;
  }
}

interface Envelope<T> { ok?: boolean; data?: T; error?: string; message?: string }

async function get<T>(path: string, query?: Record<string, string | number | undefined>, signal?: AbortSignal): Promise<T> {
  const qs = new URLSearchParams();
  if (query) for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== "") qs.set(k, String(v));
  const url = `${BASE}/${path}${qs.toString() ? `?${qs}` : ""}`;

  let res: Response;
  try {
    res = await fetch(url, { signal, headers: { Accept: "application/json" }, cache: "no-store" });
  } catch {
    throw new CineError("تعذّر الاتصال بمكتبة سينمانا. تأكد من تشغيل خدمة المكتبة.", "offline");
  }

  if (!res.ok) {
    if (res.status === 502 || res.status === 504) {
      throw new CineError("خدمة سينمانا غير متصلة الآن. شغّلها بالأمر: npm run cine", "offline");
    }
    throw new CineError("تعذّر إكمال الطلب من خدمة سينمانا.", "http");
  }

  const json = (await res.json()) as Envelope<T>;
  if (json && json.ok === false && json.data === undefined) {
    throw new CineError(json.message || json.error || "استجابة غير صالحة.", "http");
  }
  return (json?.data ?? (json as unknown)) as T;
}

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch {
    throw new CineError("تعذّر الاتصال بمكتبة سينمانا.", "offline");
  }
  if (!res.ok) throw new CineError("تعذّر إكمال الطلب.", "http");
  const json = (await res.json()) as Envelope<T>;
  return (json?.data ?? (json as unknown)) as T;
}

/* ------------------------------- endpoints -------------------------------- */

export async function cineHome(signal?: AbortSignal): Promise<CineGroup[]> {
  const data = await get<{ groups?: Array<{ title?: string; content?: CineRaw[] }> }>("groups/home", { lang: "ar", level: 0 }, signal);
  const groups = Array.isArray(data?.groups) ? data.groups : [];
  return groups
    .map((g) => ({ title: str(g.title) || "مختارات", content: normalizeList(g.content) }))
    .filter((g) => g.content.length > 0);
}

export async function cineLatest(kind: "movie" | "series", page = 1, signal?: AbortSignal): Promise<CineItem[]> {
  const path = kind === "movie" ? "groups/latestMovies" : "groups/latestSeries";
  const data = await get<CineRaw[]>(path, { level: 0, page }, signal);
  return normalizeList(data, kind);
}

export async function cineFeatured(signal?: AbortSignal): Promise<CineItem[]> {
  const data = await get<CineRaw[]>("groups/featured", { level: 0 }, signal);
  return normalizeList(data, "movie");
}

export async function cinePopular(period: "D" | "W" | "M" | "Y" = "M", signal?: AbortSignal): Promise<CineItem[]> {
  const data = await get<CineRaw[]>("groups/popular", { period, level: 0, page: 1 }, signal);
  return normalizeList(data);
}

export async function cineAnimation(kind: "movie" | "series", page = 0, signal?: AbortSignal): Promise<CineItem[]> {
  const data = await get<CineRaw[]>(`groups/animation/${kind === "movie" ? "movies" : "series"}`, { page, level: 0 }, signal);
  return normalizeList(data, kind);
}

export async function cineByCategory(categoryId: string, kind: "movie" | "series", offset = 0, order = "desc", signal?: AbortSignal): Promise<CineItem[]> {
  const data = await get<CineRaw[]>("groups/byCategory", {
    categoryId,
    orderBy: order,
    videoKind: kind === "movie" ? 1 : 2,
    offset,
    level: 0,
  }, signal);
  return normalizeList(data, kind);
}

export async function cineAll(kind: "movie" | "series", page = 1, order = "desc", signal?: AbortSignal): Promise<CineItem[]> {
  const data = await get<CineRaw[]>("groups/allVideos", {
    level: 0,
    videoKind: kind === "movie" ? 1 : 2,
    orderBy: order,
    page,
  }, signal);
  return normalizeList(data, kind);
}

export async function cineSearch(keyword: string, signal?: AbortSignal): Promise<CineItem[]> {
  const data = await get<CineRaw[]>("search/simple", { keyword, level: 0 }, signal);
  return normalizeList(data);
}

export async function cineAdvanced(params: Record<string, string>, signal?: AbortSignal): Promise<CineItem[]> {
  const data = await get<CineRaw[]>("search/advanced", { level: 0, ...params }, signal);
  return normalizeList(data);
}

export async function cineCategories(signal?: AbortSignal): Promise<Array<{ id: string; name: string }>> {
  const data = await get<Array<{ nb?: string; title?: string }>>("category/main", { lang: "ar" }, signal);
  if (!Array.isArray(data)) return [];
  return data.map((c) => ({ id: str(c.nb), name: str(c.title) })).filter((c) => c.id && c.name);
}

export async function cineInfo(id: string, signal?: AbortSignal): Promise<CineRaw | null> {
  const data = await get<CineRaw>(`video/info/${id}`, undefined, signal);
  return data ?? null;
}

export async function cineFiles(id: string, signal?: AbortSignal): Promise<CineFile[]> {
  const data = await get<CineFile[]>(`video/files/${id}`, undefined, signal);
  if (!Array.isArray(data)) return [];
  const order: Record<string, number> = { "2160p": 6, "1080p": 5, "720p": 4, "480p": 3, "360p": 2, "240p": 1 };
  return data
    .filter((f) => f && typeof f.videoUrl === "string" && f.videoUrl.startsWith("http"))
    .sort((a, b) => (order[b.resolution] ?? 0) - (order[a.resolution] ?? 0));
}

export async function cineSeasons(id: string, signal?: AbortSignal): Promise<CineItem[]> {
  const data = await get<CineRaw[]>(`video/seasons/${id}`, { level: 0 }, signal);
  return normalizeList(data, "series");
}

export async function cineSeasonNumbers(id: string, signal?: AbortSignal): Promise<string[]> {
  const data = await get<Array<{ season?: string }>>(`video/seasonNumbers/${id}`, undefined, signal);
  if (!Array.isArray(data)) return [];
  return data.map((s) => str(s.season)).filter(Boolean);
}

export async function cineRelated(id: string, signal?: AbortSignal): Promise<CineItem[]> {
  const data = await get<CineRaw[]>(`video/related/${id}`, { level: 0 }, signal);
  return normalizeList(data);
}

export async function cineTranslations(id: string, signal?: AbortSignal): Promise<CineTranslations> {
  const data = await get<{ arTranslationFilePath?: string; enTranslationFilePath?: string }>(`video/translations/${id}`, undefined, signal);
  return { ar: str(data?.arTranslationFilePath) || undefined, en: str(data?.enTranslationFilePath) || undefined };
}

export async function cineRate(id: string, stars: number): Promise<boolean> {
  try {
    await post("rating/add", { targetType: "Movie", targetId: id, rating: stars });
    return true;
  } catch {
    return false;
  }
}

/* --------------------------------- utils --------------------------------- */

export function thumbUrl(url: string): string {
  if (!url) return "/poster-fallback.svg";
  if (url.startsWith("/")) return url;
  return `/api/thumb?url=${encodeURIComponent(url)}`;
}

export function videoUrl(url: string): string {
  if (!url) return "";
  if (url.startsWith("/")) return url;
  return `/api/video?url=${encodeURIComponent(url)}`;
}

export function subUrl(url: string): string {
  return `/api/subtitle?url=${encodeURIComponent(url)}`;
}

export function runtime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  if (h > 0) return `${h} س ${m} د`;
  return `${m} د`;
}

/* ---------------------------- smart quality ------------------------------ */

const QUALITY_RANK: Record<string, number> = {
  "2160p": 6,
  "1440p": 5.5,
  "1080p": 5,
  "720p": 4,
  "480p": 3,
  "360p": 2,
  "240p": 1,
};

export function qualityScore(resolution: string): number {
  return QUALITY_RANK[(resolution || "").toLowerCase()] ?? 0;
}

/** الجودة الافتراضية = متوسطة (720p إن وُجدت، وإلا الأقرب إليها) — لا الأعلى ولا الأدنى. */
export function pickDefaultQuality(files: CineFile[]): number {
  if (!files.length) return 0;
  const target = QUALITY_RANK["720p"];
  let best = 0;
  let diff = Number.POSITIVE_INFINITY;
  files.forEach((file, i) => {
    const d = Math.abs(qualityScore(file.resolution) - target);
    if (d < diff) {
      diff = d;
      best = i;
    }
  });
  return best;
}

/** أفضل بديل عند فشل جودة: الأقرب في سلّم الجودات، مع تجاهل ما فشل سابقاً. */
export function pickFallbackQuality(files: CineFile[], failed: string[], current: number): number {
  if (!files.length) return -1;
  const currentScore = qualityScore(files[current]?.resolution ?? "") || QUALITY_RANK["720p"];
  const candidates = files
    .map((file, i) => ({
      i,
      distance: Math.abs(qualityScore(file.resolution) - currentScore),
      score: qualityScore(file.resolution),
    }))
    .filter((c) => c.i !== current && !failed.includes(files[c.i].videoUrl))
    .sort((a, b) => a.distance - b.distance || b.score - a.score);
  return candidates.length ? candidates[0].i : -1;
}
