"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Play, Pause, Volume2, VolumeX, Maximize, Minimize, Settings, Subtitles, PictureInPicture2, RotateCcw, RotateCw, X, Loader2, ChevronLeft, ChevronRight, Check } from "lucide-react";
import Hls from "hls.js";
import { getStream, isAbortError } from "@/lib/api-client";
import { imageProxyUrl } from "@/lib/image";
import { saveProgress } from "@/lib/progress";
import { truncate } from "@/lib/utils";
import type { StreamInfo } from "@/lib/types";

interface SaveMeta {
  id: string;
  realid: string;
  title: string;
  thumbnail: string;
  isSeries: boolean;
  episode?: string;
}

interface PlayerProps {
  realid: string;
  title: string;
  poster?: string;
  episodeLabel?: string;
  onClose?: () => void;
  save?: SaveMeta;
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function fmt(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const s = Math.floor(seconds % 60);
  const m = Math.floor((seconds / 60) % 60);
  const h = Math.floor(seconds / 3600);
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

export function Player({ realid, title, poster, episodeLabel, onClose, save }: PlayerProps) {
  const [stream, setStream] = useState<StreamInfo | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "empty" | "error">("loading");
  const [message, setMessage] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setState("loading");
    setMessage("");

    getStream(realid, controller.signal)
      .then((info) => {
        if (!active) return;
        if (!info.url) { setState("empty"); return; }
        try {
          const u = new URL(info.url);
          if (u.protocol !== "http:" && u.protocol !== "https:") { setState("empty"); return; }
        } catch { setState("empty"); return; }
        setStream(info);
        setState("ready");
      })
      .catch((err: unknown) => {
        if (!active || isAbortError(err)) return;
        setMessage(err instanceof Error ? err.message : "تعذّر تحميل المشاهدة.");
        setState("error");
      });

    return () => { active = false; controller.abort(); };
  }, [realid, reloadKey]);

  const src = stream?.url
    ? `/api/hls?${new URLSearchParams({ url: stream.url, ...(stream.user_agent ? { ua: stream.user_agent } : {}) }).toString()}`
    : "";

  return (
    <section id="player" className="overflow-hidden rounded-2xl border border-line bg-black shadow-2xl" aria-label={`مشغّل ${title}`}>
      <div className="flex items-center justify-between gap-3 border-b border-line/70 bg-surface/60 px-4 py-2.5">
        <div className="min-w-0">
          <p className="text-[0.68rem] font-bold uppercase tracking-wider text-brand"></p>
          <h2 className="mt-0.5 truncate text-sm font-bold text-white">
            {title}{episodeLabel ? <span className="text-fg-muted"> · {episodeLabel}</span> : null}
          </h2>
        </div>
        {onClose ? (
          <button type="button" onClick={onClose} className="icon-btn" aria-label="إغلاق المشغّل">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {state === "loading" ? (
        <div className="flex aspect-video items-center justify-center gap-3 bg-black text-fg-dim">
          <Loader2 className="h-6 w-6 animate-spin text-brand" aria-hidden="true" />
          <span className="text-sm"></span>
        </div>
      ) : null}

      {state === "error" ? (
        <div className="flex aspect-video flex-col items-center justify-center gap-3 bg-black px-6 text-center">
          <p className="text-base font-bold text-white">تعذّر تشغيل هذا المصدر</p>
          <p className="max-w-md text-sm text-fg-muted">{message || "قد يكون المصدر غير متاح حالياً."}</p>
          <button type="button" className="btn btn-white btn-sm mt-2" onClick={() => setReloadKey((k) => k + 1)}>إعادة المحاولة</button>
        </div>
      ) : null}

      {state === "empty" ? (
        <div className="flex aspect-video flex-col items-center justify-center gap-2 bg-black px-6 text-center">
          <p className="text-base font-bold text-white">لا يوجد مصدر مشاهدة متاح</p>
          <p className="max-w-md text-sm text-fg-muted">لم تُرجع المكتبة رابطاً قابلاً للتشغيل لهذا العنوان.</p>
          <Link href="/browse" className="text-sm font-semibold text-brand hover:text-white">تصفّح عناوين أخرى</Link>
        </div>
      ) : null}

      {state === "ready" && src ? (
        <VideoPlayer
          src={src}
          title={title}
          poster={poster ? imageProxyUrl(poster) : undefined}
          onProgress={(position, duration) => {
            if (!save) return;
            saveProgress({ ...save, position, duration });
          }}
        />
      ) : null}
    </section>
  );
}

/* ------------------------------- المشغّل نفسه ------------------------------ */

interface LevelOption { index: number; label: string }

function VideoPlayer({ src, title, poster, onProgress }: { src: string; title: string; poster?: string; onProgress: (p: number, d: number) => void }) {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimer = useRef<number | null>(null);
  const lastSaved = useRef(0);

  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [levels, setLevels] = useState<LevelOption[]>([]);
  const [level, setLevel] = useState(-1);
  const [subs, setSubs] = useState<string[]>([]);
  const [sub, setSub] = useState(-1);
  const [rate, setRate] = useState(1);
  const [menu, setMenu] = useState<"settings" | "subs" | null>(null);
  const [full, setFull] = useState(false);
  const [showUi, setShowUi] = useState(true);
  const [failed, setFailed] = useState(false);

  const poke = useCallback(() => {
    setShowUi(true);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setShowUi(false), 3200);
  }, []);

  // تهيئة hls
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;
    let cancelled = false;
    setFailed(false);
    setReady(false);

    let hls: Hls | null = null;
    if (Hls.isSupported()) {
      hls = new Hls({ enableWorker: true, lowLatencyMode: false, capLevelToPlayerSize: false });
      hlsRef.current = hls;
      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (cancelled) return;
        setReady(true);
        const ls = hls!.levels.map((l, i) => ({ index: i, label: l.height ? `${l.height}p` : `${Math.round(l.bitrate / 1000)} kbps` }));
        setLevels(ls);
        const tracks = (hls!.subtitleTracks ?? []).map((t) => t.name || t.lang || "ترجمة");
        setSubs(tracks);
      });
      hls.on(Hls.Events.LEVEL_SWITCHED, (_e, data) => {
        if (!cancelled) setLevel(hls!.autoLevelEnabled ? -1 : data.level);
      });
      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => {
        if (!cancelled) setSubs((hls!.subtitleTracks ?? []).map((t) => t.name || t.lang || "ترجمة"));
      });
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (!cancelled && data.fatal) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) { try { hls!.startLoad(); return; } catch { /* */ } }
          setFailed(true);
        }
      });
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = src;
      setReady(true);
    } else {
      setFailed(true);
    }

    return () => {
      cancelled = true;
      if (hls) { hls.destroy(); hls = null; hlsRef.current = null; }
      video.removeAttribute("src");
      try { video.load(); } catch { /* */ }
    };
  }, [src]);

  // ملء الشاشة
  useEffect(() => {
    const onFs = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // حفظ التقدم دورياً
  useEffect(() => {
    const t = window.setInterval(() => {
      const v = videoRef.current;
      if (v && v.duration > 0 && !v.paused) onProgress(v.currentTime, v.duration);
    }, 10000);
    return () => window.clearInterval(t);
  }, [onProgress]);

  // اختصارات لوحة المفاتيح
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const v = videoRef.current;
      if (!v) return;
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName)) return;

      if (e.code === "Space" || e.key === "k") { e.preventDefault(); v.paused ? v.play().catch(() => {}) : v.pause(); poke(); }
      else if (e.key === "ArrowRight") { v.currentTime = Math.min(v.duration || 0, v.currentTime + 10); poke(); }
      else if (e.key === "ArrowLeft") { v.currentTime = Math.max(0, v.currentTime - 10); poke(); }
      else if (e.key === "ArrowUp") { v.volume = Math.min(1, v.volume + 0.1); poke(); }
      else if (e.key === "ArrowDown") { v.volume = Math.max(0, v.volume - 0.1); poke(); }
      else if (e.key === "f") { toggleFull(); }
      else if (e.key === "m") { v.muted = !v.muted; poke(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poke]);

  function togglePlay() {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => setFailed(true));
    else v.pause();
  }

  function toggleFull() {
    const shell = shellRef.current;
    if (!shell) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else shell.requestFullscreen().catch(() => {});
  }

  async function togglePip() {
    const v = videoRef.current;
    if (!v) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await v.requestPictureInPicture();
    } catch { /* غير مدعوم */ }
  }

  function chooseLevel(index: number) {
    const hls = hlsRef.current;
    if (hls) hls.currentLevel = index;
    setLevel(index);
  }

  function chooseSub(index: number) {
    const hls = hlsRef.current;
    if (hls) {
      hls.subtitleTrack = index;
      hls.subtitleDisplay = index >= 0;
    }
    const v = videoRef.current;
    if (v && v.textTracks) {
      for (let i = 0; i < v.textTracks.length; i++) v.textTracks[i].mode = i === index ? "showing" : "disabled";
    }
    setSub(index);
  }

  function setSpeed(s: number) {
    const v = videoRef.current;
    if (v) v.playbackRate = s;
    setRate(s);
  }

  const pct = duration > 0 ? (current / duration) * 100 : 0;

  return (
    <div
      ref={shellRef}
      className={`player-shell group/player aspect-video w-full ${showUi ? "" : "controls-hidden"}`}
      onMouseMove={poke}
      onMouseLeave={() => playing && setShowUi(false)}
      onClick={(e) => { if ((e.target as HTMLElement).closest("button, input, select, a")) return; togglePlay(); }}
    >
      <video
        ref={videoRef}
        className="h-full w-full bg-black"
        poster={poster}
        playsInline
        preload="metadata"
        crossOrigin="anonymous"
        onClick={(e) => e.stopPropagation()}
        onPlay={() => { setPlaying(true); poke(); }}
        onPause={() => { setPlaying(false); setShowUi(true); const v = videoRef.current; if (v && v.duration > 0) onProgress(v.currentTime, v.duration); }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          setCurrent(v.currentTime);
          if (v.buffered.length && v.duration) setBuffered((v.buffered.end(v.buffered.length - 1) / v.duration) * 100);
        }}
        onLoadedMetadata={(e) => { setDuration(e.currentTarget.duration); setReady(true); }}
        onVolumeChange={(e) => { setVolume(e.currentTarget.volume); setMuted(e.currentTarget.muted); }}
        onEnded={() => { setPlaying(false); setShowUi(true); const v = videoRef.current; if (v) onProgress(v.currentTime, v.duration); }}
        onError={() => setFailed(true)}
        aria-label={title}
      >
        <track kind="captions" />
      </video>

      {/* تعتيم علوي وسفلي */}
      <div className={`player-ui pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-black/60 transition-opacity ${showUi ? "opacity-100" : "opacity-0"}`} aria-hidden="true" />

      {!ready && !failed ? (
        <div className="absolute inset-0 flex items-center justify-center">
          <Loader2 className="h-9 w-9 animate-spin text-white/80" aria-hidden="true" />
        </div>
      ) : null}

      {failed ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/85 px-6 text-center">
          <p className="text-base font-bold text-white">تعذّر تشغيل الفيديو</p>
          <p className="max-w-sm text-sm text-fg-muted">قد يكون المصدر غير متاح أو يحتاج اتصالاً أفضل. جرّب إعادة التحميل.</p>
          <button type="button" className="btn btn-white btn-sm mt-2" onClick={() => { setFailed(false); videoRef.current?.load(); }}>إعادة المحاولة</button>
        </div>
      ) : null}

      {/* زر التشغيل الكبير */}
      {!playing && ready && !failed ? (
        <button type="button" onClick={(e) => { e.stopPropagation(); togglePlay(); }} className="absolute inset-0 z-10 flex items-center justify-center" aria-label="تشغيل">
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-white/95 text-black shadow-2xl transition-transform hover:scale-105">
            <Play className="h-9 w-9 translate-x-1 fill-current" aria-hidden="true" />
          </span>
        </button>
      ) : null}

      {/* أدوات التحكم */}
      <div className={`player-ui absolute inset-x-0 bottom-0 z-20 px-3 pb-3 pt-16 transition-opacity sm:px-5 ${showUi ? "opacity-100" : "opacity-0"}`}>
        <div className="relative mb-1">
          <input
            type="range"
            min={0}
            max={Math.max(duration, 0.1)}
            step={0.1}
            value={current}
            onChange={(e) => {
              const v = videoRef.current;
              const t = Number(e.target.value);
              if (v) v.currentTime = t;
              setCurrent(t);
            }}
            className="player-range"
            style={{ "--p": `${pct}%` } as React.CSSProperties}
            aria-label="موضع التشغيل"
          />
          <div className="pointer-events-none absolute inset-x-0 top-1/2 -z-10 h-1 -translate-y-1/2 overflow-hidden rounded-full bg-white/20">
            <div className="h-full bg-white/35" style={{ width: `${buffered}%` }} />
          </div>
        </div>

        <div className="flex items-center gap-1 text-white sm:gap-2">
          <button type="button" onClick={(e) => { e.stopPropagation(); togglePlay(); }} className="icon-btn !h-10 !w-10 text-white" aria-label={playing ? "إيقاف مؤقت" : "تشغيل"}>
            {playing ? <Pause className="h-5 w-5 fill-current" aria-hidden="true" /> : <Play className="h-5 w-5 fill-current" aria-hidden="true" />}
          </button>

          <button type="button" onClick={(e) => { e.stopPropagation(); const v = videoRef.current; if (v) v.currentTime = Math.max(0, v.currentTime - 10); }} className="icon-btn hidden !h-10 !w-10 text-white sm:flex" aria-label="رجوع ١٠ ثوانٍ">
            <RotateCcw className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
          <button type="button" onClick={(e) => { e.stopPropagation(); const v = videoRef.current; if (v) v.currentTime = Math.min(v.duration || 0, v.currentTime + 10); }} className="icon-btn hidden !h-10 !w-10 text-white sm:flex" aria-label="تقدّم ١٠ ثوانٍ">
            <RotateCw className="h-4.5 w-4.5" aria-hidden="true" />
          </button>

          <div className="group/vol flex items-center gap-1">
            <button type="button" onClick={(e) => { e.stopPropagation(); const v = videoRef.current; if (v) v.muted = !v.muted; }} className="icon-btn !h-10 !w-10 text-white" aria-label={muted ? "إلغاء الكتم" : "كتم"}>
              {muted || volume === 0 ? <VolumeX className="h-5 w-5" aria-hidden="true" /> : <Volume2 className="h-5 w-5" aria-hidden="true" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => { const v = videoRef.current; if (v) { v.volume = Number(e.target.value); v.muted = false; } }}
              onClick={(e) => e.stopPropagation()}
              className="hidden h-1 w-16 cursor-pointer accent-brand sm:block"
              aria-label="مستوى الصوت"
            />
          </div>

          <span className="ms-1 select-none text-[0.7rem] font-semibold text-white/85 tabular-nums sm:text-xs">
            {fmt(current)} <span className="text-white/40">/</span> {fmt(duration)}
          </span>

          <div className="ms-auto flex items-center gap-0.5 sm:gap-1">
            {/* الترجمة */}
            <div className="relative">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setMenu(menu === "subs" ? null : "subs"); }}
                className={`icon-btn !h-10 !w-10 text-white ${sub >= 0 ? "!text-brand" : ""}`}
                aria-label="الترجمة"
                aria-expanded={menu === "subs"}
              >
                <Subtitles className="h-5 w-5" aria-hidden="true" />
              </button>
              {menu === "subs" ? (
                <div className="absolute bottom-12 end-0 z-30 w-56 overflow-hidden rounded-xl border border-line bg-ink/95 py-2 shadow-2xl backdrop-blur-xl" onClick={(e) => e.stopPropagation()}>
                  <p className="px-4 pb-2 pt-1 text-[0.68rem] font-bold uppercase tracking-wider text-fg-muted">الترجمة</p>
                  <button type="button" onClick={() => { chooseSub(-1); setMenu(null); }} className="flex w-full items-center justify-between px-4 py-2 text-sm text-white hover:bg-white/10">
                    إيقاف {sub === -1 ? <Check className="h-4 w-4 text-brand" aria-hidden="true" /> : null}
                  </button>
                  {subs.length ? subs.map((label, i) => (
                    <button key={`${label}-${i}`} type="button" onClick={() => { chooseSub(i); setMenu(null); }} className="flex w-full items-center justify-between px-4 py-2 text-sm text-white hover:bg-white/10">
                      {label} {sub === i ? <Check className="h-4 w-4 text-brand" aria-hidden="true" /> : null}
                    </button>
                  )) : (
                    <p className="px-4 py-2 text-xs leading-relaxed text-fg-muted">لا تتوفر ترجمة مدمجة لهذا المصدر.</p>
                  )}
                </div>
              ) : null}
            </div>

            {/* الإعدادات: الجودة والسرعة */}
            <div className="relative">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setMenu(menu === "settings" ? null : "settings"); }}
                className="icon-btn !h-10 !w-10 text-white"
                aria-label="الإعدادات"
                aria-expanded={menu === "settings"}
              >
                <Settings className={`h-5 w-5 transition-transform ${menu === "settings" ? "rotate-90" : ""}`} aria-hidden="true" />
              </button>
              {menu === "settings" ? (
                <div className="absolute bottom-12 end-0 z-30 w-64 overflow-hidden rounded-xl border border-line bg-ink/95 shadow-2xl backdrop-blur-xl" onClick={(e) => e.stopPropagation()}>
                  <div className="border-b border-line/70 px-4 py-3">
                    <p className="mb-2 text-[0.68rem] font-bold uppercase tracking-wider text-fg-muted">الجودة</p>
                    <div className="space-y-0.5">
                      <button type="button" onClick={() => chooseLevel(-1)} className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-sm text-white hover:bg-white/10">
                        تلقائي {level === -1 ? <Check className="h-4 w-4 text-brand" aria-hidden="true" /> : null}
                      </button>
                      {levels.length ? levels.map((l) => (
                        <button key={l.index} type="button" onClick={() => chooseLevel(l.index)} className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-sm text-white hover:bg-white/10">
                          {l.label} {level === l.index ? <Check className="h-4 w-4 text-brand" aria-hidden="true" /> : null}
                        </button>
                      )) : <p className="px-2 py-1.5 text-xs text-fg-muted">مصدر واحد بدون مستويات جودة</p>}
                    </div>
                  </div>
                  <div className="px-4 py-3">
                    <p className="mb-2 text-[0.68rem] font-bold uppercase tracking-wider text-fg-muted">سرعة التشغيل</p>
                    <div className="flex flex-wrap gap-1.5">
                      {SPEEDS.map((s) => (
                        <button key={s} type="button" onClick={() => setSpeed(s)} className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${rate === s ? "border-brand bg-brand/15 text-white" : "border-line text-fg-dim hover:text-white"}`}>
                          {s}×
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            <button type="button" onClick={(e) => { e.stopPropagation(); togglePip(); }} className="icon-btn hidden !h-10 !w-10 text-white lg:flex" aria-label="صورة داخل صورة">
              <PictureInPicture2 className="h-5 w-5" aria-hidden="true" />
            </button>

            <button type="button" onClick={(e) => { e.stopPropagation(); toggleFull(); }} className="icon-btn !h-10 !w-10 text-white" aria-label={full ? "إنهاء ملء الشاشة" : "ملء الشاشة"}>
              {full ? <Minimize className="h-5 w-5" aria-hidden="true" /> : <Maximize className="h-5 w-5" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>

      {/* شريط علوي: العنوان */}
      <div className={`player-ui pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 bg-gradient-to-b from-black/80 to-transparent px-4 pb-10 pt-4 transition-opacity ${showUi ? "opacity-100" : "opacity-0"}`}>
        <p className="line-1 text-sm font-bold text-white/90">{truncate(title, 70)}</p>
      </div>

      {/* تنقّل سريع */}
      {showUi ? (
        <>
          <button type="button" onClick={(e) => { e.stopPropagation(); const v = videoRef.current; if (v) v.currentTime = Math.max(0, v.currentTime - 10); }} className="absolute start-16 top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white/80 backdrop-blur transition hover:bg-black/70 sm:flex" aria-label="رجوع ١٠ ثوانٍ">
            <ChevronRight className="h-6 w-6" aria-hidden="true" />
          </button>
          <button type="button" onClick={(e) => { e.stopPropagation(); const v = videoRef.current; if (v) v.currentTime = Math.min(v.duration || 0, v.currentTime + 10); }} className="absolute end-16 top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white/80 backdrop-blur transition hover:bg-black/70 sm:flex" aria-label="تقدّم ١٠ ثوانٍ">
            <ChevronLeft className="h-6 w-6" aria-hidden="true" />
          </button>
        </>
      ) : null}
    </div>
  );
}
