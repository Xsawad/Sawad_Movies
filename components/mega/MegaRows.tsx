"use client";

import Link from "next/link";
import { Spinner } from "@/components/Spinner";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, Play, Star } from "lucide-react";
import { aniTop, aniTrending, megaPoster, tvShows, type MegaItem } from "@/lib/mega";

export function MegaCard({ item }: { item: MegaItem }) {
  return (
    <div className="group relative">
      <Link href={`/mega/${item.uid}`} className="block" aria-label={item.title}>
        <div className="poster aspect-[2/3]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={megaPoster(item.poster)}
            alt={item.title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          {item.rating > 0 ? (
            <span className="absolute end-2 top-2 z-10 inline-flex items-center gap-1 rounded-md bg-black/70 px-1.5 py-0.5 text-[0.62rem] font-bold text-gold backdrop-blur">
              <Star className="h-2.5 w-2.5 fill-gold" aria-hidden="true" /> {item.rating.toFixed(1)}
            </span>
          ) : null}
          <span className="card-overlay">
            <span className="mb-auto" />
            <span className="play-orb mx-auto mb-3" aria-hidden="true">
              <Play className="h-4.5 w-4.5 translate-x-0.5 fill-current" />
            </span>
            <span className="block text-center text-[0.68rem] font-semibold text-white/85">
              {[item.year, item.genres[0]].filter(Boolean).join(" · ")}
            </span>
          </span>
        </div>
        <h3 className="line-2 mt-2.5 text-[0.82rem] font-semibold leading-snug text-white transition-colors group-hover:text-brand">
          {item.title}
        </h3>
        <p className="mt-1 truncate text-[0.7rem] text-fg-muted">
          {item.source === "anilist" ? "أنمي" : "مسلسل"}{item.episodes ? ` · ${item.episodes} حلقة` : ""}
        </p>
      </Link>
    </div>
  );
}

export function MegaRow({
  title,
  items,
  subtitle,
}: {
  title: string;
  items: MegaItem[];
  subtitle?: string;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  if (!items.length) return null;
  const scroll = (d: 1 | -1) => {
    const el = trackRef.current;
    if (el) el.scrollBy({ left: d * el.clientWidth * 0.85, behavior: "smooth" });
  };

  return (
    <section className="rail relative" aria-label={title}>
      <div className="row-shell relative">
        <div className="mb-1 flex items-end justify-between gap-4 pt-4">
          <div>
            <h2 className="flex items-center gap-3 text-lg font-extrabold text-white sm:text-xl">
              <span className="h-5 w-1 rounded-full bg-brand" aria-hidden="true" />
              {title}
            </h2>
            {subtitle ? <p className="mt-1 ps-4 text-xs text-fg-muted">{subtitle}</p> : null}
          </div>
        </div>
        <div className="relative">
          <button type="button" onClick={() => scroll(1)} aria-label="السابق" className="row-arrow end-[-1rem] rounded-s-xl bg-gradient-to-l from-ink to-transparent">
            <ChevronRight className="h-7 w-7" aria-hidden="true" />
          </button>
          <div ref={trackRef} className="row-track">
            {items.map((item) => (
              <div key={item.uid} className="row-item">
                <MegaCard item={item} />
              </div>
            ))}
          </div>
          <button type="button" onClick={() => scroll(-1)} aria-label="التالي" className="row-arrow start-[-1rem] rounded-e-xl bg-gradient-to-r from-ink to-transparent">
            <ChevronLeft className="h-7 w-7" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}

export function MegaGrid({ items }: { items: MegaItem[] }) {
  return (
    <div className="grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
      {items.map((item) => (
        <MegaCard key={item.uid} item={item} />
      ))}
    </div>
  );
}

export function MegaRows() {
  const [anime, setAnime] = useState<MegaItem[]>([]);
  const [shows, setShows] = useState<MegaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    (async () => {
      const [trending, top, series] = await Promise.allSettled([
        aniTrending(1, controller.signal),
        aniTop(1, controller.signal),
        tvShows(0, controller.signal),
      ]);
      if (!active) return;
      const animeList =
        trending.status === "fulfilled" && trending.value.length
          ? trending.value
          : top.status === "fulfilled"
            ? top.value
            : [];
      setAnime(animeList.slice(0, 20));
      if (series.status === "fulfilled") setShows(series.value.filter((s) => s.poster).slice(0, 20));
      setFailed(!animeList.length && series.status === "rejected");
      setLoading(false);
    })().catch(() => {
      if (active) {
        setFailed(true);
        setLoading(false);
      }
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  if (loading) {
    return (
      <section className="rail pt-6">
        <div className="flex items-center gap-2 text-xs text-fg-muted">
          <Spinner size={24} />
        </div>
      </section>
    );
  }

  if (failed) {
    return (
      <section className="rail pt-6">
        <div className="rounded-2xl border border-line bg-surface/60 p-5 text-sm text-fg-muted">
          تعذّر تحميل مكتبات الأنمي والمسلسلات العالمية الآن — المكتبة الأساسية تعمل كما هي.
        </div>
      </section>
    );
  }

  return (
    <>
      <MegaRow title="أنمي رائج" items={anime} subtitle="من مكتبة AniList العالمية" />
      <MegaRow title="مسلسلات عالمية" items={shows} subtitle="من مكتبة TVMaze — آلاف المسلسلات" />
    </>
  );
}
