"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Eye, Heart, ThumbsDown, ThumbsUp } from "lucide-react";
import { api, arNumber, type MediaStat } from "@/lib/social";
import { useSession } from "@/components/auth/SessionProvider";
import { cn } from "@/lib/utils";

const SEEN_KEY = "cinemator:viewed";

function alreadyViewed(uid: string): boolean {
  try {
    const raw = sessionStorage.getItem(SEEN_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    const last = map[uid] ?? 0;
    return Date.now() - last < 1000 * 60 * 60 * 6;
  } catch {
    return false;
  }
}

function markViewed(uid: string) {
  try {
    const raw = sessionStorage.getItem(SEEN_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    map[uid] = Date.now();
    sessionStorage.setItem(SEEN_KEY, JSON.stringify(map));
  } catch {
    /* تجاهل */
  }
}

interface Props {
  uid: string;
  title: string;
  poster?: string;
  kind?: "movie" | "series";
  /** يُحسب المشاهدة تلقائياً عند فتح الصفحة */
  countView?: boolean;
  compact?: boolean;
}

export function MediaActions({ uid, title, poster = "", kind = "movie", countView = true, compact = false }: Props) {
  const { user, requireAuth } = useSession();
  const [stat, setStat] = useState<MediaStat | null>(null);
  const [myRating, setMyRating] = useState(0);
  const [myReaction, setMyReaction] = useState(0);
  const [hover, setHover] = useState(0);
  const [pulse, setPulse] = useState<"like" | "dislike" | null>(null);
  const [busy, setBusy] = useState(false);

  /* المشاهدة الذكية: مرة واحدة لكل جهاز/جلسة */
  useEffect(() => {
    let active = true;
    if (countView && !alreadyViewed(uid)) {
      markViewed(uid);
      api
        .view(uid, title, poster, kind)
        .catch(() => {})
        .finally(() => {
          if (!active) return;
          api.stats([uid]).then((map) => active && setStat(map[uid] ?? null)).catch(() => {});
        });
    } else {
      api.stats([uid]).then((map) => active && setStat(map[uid] ?? null)).catch(() => {});
    }
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  useEffect(() => {
    if (!stat) return;
    setMyRating(Number(stat.myRating ?? 0));
    setMyReaction(Number(stat.myReaction ?? 0));
  }, [stat?.myRating, stat?.myReaction, stat]);

  const average = useMemo(() => {
    if (!stat?.rating_count) return 0;
    return Number(stat.rating_sum) / Number(stat.rating_count);
  }, [stat]);

  const submitRate = useCallback(
    async (stars: number) => {
      if (!requireAuth("قيّم الأعمال وتابع قائمتك")) return;
      setBusy(true);
      setMyRating(stars);
      try {
        const res = await api.rate(uid, stars, title, poster, kind);
        setStat((prev) =>
          prev
            ? { ...prev, rating_sum: res.ratingSum, rating_count: res.ratingCount, myRating: res.myRating }
            : { media_uid: uid, views: 0, likes: 0, dislikes: 0, rating_sum: res.ratingSum, rating_count: res.ratingCount, myRating: res.myRating },
        );
      } catch {
        setMyRating(Number(stat?.myRating ?? 0));
      } finally {
        setBusy(false);
      }
    },
    [uid, title, poster, kind, requireAuth, stat?.myRating],
  );

  const submitReact = useCallback(
    async (value: 1 | -1) => {
      if (!requireAuth("سجّل الدخول لتقييم الأعمال")) return;
      if (busy) return;
      setBusy(true);
      setPulse(value === 1 ? "like" : "dislike");
      window.setTimeout(() => setPulse(null), 420);
      try {
        const res = await api.react(uid, value, title, poster, kind);
        setMyReaction(res.myReaction);
        setStat((prev) =>
          prev ? { ...prev, likes: res.likes, dislikes: res.dislikes, myReaction: res.myReaction } : prev,
        );
      } catch {
        /* تجاهل */
      } finally {
        setBusy(false);
      }
    },
    [uid, title, poster, kind, requireAuth, busy],
  );

  const views = Number(stat?.views ?? 0);
  const likes = Number(stat?.likes ?? 0);
  const dislikes = Number(stat?.dislikes ?? 0);
  const filled = hover || Math.round(myRating || average);

  return (
    <div className={cn("flex flex-wrap items-center gap-2.5", compact ? "text-xs" : "text-sm")}>
      {/* النجوم */}
      <div className="flex items-center gap-1 rounded-full border border-line bg-white/[0.03] px-2.5 py-1">
        <span className="flex items-center gap-0.5" onMouseLeave={() => setHover(0)}>
          {Array.from({ length: 5 }).map((_, i) => {
            const n = i + 1;
            return (
              <button
                key={n}
                type="button"
                onMouseEnter={() => setHover(n)}
                onClick={() => submitRate(n)}
                aria-label={`تقييم ${n} من 5`}
                className="transition-transform hover:scale-125 active:scale-95"
              >
                <span
                  className={cn(
                    "block text-[0.95rem] leading-none transition-colors",
                    n <= filled ? "text-gold" : "text-white/25",
                  )}
                  aria-hidden="true"
                >
                                  </span>
              </button>
            );
          })}
        </span>
        <span className="ms-1 text-[0.7rem] font-bold tabular-nums text-white/80">
          {average > 0 ? average.toFixed(1) : "—"}
        </span>
        <span className="text-[0.62rem] text-fg-muted">({arNumber(Number(stat?.rating_count ?? 0))})</span>
      </div>

      {/* إعجاب */}
      <button
        type="button"
        onClick={() => submitReact(1)}
        aria-pressed={myReaction === 1}
        className={cn(
          "group inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-bold transition-all",
          myReaction === 1
            ? "border-brand/60 bg-brand/15 text-white"
            : "border-line bg-white/[0.03] text-fg-dim hover:border-white/30 hover:text-white",
          pulse === "like" && "scale-110",
        )}
      >
        {myReaction === 1 ? (
          <Heart className="h-3.5 w-3.5 fill-brand text-brand" aria-hidden="true" />
        ) : (
          <ThumbsUp className="h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5" aria-hidden="true" />
        )}
        <span className="tabular-nums">{arNumber(likes)}</span>
      </button>

      {/* عدم إعجاب */}
      <button
        type="button"
        onClick={() => submitReact(-1)}
        aria-pressed={myReaction === -1}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-bold transition-all",
          myReaction === -1
            ? "border-white/40 bg-white/10 text-white"
            : "border-line bg-white/[0.03] text-fg-dim hover:border-white/30 hover:text-white",
          pulse === "dislike" && "scale-110",
        )}
      >
        <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="tabular-nums">{arNumber(dislikes)}</span>
      </button>

      {/* المشاهدات */}
      <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white/[0.03] px-2.5 py-1 font-bold text-fg-dim">
        <Eye className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
        <span className="tabular-nums text-white/80">{arNumber(views)}</span>
        <span className="text-[0.62rem] text-fg-muted">مشاهدة</span>
      </span>
    </div>
  );
}

/** زر «أنشئ غرفة» صغير للاستخدام في صفحات الأعمال. */
export function RoomInviteButton({ uid, title, poster, sources, subAr, subEn }: { uid: string; title: string; poster: string; sources: unknown[]; subAr?: string; subEn?: string }) {
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/social/rooms", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: `مشاهدة ${title}`, mediaUid: uid, title, poster, sources, subAr, subEn }),
      });
      const json = (await res.json()) as { ok: boolean; data?: { code: string }; error?: string };
      if (json.ok && json.data?.code) window.location.href = `/rooms/${json.data.code}`;
      else window.location.href = "/login?next=/rooms";
    } catch {
      window.location.href = "/rooms";
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" onClick={create} disabled={busy} className="btn btn-outline btn-sm">
      <Link href="#" onClick={(e) => e.preventDefault()} className="inline-flex items-center gap-1.5">
        غرفة مشاهدة
      </Link>
    </button>
  );
}
