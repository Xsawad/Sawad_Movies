"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Play, Plus, Check, Star } from "lucide-react";
import { PosterImage } from "./PosterImage";
import { cleanTitle } from "@/lib/title";
import { isInMyList, subscribeMyList, toggleMyList } from "@/lib/mylist";
import type { MediaPost } from "@/lib/types";

interface MediaCardProps {
  post: MediaPost;
  rank?: number;
  progress?: number;
}

export function MediaCard({ post, rank, progress }: MediaCardProps) {
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const sync = () => setSaved(isInMyList(post.id));
    sync();
    return subscribeMyList(sync);
  }, [post.id]);

  const rating = typeof post.meta?.imdbRating === "string" ? post.meta.imdbRating.trim() : "";
  const typeLabel = post.is_series ? "مسلسل" : "فيلم";
  const displayTitle = cleanTitle(post.title);

  function handleSave() {
    toggleMyList({ id: post.id, title: displayTitle, thumbnail: post.thumbnail, isSeries: post.is_series, year: post.year });
  }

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
        <Link href={`/title/${post.id}`} className="block" aria-label={`${displayTitle} — ${typeLabel}`}>
          <div className="poster aspect-[2/3]">
            <PosterImage src={post.thumbnail} title={displayTitle} />

            <span className="absolute start-2 top-2 z-10 rounded-md bg-black/70 px-1.5 py-0.5 text-[0.6rem] font-extrabold tracking-wide text-white backdrop-blur">
              HD
            </span>
            {rating ? (
              <span className="absolute end-2 top-2 z-10 inline-flex items-center gap-1 rounded-md bg-black/70 px-1.5 py-0.5 text-[0.62rem] font-bold text-gold backdrop-blur">
                <Star className="h-2.5 w-2.5 fill-gold" aria-hidden="true" /> {rating}
              </span>
            ) : null}

            <span className="card-overlay">
              <span className="mb-auto" />
              <span className="play-orb mx-auto mb-3" aria-hidden="true">
                <Play className="h-4.5 w-4.5 translate-x-0.5 fill-current" />
              </span>
              <span className="block text-center text-[0.7rem] font-semibold text-white/85">
                {post.year ? `${post.year} · ` : ""}{typeLabel}
              </span>
            </span>

            {typeof progress === "number" && progress > 0 ? (
              <span className="absolute inset-x-2 bottom-2 z-10 h-1 overflow-hidden rounded-full bg-white/25">
                <span className="block h-full rounded-full bg-brand" style={{ width: `${Math.min(100, Math.max(3, progress))}%` }} />
              </span>
            ) : null}
          </div>
        </Link>

        <button
          type="button"
          onClick={handleSave}
          aria-label={saved ? `إزالة ${displayTitle} من قائمتي` : `إضافة ${displayTitle} إلى قائمتي`}
          className="absolute bottom-2 start-2 z-20 flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-black/60 text-white opacity-0 backdrop-blur transition-all duration-200 hover:bg-white hover:text-black group-hover:opacity-100 focus-visible:opacity-100"
        >
          {saved ? <Check className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
        </button>

        <Link href={`/title/${post.id}`} className="mt-2.5 block px-0.5">
          <h3 className="line-2 text-[0.82rem] font-semibold leading-snug text-white transition-colors group-hover:text-brand">
            {displayTitle}
          </h3>
        </Link>
      </div>
    </div>
  );
}

export function MediaGrid({ posts }: { posts: MediaPost[] }) {
  return (
    <div className="grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
      {posts.map((post) => <MediaCard key={post.id} post={post} />)}
    </div>
  );
}

export function MediaGridSkeleton({ count = 18 }: { count?: number }) {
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
