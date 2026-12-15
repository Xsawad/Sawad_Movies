"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Spinner } from "./Spinner";
import { Search, X, Loader2 } from "lucide-react";
import { getPosts, isAbortError } from "@/lib/api-client";
import { PosterImage } from "./PosterImage";
import { cleanTitle } from "@/lib/title";
import { useDebounce } from "@/hooks/useDebounce";
import type { MediaPost } from "@/lib/types";
import { cineSearch, thumbUrl, type CineItem } from "@/lib/cinemana";
import { aniSearch, megaPoster, tvSearch, type MegaItem } from "@/lib/mega";

const SUGGESTIONS = ["أفلام 2026", "مسلسلات تركية", "أنمي", "رمضان", "أفلام هندية", "أفلام عربية"];

export function SearchOverlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MediaPost[]>([]);
  const [cineResults, setCineResults] = useState<CineItem[]>([]);
  const [megaResults, setMegaResults] = useState<MegaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const debounced = useDebounce(query, 350);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setResults([]);
      return;
    }
    const t = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const q = debounced.trim();
    if (q.length < 2) { setResults([]); setCineResults([]); setMegaResults([]); setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true);
    getPosts({ search: q, page: 1 }, controller.signal)
      .then((res) => { if (!controller.signal.aborted) { setResults(res.posts.slice(0, 12)); setLoading(false); } })
      .catch((err: unknown) => { if (!isAbortError(err)) setLoading(false); });

    cineSearch(q, controller.signal)
      .then((list) => { if (!controller.signal.aborted) setCineResults(list.slice(0, 8)); })
      .catch(() => {});

    Promise.allSettled([aniSearch(q, 1, controller.signal), tvSearch(q, controller.signal)])
      .then(([ani, tv]) => {
        if (controller.signal.aborted) return;
        const merged = [
          ...(ani.status === "fulfilled" ? ani.value.slice(0, 5) : []),
          ...(tv.status === "fulfilled" ? tv.value.slice(0, 5) : []),
        ];
        setMegaResults(merged);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [debounced, open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] overflow-y-auto bg-ink/97 backdrop-blur-xl fade-in" role="dialog" aria-modal="true" aria-label="البحث">
      <div className="rail py-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-brand">
            <Search className="h-5 w-5" aria-hidden="true" />
            <span className="text-sm font-bold">ابحث في Sawad Movies</span>
          </div>
          <button type="button" onClick={onClose} className="icon-btn" aria-label="إغلاق البحث">
            <X className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>

        <div className="relative mt-6">
          <Search className="pointer-events-none absolute end-5 top-1/2 h-5 w-5 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="اكتب اسم فيلم أو مسلسل…"
            className="input h-16 !pe-14 text-lg"
            aria-label="حقل البحث"
            autoComplete="off"
          />
          {loading ? <Loader2 className="absolute start-5 top-1/2 h-5 w-5 -translate-y-1/2 animate-spin text-brand" aria-hidden="true" /> : null}
        </div>

        {query.trim().length < 2 ? (
          <div className="mt-8">
            <p className="eyebrow mb-4">اقتراحات سريعة</p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" onClick={() => setQuery(s)} className="chip hover:border-white/40 hover:text-white">
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mt-8">
            {results.length + cineResults.length + megaResults.length > 0 ? (
              <>
                <div className="mb-5 flex items-center justify-between">
                  <p className="text-sm text-fg-dim">{results.length + cineResults.length + megaResults.length} نتيجة</p>
                  <Link href={`/search?q=${encodeURIComponent(query.trim())}`} onClick={onClose} className="text-sm font-semibold text-white hover:text-brand">
                    كل النتائج
                  </Link>
                </div>
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
                  {results.map((post) => (
                    <Link key={post.id} href={`/title/${post.id}`} onClick={onClose} className="group block">
                      <div className="poster aspect-[2/3]">
                        <PosterImage src={post.thumbnail} title={cleanTitle(post.title)} />
                      </div>
                      <p className="mt-2 line-2 text-xs font-semibold text-white group-hover:text-brand">{cleanTitle(post.title)}</p>
                    </Link>
                  ))}
                  {megaResults.map((item) => (
                    <Link key={item.uid} href={`/mega/${item.uid}`} onClick={onClose} className="group block">
                      <div className="poster aspect-[2/3]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={megaPoster(item.poster)} alt={item.title} loading="lazy" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                      </div>
                      <p className="mt-2 line-2 text-xs font-semibold text-white group-hover:text-brand">{item.title}</p>
                    </Link>
                  ))}
                  {cineResults.map((item) => (
                    <Link key={`cine-${item.id}`} href={`/catalog/${item.id}`} onClick={onClose} className="group block">
                      <div className="poster aspect-[2/3]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={thumbUrl(item.poster)} alt={item.title} loading="lazy" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                      </div>
                      <p className="mt-2 line-2 text-xs font-semibold text-white group-hover:text-brand">{item.title}</p>
                    </Link>
                  ))}
                </div>
              </>
            ) : loading ? (
              <div className="flex items-center justify-center py-10"><Spinner size={30} /></div>
            ) : (
              <div className="py-12 text-center">
                <p className="text-lg font-bold text-white">لا توجد نتائج لـ «{query.trim()}»</p>
                <p className="mt-2 text-sm text-fg-muted">جرّب كلمات أبسط أو ابحث بالاسم الأصلي.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
