"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Play, Info, Plus, Check, Star } from "lucide-react";
import { PosterImage } from "./PosterImage";
import { cleanTitle } from "@/lib/title";
import { isInMyList, subscribeMyList, toggleMyList } from "@/lib/mylist";
import { truncate } from "@/lib/utils";
import type { MediaPost } from "@/lib/types";

export function Hero({ posts }: { posts: MediaPost[] }) {
  const [index, setIndex] = useState(0);
  const [saved, setSaved] = useState(false);
  const current = posts[index] ?? null;

  useEffect(() => {
    if (posts.length <= 1) return;
    const t = setInterval(() => setIndex((i) => (i + 1) % posts.length), 9000);
    return () => clearInterval(t);
  }, [posts.length]);

  useEffect(() => {
    if (!current) return;
    const sync = () => setSaved(isInMyList(current.id));
    sync();
    return subscribeMyList(sync);
  }, [current]);

  if (!current) {
    return (
      <section className="hero rail">
        <div className="relative z-10 w-full max-w-xl pb-24">
          <div className="skeleton h-6 w-32 rounded-full" />
          <div className="skeleton mt-5 h-14 w-full rounded-xl" />
          <div className="skeleton mt-3 h-4 w-2/3 rounded" />
          <div className="mt-6 flex gap-3"><div className="skeleton h-12 w-36 rounded-xl" /><div className="skeleton h-12 w-36 rounded-xl" /></div>
        </div>
      </section>
    );
  }

  const rating = typeof current.meta?.imdbRating === "string" ? current.meta.imdbRating.trim() : "";
  const duration = typeof current.meta?.duration === "string" ? current.meta.duration.trim() : "";
  const typeLabel = current.is_series ? "مسلسل" : "فيلم";
  const displayTitle = cleanTitle(current.title);

  function handleSave() {
    if (!current) return;
    toggleMyList({ id: current.id, title: displayTitle, thumbnail: current.thumbnail, isSeries: current.is_series, year: current.year });
  }

  return (
    <section className="hero" aria-label="محتوى مميّز">
      <div className="hero-media" key={current.id}>
        <PosterImage src={current.thumbnail} title={displayTitle} alt="" priority className="kenburns" />
      </div>
      <div className="hero-noise" aria-hidden="true" />
      <div className="hero-fade-top" aria-hidden="true" />
      <div className="hero-fade-bottom" aria-hidden="true" />

      <div className="rail relative z-10 w-full pb-16 pt-28 sm:pb-20">
        <div className="flex items-end justify-between gap-8">
          <div key={`copy-${current.id}`} className="fade-up max-w-2xl">
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-brand px-2.5 py-1 text-[0.68rem] font-extrabold text-white shadow-brand">
                <Play className="h-3 w-3 fill-current" aria-hidden="true" /> محتوى مميّز
              </span>
              <span className="chip !border-white/20 !bg-black/40">{typeLabel}</span>
              <span className="chip !border-white/20 !bg-black/40">ترجمة عربية</span>
            </div>

            <h1 className="display text-[clamp(2rem,5vw,4.2rem)] font-black leading-[1.15] text-white drop-shadow-[0_6px_30px_rgba(0,0,0,0.75)]">
              {displayTitle}
            </h1>

            <div className="mt-4 flex flex-wrap items-center gap-3 text-sm font-semibold text-fg-dim">
              {rating ? (
                <span className="inline-flex items-center gap-1.5 text-gold">
                  <Star className="h-4 w-4 fill-gold" aria-hidden="true" /> {rating}
                </span>
              ) : null}
              {current.year ? <span>{current.year}</span> : null}
              {duration ? <span>{duration}</span> : null}
              <span className="rounded border border-white/30 px-1.5 py-0.5 text-[0.68rem] text-white/80">HD</span>
              <span className="rounded border border-white/30 px-1.5 py-0.5 text-[0.68rem] text-white/80">+16</span>
            </div>

            {current.story ? (
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/75 sm:text-base">
                {truncate(current.story, 190)}
              </p>
            ) : null}

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link href={`/title/${current.id}?play=1`} className="btn btn-white btn-lg">
                <Play className="h-5 w-5 fill-current" aria-hidden="true" /> تشغيل الآن
              </Link>
              <Link href={`/title/${current.id}`} className="btn btn-glass btn-lg">
                <Info className="h-5 w-5" aria-hidden="true" /> المزيد من التفاصيل
              </Link>
              <button type="button" onClick={handleSave} className="icon-btn !h-12 !w-12 border border-white/30 bg-black/40 text-white backdrop-blur hover:bg-white/15" aria-label={saved ? "إزالة من قائمتي" : "إضافة إلى قائمتي"}>
                {saved ? <Check className="h-5 w-5" aria-hidden="true" /> : <Plus className="h-5 w-5" aria-hidden="true" />}
              </button>
            </div>
          </div>

          <div className="hidden shrink-0 lg:block">
            <div key={`poster-${current.id}`} className="relative w-[188px] xl:w-[216px]">
              <div className="overflow-hidden rounded-2xl border border-white/15 shadow-[0_36px_90px_-24px_rgba(0,0,0,0.95)]">
                <div className="aspect-[2/3]">
                  <PosterImage src={current.thumbnail} title={displayTitle} priority />
                </div>
              </div>
              <span className="absolute -top-2.5 -start-2.5 rounded-md bg-brand px-2 py-1 text-[0.62rem] font-extrabold text-white shadow-brand">اليوم</span>
            </div>
          </div>
        </div>
      </div>

      {posts.length > 1 ? (
        <div className="absolute bottom-6 start-1/2 z-20 flex -translate-x-1/2 items-center gap-2" role="tablist" aria-label="محتوى مميّز">
          {posts.map((p, i) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`عرض ${cleanTitle(p.title)}`}
              onClick={() => setIndex(i)}
              className={`h-1 rounded-full transition-all duration-300 ${i === index ? "w-8 bg-brand" : "w-3 bg-white/35 hover:bg-white/60"}`}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}
