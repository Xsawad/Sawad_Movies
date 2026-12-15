"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Play, Plus, Check, Star, Clock, Share2, ChevronDown, Tv, Film } from "lucide-react";
import { PosterImage } from "./PosterImage";
import { LibraryPlayer } from "./LibraryPlayer";
import { LoadingState } from "./LoadingState";
import { ErrorState } from "./ErrorState";
import { EmptyState } from "./EmptyState";
import { getDetail, getSeriesEpisodesSafe, isAbortError } from "@/lib/api-client";
import { isInMyList, subscribeMyList, toggleMyList } from "@/lib/mylist";
import { getProgressFor } from "@/lib/progress";
import { truncate } from "@/lib/utils";
import { cleanTitle } from "@/lib/title";
import type { MediaPost, SeriesDetail } from "@/lib/types";

function strMeta(value: unknown): string { return typeof value === "string" ? value : ""; }

function groupEpisodes(episodes: MediaPost[]) {
  const groups: Array<{ key: string; label: string; episodes: MediaPost[] }> = [];
  const map = new Map<string, { key: string; label: string; episodes: MediaPost[] }>();
  episodes.forEach((ep, index) => {
    const key = ep.season_slug || ep.season_label || `season-${index}`;
    const label = ep.season_label || ep.season_slug || `الموسم ${groups.length + 1}`;
    if (!map.has(key)) { const g = { key, label, episodes: [] as MediaPost[] }; map.set(key, g); groups.push(g); }
    map.get(key)!.episodes.push(ep);
  });
  for (const g of groups) {
    g.episodes.sort((a, b) => (Number(strMeta(a.meta?.number)) || 0) - (Number(strMeta(b.meta?.number)) || 0));
  }
  return groups;
}

function epNumber(ep: MediaPost, index: number): string {
  const raw = strMeta(ep.meta?.number);
  return raw || String(index + 1);
}

export function TitleDetail({ id }: { id: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const autoPlay = params.get("play") === "1";

  const [detail, setDetail] = useState<SeriesDetail | null>(null);
  const [episodes, setEpisodes] = useState<MediaPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [playing, setPlaying] = useState<{ realid: string; label?: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const [activeSeason, setActiveSeason] = useState(0);
  const [shareMsg, setShareMsg] = useState("");
  const autoStarted = useRef(false);
  const playerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true); setError(null); setDetail(null); setEpisodes([]); setPlaying(null); setActiveSeason(0);

    (async () => {
      const d = await getDetail(id, controller.signal);
      if (!active) return;
      setDetail(d);
      setLoading(false);
      if (d.post?.is_series && d.post.series_slug) {
        try {
          const eps = await getSeriesEpisodesSafe(d.post.series_slug, d.post.season_slug, controller.signal);
          if (active) setEpisodes(eps);
        } catch { /* تجاهل */ }
      }
    })().catch((err: unknown) => {
      if (!active || isAbortError(err)) return;
      setError(err instanceof Error ? err.message : "تعذّر تحميل هذا العنوان.");
      setLoading(false);
    });

    return () => { active = false; controller.abort(); };
  }, [id, reloadKey]);

  const post = detail?.post ?? null;
  const seasons = useMemo(() => groupEpisodes(episodes), [episodes]);

  useEffect(() => {
    const sync = () => setSaved(post ? isInMyList(post.id) : false);
    sync();
    return subscribeMyList(sync);
  }, [post]);

  useEffect(() => {
    if (!post || !autoPlay || autoStarted.current || post.is_series) return;
    autoStarted.current = true;
    setPlaying({ realid: post.realid || post.id });
  }, [post, autoPlay]);

  useEffect(() => {
    if (playing && playerRef.current) {
      playerRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [playing]);

  if (loading) return <div className="rail pb-20 pt-28"><LoadingState /></div>;
  if (error) return <div className="rail pb-20 pt-28"><ErrorState title="تعذّر تحميل العنوان" message={error} onRetry={() => setReloadKey((k) => k + 1)} /></div>;
  if (!post) return <div className="rail pb-20 pt-28"><EmptyState title="العنوان غير موجود" description="ربما أُزيل هذا المحتوى من المكتبة." action={<Link href="/browse" className="btn btn-white btn-sm">تصفّح المكتبة</Link>} /></div>;

  const story = post.story || strMeta(post.meta?.story);
  const rating = strMeta(post.meta?.imdbRating);
  const duration = strMeta(post.meta?.duration);
  const typeLabel = post.is_series ? "مسلسل" : "فيلم";
  const displayTitle = cleanTitle(post.title);
  const TypeIcon = post.is_series ? Tv : Film;
  const currentGroup = seasons[activeSeason];
  const progress = getProgressFor(post.id);
  const shareUrl = typeof window !== "undefined" ? window.location.href : `https://cinemator.example/title/${post.id}`;

  function handleSave() {
    if (!post) return;
    toggleMyList({ id: post.id, title: displayTitle, thumbnail: post.thumbnail, isSeries: post.is_series, year: post.year });
  }

  async function handleShare() {
    try {
      if (navigator.share) { await navigator.share({ title: displayTitle, url: shareUrl }); return; }
      await navigator.clipboard.writeText(shareUrl);
      setShareMsg("تم نسخ الرابط");
      setTimeout(() => setShareMsg(""), 2000);
    } catch { /* تجاهل */ }
  }

  return (
    <div className="pb-16">
      {/* خلفية سينمائية */}
      <div className="relative h-[46vh] min-h-[320px] w-full overflow-hidden sm:h-[56vh]">
        <PosterImage src={post.thumbnail} title="" alt="" priority className="h-full w-full scale-110 object-cover object-top opacity-45 blur-[2px]" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/70 to-ink/30" />
        <div className="absolute inset-0 bg-gradient-to-l from-ink/80 via-transparent to-ink/60" />
      </div>

      <div className="rail relative z-10 -mt-56 sm:-mt-64">
        <Link href="/browse" className="inline-flex items-center gap-1.5 text-sm text-fg-dim hover:text-white">
          <ArrowRight className="h-4 w-4" aria-hidden="true" /> رجوع إلى المكتبة
        </Link>

        <div className="mt-4 grid gap-6 sm:grid-cols-[190px_1fr] sm:gap-8 lg:grid-cols-[240px_1fr]">
          <div className="mx-auto w-[150px] sm:mx-0 sm:w-full">
            <div className="poster aspect-[2/3] w-full">
              <PosterImage src={post.thumbnail} title={displayTitle} priority />
            </div>
          </div>

          <div className="min-w-0">
            <p className="mb-2 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand">
              <TypeIcon className="h-3.5 w-3.5" aria-hidden="true" /> {typeLabel}
            </p>
            <h1 className="display text-3xl font-black leading-tight text-white sm:text-4xl lg:text-5xl">{displayTitle}</h1>

            <div className="mt-4 flex flex-wrap items-center gap-2.5 text-sm font-semibold text-fg-dim">
              {rating ? <span className="inline-flex items-center gap-1.5 text-gold"><Star className="h-4 w-4 fill-gold" aria-hidden="true" /> {rating}</span> : null}
              {post.year ? <span>{post.year}</span> : null}
              {duration ? <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4" aria-hidden="true" /> {duration}</span> : null}
              <span className="rounded border border-white/25 px-1.5 py-0.5 text-[0.68rem]">HD</span>
              {post.is_series && seasons.length ? <span>{seasons.length} موسم</span> : null}
              <span className="text-fg-muted">ترجمة عربية</span>
            </div>

            {story ? <p className="mt-4 max-w-3xl text-sm leading-relaxed text-fg-dim sm:text-base">{truncate(story, 420)}</p> : null}

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              {!post.is_series ? (
                <button type="button" onClick={() => setPlaying({ realid: post.realid || post.id })} className="btn btn-white btn-lg">
                  <Play className="h-5 w-5 fill-current" aria-hidden="true" /> تشغيل
                </button>
              ) : currentGroup ? (
                <button type="button" onClick={() => setPlaying({ realid: currentGroup.episodes[0].realid || currentGroup.episodes[0].id, label: `${currentGroup.label} · حلقة 1` })} className="btn btn-white btn-lg">
                  <Play className="h-5 w-5 fill-current" aria-hidden="true" /> ابدأ المشاهدة
                </button>
              ) : null}

              <button type="button" onClick={handleSave} className="btn btn-glass">
                {saved ? <Check className="h-5 w-5" aria-hidden="true" /> : <Plus className="h-5 w-5" aria-hidden="true" />}
                {saved ? "في قائمتي" : "قائمتي"}
              </button>

              <button type="button" onClick={handleShare} className="icon-btn !h-11 !w-11 border border-line bg-white/5 text-white" aria-label="مشاركة">
                <Share2 className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
              {shareMsg ? <span className="text-xs text-fg-dim">{shareMsg}</span> : null}
            </div>

            {progress && progress.duration > 0 ? (
              <div className="mt-4 max-w-md">
                <div className="h-1 overflow-hidden rounded-full bg-white/15">
                  <div className="h-full bg-brand" style={{ width: `${Math.min(100, (progress.position / progress.duration) * 100)}%` }} />
                </div>
                <button
                  type="button"
                  onClick={() => setPlaying({ realid: progress.realid })}
                  className="mt-2 text-xs font-semibold text-fg-dim hover:text-white"
                >
                  متابعة من حيث توقفت
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* المشغّل */}
      {playing ? (
        <div ref={playerRef} className="rail scroll-mt-24 pt-10">
          <LibraryPlayer
            key={playing.realid}
            realid={playing.realid}
            title={displayTitle}
            episodeLabel={playing.label}
            poster={post.thumbnail}
            onClose={() => setPlaying(null)}
          />
        </div>
      ) : null}

      {/* الحلقات */}
      {post.is_series ? (
        <section className="rail pt-12" aria-labelledby="episodes-heading">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 id="episodes-heading" className="text-xl font-extrabold text-white sm:text-2xl">الحلقات</h2>
            {seasons.length > 1 ? (
              <div className="relative">
                <select
                  value={activeSeason}
                  onChange={(e) => setActiveSeason(Number(e.target.value))}
                  className="input !min-h-[2.6rem] !w-auto !py-1.5 !ps-4 !pe-10 text-sm font-semibold"
                  aria-label="اختيار الموسم"
                >
                  {seasons.map((s, i) => <option key={s.key} value={i}>{s.label}</option>)}
                </select>
                <ChevronDown className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
              </div>
            ) : null}
          </div>

          {!currentGroup || currentGroup.episodes.length === 0 ? (
            <EmptyState title="لا توجد حلقات" description="لم تُرجع المكتبة حلقات لهذا المسلسل حالياً." />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {currentGroup.episodes.map((ep, i) => (
                <button
                  key={ep.id || i}
                  type="button"
                  onClick={() => setPlaying({ realid: ep.realid || ep.id, label: `${currentGroup.label} · حلقة ${epNumber(ep, i)}` })}
                  className="group flex items-center gap-3 rounded-xl border border-line bg-surface/70 p-2.5 text-start transition-colors hover:border-white/30 hover:bg-elevated"
                >
                  <div className="relative aspect-video w-32 shrink-0 overflow-hidden rounded-lg bg-ink">
                    <PosterImage src={ep.thumbnail || post.thumbnail} title="" alt="" className="h-full w-full object-cover opacity-80 transition-transform group-hover:scale-105" />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition-opacity group-hover:opacity-100">
                      <span className="play-orb !h-9 !w-9"><Play className="h-3.5 w-3.5 translate-x-0.5 fill-current" aria-hidden="true" /></span>
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[0.7rem] font-bold text-brand">حلقة {epNumber(ep, i)}</p>
                    <p className="line-2 mt-0.5 text-[0.82rem] font-semibold text-white">{cleanTitle(ep.title) || `الحلقة ${i + 1}`}</p>
                    {ep.story ? <p className="line-2 mt-1 text-[0.7rem] text-fg-muted">{ep.story}</p> : null}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
