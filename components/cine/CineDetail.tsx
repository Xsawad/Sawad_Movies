"use client";

import Link from "next/link";
import { Spinner } from "@/components/Spinner";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Play, Star, Clock, Captions, Layers, Share2, Loader2 } from "lucide-react";
import { CinePlayer } from "./CinePlayer";
import { MediaActions } from "@/components/social/MediaActions";
import { CreateRoomButton } from "@/components/rooms/CreateRoomButton";
import { CineRow } from "./CineRow";
import {
  CineError,
  cineFiles,
  cineInfo,
  cineRelated,
  cineSeasonNumbers,
  cineSeasons,
  cineTranslations,
  normalizeCine,
  normalizeList,
  runtime,
  thumbUrl,
  type CineFile,
  type CineItem,
  type CineRaw,
} from "@/lib/cinemana";

function Stars({ value, onRate }: { value: number; onRate?: (n: number) => void }) {
  const [hover, setHover] = useState(0);
  const filled = hover || Math.round(value);
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`تقييم ${value} من 5`}>
      {Array.from({ length: 5 }).map((_, i) => (
        <button
          key={i}
          type="button"
          disabled={!onRate}
          onMouseEnter={() => onRate && setHover(i + 1)}
          onMouseLeave={() => onRate && setHover(0)}
          onClick={() => onRate?.(i + 1)}
          className={onRate ? "cursor-pointer" : "cursor-default"}
          aria-label={`${i + 1} نجوم`}
        >
          <Star className={`h-4 w-4 ${i < filled ? "fill-gold text-gold" : "text-white/25"}`} aria-hidden="true" />
        </button>
      ))}
    </span>
  );
}

export function CineDetail({ id }: { id: string }) {
  const params = useSearchParams();
  const autoPlay = params.get("play") === "1";

  const [raw, setRaw] = useState<CineRaw | null>(null);
  const [files, setFiles] = useState<CineFile[]>([]);
  const [subs, setSubs] = useState<{ ar?: string; en?: string }>({});
  const [related, setRelated] = useState<CineItem[]>([]);
  const [seasons, setSeasons] = useState<string[]>([]);
  const [episodes, setEpisodes] = useState<CineItem[]>([]);
  const [activeSeason, setActiveSeason] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ msg: string; offline: boolean } | null>(null);
  const [playing, setPlaying] = useState(false);
  const playerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError(null);

    (async () => {
      const info = await cineInfo(id, controller.signal);
      if (!active) return;
      setRaw(info);
      setLoading(false);

      const item = normalizeCine(info);
      if (!item) return;

      const [f, t, r] = await Promise.allSettled([
        cineFiles(id, controller.signal),
        cineTranslations(id, controller.signal),
        cineRelated(id, controller.signal),
      ]);
      if (!active) return;
      if (f.status === "fulfilled") setFiles(f.value);
      if (t.status === "fulfilled") setSubs(t.value);
      if (r.status === "fulfilled") setRelated(r.value);

      if (item.isSeries) {
        const [sn, eps] = await Promise.allSettled([cineSeasonNumbers(id, controller.signal), cineSeasons(id, controller.signal)]);
        if (!active) return;
        if (sn.status === "fulfilled") setSeasons(sn.value);
        if (eps.status === "fulfilled") {
          const list = eps.value;
          setEpisodes(list);
          setSeasons((prev) => (prev.length ? prev : [...new Set(list.map((e) => String(e.episodeNumber || "")))].filter(Boolean)));
        }
      }
    })().catch((err: unknown) => {
      if (!active) return;
      const offline = err instanceof CineError && err.kind === "offline";
      setError({ msg: err instanceof Error ? err.message : "تعذّر تحميل العمل.", offline });
      setLoading(false);
    });

    return () => { active = false; controller.abort(); };
  }, [id]);

  useEffect(() => {
    if (autoPlay && files.length) setPlaying(true);
  }, [autoPlay, files.length]);

  useEffect(() => {
    if (playing) playerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [playing]);

  const item = useMemo(() => normalizeCine(raw), [raw]);
  const groupedEpisodes = useMemo(() => {
    if (!episodes.length) return [] as Array<{ season: string; items: CineItem[] }>;
    const map = new Map<string, CineItem[]>();
    for (const ep of episodes) {
      const season = String((ep as CineItem & { season?: string }).season ?? "");
      const key = season && season !== "0" ? season : "1";
      const list = map.get(key) ?? [];
      list.push(ep);
      map.set(key, list);
    }
    return [...map.entries()]
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(([season, list]) => ({
        season,
        items: list.sort((a, b) => Number(a.episodeNumber || 0) - Number(b.episodeNumber || 0)),
      }));
  }, [episodes]);

  if (loading) {
    return (
      <div className="rail pb-20 pt-28">
        <div className="flex items-center gap-3 text-fg-muted">
          <Spinner size={28} />
        </div>
        <div className="mt-6 grid gap-6 sm:grid-cols-[200px_1fr]">
          <div className="skeleton aspect-[2/3] w-full rounded-xl" />
          <div className="space-y-4">
            <div className="skeleton h-10 w-2/3 rounded" />
            <div className="skeleton h-4 w-1/3 rounded" />
            <div className="skeleton h-24 w-full rounded" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="rail pb-20 pt-28">
        <div className="mx-auto max-w-lg rounded-2xl border border-line bg-surface/70 px-6 py-12 text-center">
          <p className="text-lg font-bold text-white">تعذّر تحميل هذا العمل</p>
          <p className="mt-2 text-sm text-fg-muted">{error?.msg ?? "لم تُرجع المكتبة بيانات لهذا العمل."}</p>
          {error?.offline ? (
            <p className="mt-3 rounded-lg bg-ink px-3 py-2 text-xs leading-relaxed text-fg-dim" dir="ltr">
              npm run cine
            </p>
          ) : null}
          <div className="mt-5 flex items-center justify-center gap-2">
            <Link href="/catalog" className="btn btn-white btn-sm">رجوع للمكتبة</Link>
          </div>
        </div>
      </div>
    );
  }

  const arabicSub = subs.ar;
  const englishSub = subs.en;
  const bestQuality = files[0]?.resolution ?? "";

  return (
    <div className="pb-16">
      <div className="relative h-[46vh] min-h-[320px] w-full overflow-hidden sm:h-[56vh]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumbUrl(item.poster)} alt="" aria-hidden="true" className="h-full w-full scale-110 object-cover object-top opacity-40 blur-[3px]" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/75 to-ink/25" />
      </div>

      <div className="rail relative z-10 -mt-56 sm:-mt-64">
        <Link href="/catalog" className="inline-flex items-center gap-1.5 text-sm text-fg-dim hover:text-white">
          <ArrowRight className="h-4 w-4" aria-hidden="true" /> رجوع
        </Link>

        <div className="mt-4 grid gap-6 sm:grid-cols-[190px_1fr] sm:gap-8 lg:grid-cols-[240px_1fr]">
          <div className="mx-auto w-[150px] sm:mx-0 sm:w-full">
            <div className="poster aspect-[2/3] w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl(item.poster)} alt={item.title} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
            </div>
          </div>

          <div className="min-w-0">
            <p className="mb-2 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" /> {item.categories[0] ?? "مشاهدة"}
            </p>
            <h1 className="display text-3xl font-black leading-tight text-white sm:text-4xl lg:text-5xl">{item.title}</h1>
            {item.originalTitle && item.originalTitle !== item.title ? (
              <p className="mt-1 text-sm text-fg-muted" dir="ltr">{item.originalTitle}</p>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-3 text-sm font-semibold text-fg-dim">
              <Stars value={item.rating} />
              {item.rating > 0 ? <span className="text-gold">{item.rating}/5</span> : null}
              {item.year ? <span>{item.year}</span> : null}
              {item.duration > 0 ? <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4" aria-hidden="true" /> {runtime(item.duration)}</span> : null}
              {bestQuality ? <span className="rounded border border-white/25 px-1.5 py-0.5 text-[0.68rem]">{bestQuality === "2160p" ? "4K" : bestQuality}</span> : null}
              {arabicSub ? (
                <span className="inline-flex items-center gap-1 rounded border border-brand/40 bg-brand/10 px-1.5 py-0.5 text-[0.68rem] text-brand">
                  <Captions className="h-3 w-3" aria-hidden="true" /> ترجمة عربية
                </span>
              ) : null}
            </div>

            {item.categories.length ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {item.categories.map((c) => <span key={c} className="chip">{c}</span>)}
              </div>
            ) : null}

            {item.story ? <p className="mt-4 max-w-3xl text-sm leading-relaxed text-fg-dim sm:text-base">{item.story}</p> : null}

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <button type="button" onClick={() => setPlaying(true)} className="btn btn-white btn-lg" disabled={!files.length}>
                <Play className="h-5 w-5 fill-current" aria-hidden="true" /> {files.length ? "تشغيل الآن" : "لا يوجد مصدر"}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const url = typeof window !== "undefined" ? window.location.href : "";
                  try {
                    if (navigator.share) await navigator.share({ title: item.title, url });
                    else await navigator.clipboard.writeText(url);
                  } catch { /* تجاهل */ }
                }}
                className="btn btn-glass"
              >
                <Share2 className="h-4.5 w-4.5" aria-hidden="true" /> مشاركة
              </button>

              {files.length ? (
                <CreateRoomButton
                  mediaUid={`cine:${id}`}
                  title={item.title}
                  poster={item.poster}
                  sources={files}
                  subAr={subs.ar}
                  subEn={subs.en}
                />
              ) : null}
              {item.imdb ? (
                <a href={item.imdb} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">IMDb</a>
              ) : null}
            </div>

            <div className="mt-4">
              <MediaActions
                uid={`cine:${id}`}
                title={item.title}
                poster={item.poster}
                kind={item.isSeries ? "series" : "movie"}
              />
            </div>

            {files.length ? (
              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-fg-muted">
                <span>الجودات المتاحة:</span>
                {files.map((f) => (
                  <span key={f.videoUrl} className="chip !py-0.5">{f.resolution}</span>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {playing && files.length ? (
        <div ref={playerRef} className="rail scroll-mt-24 pt-10">
          <CinePlayer sources={files} title={item.title} poster={thumbUrl(item.poster)} arabicSub={arabicSub} englishSub={englishSub} />
        </div>
      ) : null}

      {item.isSeries && groupedEpisodes.length ? (
        <section className="rail pt-12" aria-labelledby="cine-episodes">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 id="cine-episodes" className="text-xl font-extrabold text-white sm:text-2xl">الحلقات</h2>
            {groupedEpisodes.length > 1 ? (
              <div className="flex flex-wrap gap-2">
                {groupedEpisodes.map((group, i) => (
                  <button
                    key={group.season}
                    type="button"
                    onClick={() => setActiveSeason(i)}
                    className={`min-h-[2.4rem] rounded-full border px-4 text-sm font-semibold transition-colors ${activeSeason === i ? "border-brand/60 bg-brand/15 text-white" : "border-line bg-surface text-fg-dim hover:text-white"}`}
                  >
                    الموسم {group.season}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {(groupedEpisodes[activeSeason]?.items ?? groupedEpisodes[0].items).map((ep) => (
              <Link
                key={ep.id}
                href={`/catalog/${ep.id}?play=1`}
                className="group flex items-center gap-3 rounded-xl border border-line bg-surface/70 p-2.5 transition-colors hover:border-white/30 hover:bg-elevated"
              >
                <div className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-ink">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumbUrl(ep.thumb)} alt="" aria-hidden="true" loading="lazy" className="h-full w-full object-cover opacity-80 transition-transform group-hover:scale-105" />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition-opacity group-hover:opacity-100">
                    <span className="play-orb !h-8 !w-8"><Play className="h-3 w-3 translate-x-0.5 fill-current" aria-hidden="true" /></span>
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[0.7rem] font-bold text-brand">حلقة {ep.episodeNumber || "—"}</p>
                  <p className="line-2 mt-0.5 text-[0.8rem] font-semibold text-white">{ep.title}</p>
                  {ep.duration > 0 ? <p className="mt-0.5 text-[0.68rem] text-fg-muted">{runtime(ep.duration)}</p> : null}
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {related.length ? (
        <div className="pt-10">
          <CineRow title="أعمال مشابهة" items={related} />
        </div>
      ) : null}
    </div>
  );
}
