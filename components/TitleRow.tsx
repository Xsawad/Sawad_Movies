"use client";

import Link from "next/link";
import { useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { MediaCard } from "./MediaCard";
import type { MediaPost } from "@/lib/types";

interface TitleRowProps {
  title: string;
  href?: string;
  posts: MediaPost[];
  ranked?: boolean;
  progressMap?: Record<string, number>;
}

export function TitleRow({ title, href, posts, ranked = false, progressMap }: TitleRowProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);

  if (!posts.length) return null;

  const scroll = (direction: 1 | -1) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * el.clientWidth * 0.85, behavior: "smooth" });
  };

  return (
    <section className="rail relative group/row" aria-label={title}>
      <div className="row-shell relative">
        <div className="mb-1 flex items-end justify-between gap-4 pt-4">
          <h2 className="flex items-center gap-3 text-lg font-extrabold text-white sm:text-xl">
            <span className="h-5 w-1 rounded-full bg-brand" aria-hidden="true" />
            {title}
          </h2>
          {href ? (
            <Link href={href} className="inline-flex items-center gap-0.5 text-xs font-semibold text-fg-muted transition-colors hover:text-white">
              عرض الكل
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Link>
          ) : null}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => scroll(1)}
            aria-label="السابق"
            className="row-arrow end-[-1rem] rounded-s-xl bg-gradient-to-l from-ink to-transparent"
          >
            <ChevronRight className="h-7 w-7" aria-hidden="true" />
          </button>

          <div ref={trackRef} className="row-track">
            {posts.map((post, i) => (
              <div key={`${post.id}-${i}`} className="row-item">
                <MediaCard post={post} rank={ranked && i < 10 ? i + 1 : undefined} progress={progressMap?.[post.id]} />
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => scroll(-1)}
            aria-label="التالي"
            className="row-arrow start-[-1rem] rounded-e-xl bg-gradient-to-r from-ink to-transparent"
          >
            <ChevronLeft className="h-7 w-7" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
