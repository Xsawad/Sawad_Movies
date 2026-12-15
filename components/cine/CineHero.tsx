"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Clock3, Info, Play, Star } from "lucide-react";
import { runtime, thumbUrl, type CineItem } from "@/lib/cinemana";

/** بطل الرئيسية: صور كبيرة + بانر متحرك من مكتبة سينمانا (بجودات وترجمة). */
export function CineHero({ items }: { items: CineItem[] }) {
  const [index, setIndex] = useState(0);
  const current = items[index] ?? null;

  useEffect(() => {
    if (items.length <= 1) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % items.length), 9000);
    return () => clearInterval(timer);
  }, [items.length]);

  useEffect(() => {
    if (index >= items.length) setIndex(0);
  }, [items.length, index]);

  if (!current) return null;

  const backdrop = thumbUrl(current.thumb || current.poster);
  const story = current.story.length > 210 ? `${current.story.slice(0, 207).trim()}…` : current.story;

  return (
    <section className="hero" aria-label="محتوى مميّز">
      <div className="absolute inset-0 overflow-hidden" key={`bg-${current.id}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={backdrop}
          alt=""
          aria-hidden="true"
          className="h-full w-full scale-110 object-cover opacity-45 blur-[2px]"
        />
      </div>
      <div className="hero-noise" aria-hidden="true" />
      <div className="hero-fade-top" aria-hidden="true" />
      <div className="hero-fade-bottom" aria-hidden="true" />

      <div className="rail relative z-10 w-full pb-16 pt-28 sm:pb-20">
        <div className="flex items-end justify-between gap-8">
          <div key={`copy-${current.id}`} className="fade-up max-w-2xl">
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-brand px-2.5 py-1 text-[0.68rem] font-extrabold text-white shadow-brand">
                <Play className="h-3 w-3 fill-current" aria-hidden="true" /> الأكثر رواجاً
              </span>
              {current.rating > 0 ? (
                <span className="chip !border-white/20 !bg-black/40">
                  <Star className="me-1 inline h-3 w-3 fill-gold text-gold" aria-hidden="true" />
                  {current.rating.toFixed(1)}
                </span>
              ) : null}
              {current.hasArabicSub ? (
                <span className="chip !border-white/20 !bg-black/40">ترجمة عربية</span>
              ) : null}
              <span className="chip !border-white/20 !bg-black/40">جودات متعددة</span>
            </div>

            <h1 className="display text-[clamp(2rem,5vw,4.2rem)] font-black leading-[1.15] text-white drop-shadow-[0_6px_30px_rgba(0,0,0,0.75)]">
              {current.title}
            </h1>

            <div className="mt-4 flex flex-wrap items-center gap-3 text-sm font-semibold text-fg-dim">
              {current.year ? <span>{current.year}</span> : null}
              {current.duration > 0 ? (
                <span className="inline-flex items-center gap-1.5">
                  <Clock3 className="h-4 w-4" aria-hidden="true" />
                  {runtime(current.duration)}
                </span>
              ) : null}
              {current.categories.slice(0, 3).map((cat) => (
                <span key={cat} className="rounded border border-white/25 px-1.5 py-0.5 text-[0.68rem] text-white/80">
                  {cat}
                </span>
              ))}
            </div>

            {story ? <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/75 sm:text-base">{story}</p> : null}

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link href={`/catalog/${current.id}`} className="btn btn-white btn-lg">
                <Play className="h-5 w-5 fill-current" aria-hidden="true" /> تشغيل الآن
              </Link>
              <Link href={`/catalog/${current.id}`} className="btn btn-glass btn-lg">
                <Info className="h-5 w-5" aria-hidden="true" /> المزيد من التفاصيل
              </Link>
            </div>
          </div>

          <div className="hidden shrink-0 lg:block">
            <Link href={`/catalog/${current.id}`} className="block">
              <div key={`poster-${current.id}`} className="relative w-[188px] xl:w-[216px]">
                <div className="overflow-hidden rounded-2xl border border-white/15 shadow-[0_36px_90px_-24px_rgba(0,0,0,0.95)]">
                  <div className="aspect-[2/3]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbUrl(current.poster)} alt={current.title} className="h-full w-full object-cover" />
                  </div>
                </div>
                <span className="absolute -top-2.5 -start-2.5 rounded-md bg-brand px-2 py-1 text-[0.62rem] font-extrabold text-white shadow-brand">
                  اليوم
                </span>
              </div>
            </Link>
          </div>
        </div>
      </div>

      {items.length > 1 ? (
        <div
          className="absolute bottom-6 start-1/2 z-20 flex -translate-x-1/2 items-center gap-2"
          role="tablist"
          aria-label="محتوى مميّز"
        >
          {items.map((item, i) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`عرض ${item.title}`}
              onClick={() => setIndex(i)}
              className={`h-1 rounded-full transition-all duration-300 ${i === index ? "w-8 bg-brand" : "w-3 bg-white/35 hover:bg-white/60"}`}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}
