import Link from "next/link";
import { Play, Star, Captions } from "lucide-react";
import { thumbUrl, type CineItem } from "@/lib/cinemana";

export function CineCard({ item, rank, showStory = false }: { item: CineItem; rank?: number; showStory?: boolean }) {
  const stars = Math.round(item.rating);
  return (
    <div className="group relative">
      {typeof rank === "number" ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-2 end-0 z-0 select-none font-display text-[clamp(3.6rem,7vw,5.4rem)] font-black leading-none text-transparent"
          style={{ WebkitTextStroke: "2.5px rgba(255,255,255,0.28)" }}
        >
          {rank}
        </span>
      ) : null}

      <div className={typeof rank === "number" ? "relative z-10 pe-7" : "relative"}>
        <Link href={`/catalog/${item.id}`} className="block" aria-label={`${item.title} — مشاهدة`}>
          <div className="poster aspect-[2/3]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={thumbUrl(item.poster)}
              alt={item.title}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            {item.rating > 0 ? (
              <span className="absolute end-2 top-2 z-10 inline-flex items-center gap-1 rounded-md bg-black/70 px-1.5 py-0.5 text-[0.62rem] font-bold text-gold backdrop-blur">
                <Star className="h-2.5 w-2.5 fill-gold" aria-hidden="true" /> {item.rating}
              </span>
            ) : null}

            <span className="card-overlay">
              <span className="mb-auto" />
              {stars > 0 ? (
                <span className="mb-1 flex items-center justify-center gap-0.5" aria-label={`تقييم ${item.rating} من 5`}>
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star key={i} className={`h-3 w-3 ${i < stars ? "fill-gold text-gold" : "text-white/30"}`} aria-hidden="true" />
                  ))}
                </span>
              ) : null}
              <span className="play-orb mx-auto mb-3" aria-hidden="true">
                <Play className="h-4.5 w-4.5 translate-x-0.5 fill-current" />
              </span>
              <span className="flex items-center justify-center gap-2 text-[0.68rem] font-semibold text-white/85">
                {item.year ? <span>{item.year}</span> : null}
                {item.hasArabicSub ? (
                  <span className="inline-flex items-center gap-0.5 rounded bg-white/15 px-1 py-0.5">
                    <Captions className="h-2.5 w-2.5" aria-hidden="true" /> عربي
                  </span>
                ) : null}
              </span>
            </span>
          </div>
        </Link>

        <Link href={`/catalog/${item.id}`} className="mt-2.5 block px-0.5">
          <h3 className="line-2 text-[0.82rem] font-semibold leading-snug text-white transition-colors group-hover:text-brand">{item.title}</h3>
          {showStory && item.story ? (
            <p className="line-2 mt-1 text-[0.7rem] text-fg-muted">{item.story}</p>
          ) : (
            <p className="mt-1 truncate text-[0.7rem] text-fg-muted">{[item.year, item.categories[0]].filter(Boolean).join(" · ")}</p>
          )}
        </Link>
      </div>
    </div>
  );
}

export function CineGrid({ items, showStory = false }: { items: CineItem[]; showStory?: boolean }) {
  return (
    <div className="grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
      {items.map((item, i) => <CineCard key={`${item.id}-${i}`} item={item} showStory={showStory} />)}
    </div>
  );
}

export function CineGridSkeleton({ count = 14 }: { count?: number }) {
  return (
    <div className="grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="space-y-2.5">
          <div className="skeleton aspect-[2/3] w-full rounded-xl" />
          <div className="skeleton h-3 w-4/5 rounded" />
        </div>
      ))}
    </div>
  );
}
