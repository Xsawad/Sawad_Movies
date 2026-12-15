"use client";

import { useEffect, useState } from "react";
import { Spinner } from "@/components/Spinner";
import { useSearchParams } from "next/navigation";
import { SlidersHorizontal, Search as SearchIcon, X } from "lucide-react";
import { CineGrid, CineGridSkeleton } from "./CineCard";
import {
  CineError,
  cineAdvanced,
  cineAll,
  cineByCategory,
  cineCategories,
  cineLatest,
  cineSearch,
  type CineItem,
} from "@/lib/cinemana";

const SORTS = [
  { value: "desc", label: "الأحدث" },
  { value: "rating_desc", label: "الأعلى تقييماً" },
  { value: "views_desc", label: "الأكثر مشاهدة" },
  { value: "title_asc", label: "أبجدي" },
];

export function CineCatalog({ initialKind }: { initialKind?: "movie" | "series" }) {
  const params = useSearchParams();
  const [kind, setKind] = useState<"movie" | "series">(initialKind ?? ((params.get("kind") as "movie" | "series") || "movie"));
  const [categoryId, setCategoryId] = useState(params.get("cat") ?? "");
  const [sort, setSort] = useState("desc");
  const [year, setYear] = useState("");
  const [input, setInput] = useState(params.get("q") ?? "");
  const [query, setQuery] = useState(params.get("q") ?? "");

  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [items, setItems] = useState<CineItem[]>([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<{ msg: string; offline: boolean } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    cineCategories(controller.signal).then(setCategories).catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setQuery(input.trim()), 500);
    return () => clearTimeout(t);
  }, [input]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setItems([]);
    setPage(1);
    setDone(false);

    const load = async () => {
      if (query) return cineAdvanced({ videoTitle: query, ...(year ? { year } : {}), ...(categoryId ? { category_id: categoryId } : {}), sort });
      if (categoryId) return cineByCategory(categoryId, kind, 0, sort);
      return cineLatest(kind, 1);
    };

    load()
      .then((list) => {
        if (!active) return;
        setItems(list);
        setDone(list.length < 20);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError({ msg: err instanceof Error ? err.message : "تعذّر تحميل المكتبة.", offline: err instanceof CineError && err.kind === "offline" });
        setLoading(false);
      });

    return () => { active = false; };
  }, [kind, categoryId, sort, year, query]);

  async function loadMore() {
    if (more || done) return;
    setMore(true);
    try {
      const next = page + 1;
      const list = query
        ? await cineAdvanced({ videoTitle: query, ...(year ? { year } : {}), sort })
        : categoryId
          ? await cineByCategory(categoryId, kind, (next - 1) * 30, sort)
          : await cineLatest(kind, next);
      setItems((prev) => {
        const seen = new Set(prev.map((i) => i.id));
        return [...prev, ...list.filter((i) => !seen.has(i.id))];
      });
      setPage(next);
      if (!list.length) setDone(true);
    } catch { /* تجاهل */ } finally {
      setMore(false);
    }
  }

  return (
    <div className="rail pb-16 pt-28">
      <header className="mb-7 max-w-3xl">
        <p className="eyebrow mb-3 text-brand">Sawad Movies</p>
        <h1 className="display text-3xl font-black text-white sm:text-4xl">
          {initialKind === "movie" ? "كل الأفلام" : initialKind === "series" ? "كل المسلسلات" : "المكتبة الكبرى"}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-fg-dim sm:text-base">
          آلاف الأفلام والمسلسلات بجودات حتى 4K، تقييمات، وترجمة عربية — بحث وتصفية فوريان.
        </p>
      </header>

      <div className="mb-8 rounded-2xl border border-line bg-surface/60 p-4 sm:p-5">
        <div className="mb-3 flex items-center gap-2 text-xs font-bold text-fg-muted">
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" /> تصفية النتائج
        </div>
        <div className="grid gap-3 lg:grid-cols-[1fr_170px_170px_170px]">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute end-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
            <input type="search" value={input} onChange={(e) => setInput(e.target.value)} placeholder="ابحث بالاسم…" className="input !pe-10" aria-label="بحث" />
            {input ? (
              <button type="button" onClick={() => setInput("")} className="absolute start-2 top-1/2 -translate-y-1/2 rounded p-1 text-fg-muted hover:text-white" aria-label="مسح">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          {!initialKind ? (
            <select className="input" value={kind} onChange={(e) => setKind(e.target.value as "movie" | "series")} aria-label="النوع">
              <option value="movie">أفلام</option>
              <option value="series">مسلسلات</option>
            </select>
          ) : null}

          <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="التصنيف" disabled={Boolean(query)}>
            <option value="">كل التصنيفات</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>

          <select className="input" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="الترتيب">
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-fg-muted">السنة:</span>
          {["", "2026", "2025", "2024", "2023"].map((y) => (
            <button
              key={y || "all"}
              type="button"
              onClick={() => setYear(y)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${year === y ? "border-brand bg-brand/15 text-white" : "border-line text-fg-dim hover:text-white"}`}
            >
              {y || "الكل"}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <CineGridSkeleton count={21} />
      ) : error ? (
        <div className="mx-auto max-w-lg rounded-2xl border border-line bg-surface/70 px-6 py-12 text-center">
          <p className="text-lg font-bold text-white">المكتبة غير متاحة</p>
          <p className="mt-2 text-sm text-fg-muted">{error.msg}</p>
          {error.offline ? <p className="mt-3 rounded-lg bg-ink px-3 py-2 text-xs text-fg-dim" dir="ltr">npm run cine</p> : null}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface/60 px-6 py-16 text-center">
          <p className="text-lg font-bold text-white">لا توجد نتائج</p>
          <p className="mt-2 text-sm text-fg-muted">جرّب كلمة أخرى أو غيّر الفلاتر.</p>
        </div>
      ) : (
        <>
          <div className="mb-5 flex items-center justify-between gap-4">
            <p className="text-sm text-fg-dim">معروض <span className="font-bold text-white">{items.length}</span> عملاً</p>
            <button
              type="button"
              className="text-xs font-semibold text-fg-muted hover:text-white"
              onClick={() => { setInput(""); setQuery(""); setCategoryId(""); setYear(""); setSort("desc"); }}
            >
              مسح الفلاتر
            </button>
          </div>

          <CineGrid items={items} showStory />

          {!done ? (
            <div className="mt-10 text-center">
              <button type="button" onClick={loadMore} disabled={more} className="btn btn-outline btn-lg">
                {more ? <Spinner size={18} /> : "عرض المزيد"}
              </button>
            </div>
          ) : (
            <p className="mt-10 text-center text-xs text-fg-muted">وصلت إلى نهاية القائمة</p>
          )}
        </>
      )}
    </div>
  );
}
