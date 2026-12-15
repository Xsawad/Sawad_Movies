"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CalendarDays, Search as SearchIcon, SlidersHorizontal, X } from "lucide-react";
import { MediaCard, MediaGridSkeleton } from "./MediaCard";
import { Spinner } from "./Spinner";
import { CineCard } from "@/components/cine/CineCard";
import {
  cineAll,
  cineByCategory,
  cineCategories,
  cineLatest,
  cineSearch,
  type CineItem,
} from "@/lib/cinemana";
import { EmptyState } from "./EmptyState";
import { ErrorState } from "./ErrorState";
import { getCategories, getPosts } from "@/lib/api-client";
import type { Category, MediaPost, MediaType } from "@/lib/types";
import { cn } from "@/lib/utils";

interface BrowseProps {
  title?: string;
  description?: string;
  forcedType?: Exclude<MediaType, "all">;
  hideSearch?: boolean;
  /** search = يظهر صندوق البحث، type = صفحة نوع (أفلام/مسلسلات) بلا بحث */
  mode?: "search" | "type";
}

type SortKey = "new" | "old" | "rating";

const SORTS: Array<{ key: SortKey; label: string }> = [
  { key: "new", label: "الأحدث" },
  { key: "old", label: "الأقدم" },
  { key: "rating", label: "الأعلى تقييماً" },
];

/** كل السنوات من 2026 نزولاً إلى 1950. */
const YEARS = Array.from({ length: 2026 - 1950 + 1 }, (_, i) => String(2026 - i));

const yearOf = (value: unknown): number => {
  const match = String(value ?? "").match(/(19|20)\d{2}/);
  return match ? Number(match[0]) : 0;
};

const titleKey = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[ًٌٍَُِّْـ]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .trim();

interface Entry {
  key: string;
  kind: "hq" | "cine";
  year: number;
  rating: number;
  post?: MediaPost;
  item?: CineItem;
}

function Chip({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors",
        active
          ? "border-brand bg-brand text-white shadow-brand"
          : "border-line bg-white/[0.03] text-fg-muted hover:border-white/30 hover:text-white",
      )}
    >
      {children}
    </button>
  );
}

export function Browse({
  title = "تصفّح المكتبة",
  description = "كل الأفلام والمسلسلات في مكان واحد. صفِّ النتائج حسب النوع أو التصنيف أو السنة أو ابحث بالاسم.",
  forcedType,
  hideSearch = false,
  mode,
}: BrowseProps) {
  const params = useSearchParams();
  const kind: Exclude<MediaType, "all"> | null = forcedType ?? null;
  const searchMode = mode ? mode === "search" : !forcedType && !hideSearch;

  const [type, setType] = useState<MediaType>(forcedType ?? ((params.get("type") as MediaType) || "all"));
  const [category, setCategory] = useState(params.get("category") ?? "");
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [searchInput, setSearchInput] = useState(params.get("q") ?? "");
  const [sort, setSort] = useState<SortKey>("new");
  const [year, setYear] = useState("");

  const [categories, setCategories] = useState<Category[]>([]);
  const [cineCats, setCineCats] = useState<Array<{ id: string; name: string }>>([]);

  const [items, setItems] = useState<MediaPost[]>([]);
  const [cine, setCine] = useState<CineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [visible, setVisible] = useState(60);
  const cinePage = useRef(4);
  const sitePage = useRef(1);

  useEffect(() => {
    const controller = new AbortController();
    getCategories(controller.signal).then(setCategories).catch(() => {});
    cineCategories(controller.signal).then(setCineCats).catch(() => {});
    return () => controller.abort();
  }, []);

  const categoryOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ name: string; key: string }> = [];
    for (const cat of categories) {
      const name = cat.name.trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      list.push({ name, key: `site-${cat.slug}` });
    }
    for (const cat of cineCats) {
      const name = cat.name.trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      list.push({ name, key: `cine-${cat.id}` });
    }
    return list;
  }, [categories, cineCats]);

  useEffect(() => {
    if (!searchMode) return;
    const t = setTimeout(() => setQuery(searchInput.trim()), 450);
    return () => clearTimeout(t);
  }, [searchInput, searchMode]);

  /* ---------------------------- مكتبة الموقع ---------------------------- */
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError(null);
    setItems([]);
    setVisible(60);
    sitePage.current = 1;

    getPosts(
      { type: forcedType ?? type, category: query ? undefined : category || undefined, search: query || undefined, page: 1 },
      controller.signal,
    )
      .then((res) => {
        if (!active) return;
        setItems(res.posts);
      })
      .catch(() => {
        /* المكتبة الرئيسية غير متاحة الآن — نُكمل بمكتبة سينمانا بلا أي رسالة خطأ */
        if (active) setItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [type, forcedType, category, query, reloadKey]);

  /* --------------------------- مكتبة سينمانا ---------------------------- */
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setCine([]);
    cinePage.current = 4;

    const target = kind ?? (type === "series" ? "series" : type === "movie" ? "movie" : null);

    (async () => {
      try {
        let list: CineItem[] = [];
        if (query) {
          list = await cineSearch(query, controller.signal);
        } else if (category) {
          const match = cineCats.find(
            (c) => c.name === category || category.includes(c.name) || c.name.includes(category),
          );
          if (match) {
            list = await cineByCategory(
              match.id,
              target ?? "movie",
              0,
              sort === "old" ? "asc" : "desc",
              controller.signal,
            );
          }
        } else if (!target) {
          const [movies, series] = await Promise.allSettled([
            cineLatest("movie", 1, controller.signal),
            cineLatest("series", 1, controller.signal),
          ]);
          list = [
            ...(movies.status === "fulfilled" ? movies.value : []),
            ...(series.status === "fulfilled" ? series.value : []),
          ];
        } else {
          const order = sort === "old" ? "asc" : "desc";
          const batches = await Promise.allSettled(
            [1, 2, 3, 4].map((page) => cineAll(target, page, order, controller.signal)),
          );
          list = batches.flatMap((batch) => (batch.status === "fulfilled" ? batch.value : []));
        }
        if (active) setCine(list);
      } catch {
        /* تجاهل — نعرض ما توفّر */
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [kind, type, category, query, sort, reloadKey, cineCats]);

  /* ------------------------------ التجميع ------------------------------ */
  const combined = useMemo(() => {
    const seen = new Set<string>();
    const all: Entry[] = [];

    for (const item of cine) {
      if (!item.title || !item.poster) continue;
      const key = titleKey(item.title);
      if (seen.has(key)) continue;
      seen.add(key);
      all.push({
        key: `cine-${item.id}`,
        kind: "cine",
        year: yearOf(item.year),
        rating: item.rating || 0,
        item,
      });
    }

    for (const post of items) {
      if (!post.title) continue;
      const key = titleKey(post.title);
      if (seen.has(key)) continue;
      seen.add(key);
      all.push({
        key: `hq-${post.id}`,
        kind: "hq",
        year: yearOf(post.year),
        rating: Number(String(post.meta?.imdbRating ?? "").replace(/[^\d.]/g, "")) || 0,
        post,
      });
    }

    let list = all;
    if (year) list = list.filter((entry) => entry.year === Number(year));

    if (sort === "rating") list.sort((a, b) => b.rating - a.rating);
    else if (sort === "old") list.sort((a, b) => (a.year || 9999) - (b.year || 9999));
    else list.sort((a, b) => (b.year || 0) - (a.year || 0));

    return list;
  }, [items, cine, sort, year]);

  const availableYears = useMemo(() => {
    const found = new Set<number>();
    for (const entry of [...combined]) if (entry.year) found.add(entry.year);
    for (const item of cine) if (yearOf(item.year)) found.add(yearOf(item.year));
    for (const post of items) if (yearOf(post.year)) found.add(yearOf(post.year));
    return [...found].sort((a, b) => b - a);
  }, [combined, cine, items]);

  const yearList = year && !availableYears.includes(Number(year)) ? [Number(year), ...availableYears] : availableYears;

  async function loadMore() {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const target = kind ?? (type === "series" ? "series" : type === "movie" ? "movie" : null);
      if (target && !query && !category) {
        const nextCine = await cineAll(target, cinePage.current + 1, sort === "old" ? "asc" : "desc");
        cinePage.current += 1;
        setCine((prev) => {
          const seen = new Set(prev.map((item) => item.id));
          return [...prev, ...nextCine.filter((item) => !seen.has(item.id))];
        });
      }
      const nextSite = sitePage.current + 1;
      const res = await getPosts({
        type: forcedType ?? type,
        category: query ? undefined : category || undefined,
        search: query || undefined,
        page: nextSite,
      });
      sitePage.current = nextSite;
      setItems((prev) => {
        const seen = new Set(prev.map((post) => post.id));
        return [...prev, ...res.posts.filter((post) => !seen.has(post.id))];
      });
      setVisible((value) => value + 60);
    } catch {
      /* تجاهل */
    } finally {
      setLoadingMore(false);
    }
  }

  const activeFilters = Boolean(query || category || year || sort !== "new" || (type !== "all" && !forcedType));
  const resetFilters = () => {
    setQuery("");
    setSearchInput("");
    setCategory("");
    setYear("");
    setSort("new");
    if (!forcedType) setType("all");
  };

  return (
    <div className="rail pb-16 pt-28">
      <header className="mb-7 max-w-3xl">
        <p className="eyebrow mb-3 text-brand">Sawad Movies</p>
        <h1 className="display text-3xl font-black text-white sm:text-4xl">{title}</h1>
        {description ? <p className="mt-3 text-sm leading-relaxed text-fg-dim sm:text-base">{description}</p> : null}
      </header>

      <div className="mb-8 rounded-2xl border border-line bg-surface/60 p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-fg-muted">
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            {searchMode ? "ابحث وصفِّ النتائج" : "صفِّ النتائج"}
          </div>
          {activeFilters ? (
            <button type="button" onClick={resetFilters} className="text-xs font-semibold text-fg-muted transition-colors hover:text-white">
              مسح الفلاتر
            </button>
          ) : null}
        </div>

        <div className={cn("grid gap-3", searchMode ? "lg:grid-cols-[1fr_170px_190px]" : "sm:grid-cols-2 lg:grid-cols-[220px_1fr]")}>
          {searchMode ? (
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute end-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="ابحث باسم الفيلم أو المسلسل…"
                className="input !pe-10"
                aria-label="بحث"
              />
              {searchInput ? (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  className="absolute start-2 top-1/2 -translate-y-1/2 rounded p-1 text-fg-muted hover:text-white"
                  aria-label="مسح البحث"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          ) : null}

          {!forcedType ? (
            <label className="block">
              <span className="sr-only">النوع</span>
              <select className="input" value={type} onChange={(e) => setType(e.target.value as MediaType)} aria-label="النوع">
                <option value="all">كل الأنواع</option>
                <option value="movie">أفلام</option>
                <option value="series">مسلسلات</option>
              </select>
            </label>
          ) : null}

          <label className="block">
            <span className="sr-only">التصنيف</span>
            <select
              className="input"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="التصنيف"
              disabled={Boolean(query)}
            >
              <option value="">كل التصنيفات</option>
              {categoryOptions.map((cat) => (
                <option key={cat.key} value={cat.name}>
                  {cat.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="sr-only">السنة</span>
            <div className="relative">
              <CalendarDays className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
              <select className="input appearance-none !pe-9" value={year} onChange={(e) => setYear(e.target.value)} aria-label="السنة">
                <option value="">كل السنوات</option>
                {yearList.map((value) => (
                  <option key={value} value={String(value)}>
                    {value}
                  </option>
                ))}
              </select>
            </div>
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="me-1 text-xs font-bold text-fg-muted">الترتيب:</span>
          {SORTS.map((option) => (
            <Chip key={option.key} active={sort === option.key} onClick={() => setSort(option.key)}>
              {option.label}
            </Chip>
          ))}
        </div>
      </div>

      <div aria-live="polite" aria-busy={loading}>
        {loading && !cine.length ? (
          <MediaGridSkeleton count={21} />
        ) : error && !combined.length ? (
          <ErrorState title="تعذّر تحميل المحتوى" message={error} onRetry={() => setReloadKey((k) => k + 1)} />
        ) : combined.length === 0 ? (
          <EmptyState
            title={query ? "لا توجد نتائج" : year ? `لا يوجد محتوى لسنة ${year}` : "لا يوجد محتوى هنا"}
            description={
              query
                ? `لم نجد شيئاً يطابق «${query}». جرّب كلمة أخرى.`
                : year
                  ? "جرّب سنة أخرى أو اختر «كل السنوات»."
                  : "لم تُرجع المكتبة أي عناصر لهذا الاختيار."
            }
            action={
              activeFilters ? (
                <button type="button" className="btn btn-outline btn-sm" onClick={resetFilters}>
                  مسح الفلاتر
                </button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-fg-dim">
                <span className="font-bold text-white">{combined.length.toLocaleString("ar-IQ")}</span> نتيجة
                <span className="text-fg-muted"> · معروض {Math.min(visible, combined.length)}</span>
              </p>
              <p className="text-xs text-fg-muted">
                {sort === "new" ? "الأحدث أولاً" : sort === "old" ? "الأقدم أولاً" : "الأعلى تقييماً أولاً"}
                {year ? ` · سنة ${year}` : ""}
                {category ? ` · ${category}` : ""}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
              {combined.slice(0, visible).map((entry) =>
                entry.kind === "hq" && entry.post ? (
                  <MediaCard key={entry.key} post={entry.post} />
                ) : entry.item ? (
                  <CineCard key={entry.key} item={entry.item} />
                ) : null,
              )}
            </div>

            {visible < combined.length || !query ? (
              <div className="mt-10 text-center">
                <button type="button" onClick={loadMore} disabled={loadingMore} className="btn btn-outline btn-lg">
                  {loadingMore ? <Spinner size={18} /> : "عرض المزيد"}
                </button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

export function BrowseFallback() {
  return (
    <div className="rail pb-16 pt-28">
      <MediaGridSkeleton count={18} />
    </div>
  );
}

export function BackToBrowse() {
  return (
    <Link href="/browse" className="text-sm text-fg-muted hover:text-white">
      رجوع
    </Link>
  );
}
