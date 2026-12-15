"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Settings,
  Subtitles,
  RotateCcw,
  RotateCw,
  Check,
  Loader2,
  Gauge,
  Sparkles,
  ArrowRightLeft,
  Type,
  AlignCenter,
} from "lucide-react";
import { pickDefaultQuality, pickFallbackQuality, subUrl, videoUrl, type CineFile } from "@/lib/cinemana";
import { Spinner } from "@/components/Spinner";

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const STYLE_KEY = "cinemator:substyle";

function fmt(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const s = Math.floor(seconds % 60);
  const m = Math.floor((seconds / 60) % 60);
  const h = Math.floor(seconds / 3600);
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

interface Cue {
  start: number;
  end: number;
  text: string;
}

interface SubStyle {
  bg: number; // 0 شفاف تماماً ← 100 أسود كامل
  size: number; // px
  pos: number; // النسبة من أسفل المشغّل
}

const DEFAULT_SUB: SubStyle = { bg: 15, size: 21, pos: 7 };

function toSeconds(value: string): number {
  const parts = value.replace(",", ".").split(":");
  if (parts.length < 3) return 0;
  return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
}

/** تحليل متسامح لملفات VTT/SRT: يعتمد على أسطر التوقيت فقط. */
function parseVtt(raw: string): Cue[] {
  const text = raw.replace(/\r\n?/g, "\n").replace(/^\uFEFF/, "");
  const cues: Cue[] = [];
  const re = /(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3})[^\n]*\n([\s\S]*?)(?=\n\s*\n|\s*$)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    const start = toSeconds(match[1]);
    const end = toSeconds(match[2]);
    const body = match[3]
      .split("\n")
      .map((line) => line.replace(/<[^>]+>/g, "").replace(/\{[^}]+\}/g, "").trim())
      .filter(Boolean)
      .join("\n");
    if (body && end > start) cues.push({ start, end, text: body });
  }
  return cues.sort((a, b) => a.start - b.start);
}

interface CinePlayerProps {
  sources: CineFile[];
  title: string;
  poster?: string;
  arabicSub?: string;
  englishSub?: string;
}

/**
 * المشغّل الذكي:
 * - يبدأ على جودة متوسطة (720p أو الأقرب).
 * - تبديل الجودة يكمل من نفس الثانية دون إعادة.
 * - ترجمة مخصّصة شفافة مع تحكّم كامل: شفافية الخلفية، الحجم، الموضع.
 */
export function CinePlayer({ sources, title, poster, arabicSub, englishSub }: CinePlayerProps) {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const expandedOnce = useRef(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hideTimer = useRef<number | null>(null);
  const noticeTimer = useRef<number | null>(null);
  const lastSaved = useRef(0);
  const pending = useRef<{ time: number; play: boolean } | null>(null);
  const lastTime = useRef(0);
  const indexRef = useRef(0);
  const playingRef = useRef(false);
  const volumeRef = useRef(1);
  const mutedRef = useRef(false);
  const menuRef = useRef<"settings" | "subs" | null>(null);
  const cuesRef = useRef<Cue[]>([]);

  const defaultIndex = useRef(pickDefaultQuality(sources)).current;

  const [index, setIndex] = useState(defaultIndex);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [menu, setMenu] = useState<"settings" | "subs" | null>(null);
  const [full, setFull] = useState(false);
  const [showUi, setShowUi] = useState(true);
  const [failed, setFailed] = useState(false);
  const [failedList, setFailedList] = useState<string[]>([]);
  const [switching, setSwitching] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sub, setSub] = useState(arabicSub ? 0 : -1);
  const [cues, setCues] = useState<Cue[]>([]);
  const [cueText, setCueText] = useState("");
  const [style, setStyle] = useState<SubStyle>(DEFAULT_SUB);
  const autoSub = useRef(false);

  const source = sources[index];
  const tracks = useMemo(
    () => [
      ...(arabicSub ? [{ label: "العربية", src: subUrl(arabicSub), lang: "ar" }] : []),
      ...(englishSub ? [{ label: "English", src: subUrl(englishSub), lang: "en" }] : []),
    ],
    [arabicSub, englishSub],
  );
  const activeSub = sub >= 0 ? tracks[sub] : undefined;

  useEffect(() => {
    indexRef.current = index;
  }, [index]);

  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  useEffect(() => {
    menuRef.current = menu;
    if (menu) {
      setShowUi(true);
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
    }
  }, [menu]);

  useEffect(() => {
    cuesRef.current = cues;
    setCueText("");
  }, [cues]);

  // تفعيل الترجمة العربية تلقائياً إن وصلت بعد تركيب المشغّل
  useEffect(() => {
    if (autoSub.current || !arabicSub) return;
    autoSub.current = true;
    setSub((prev) => (prev === -1 ? 0 : prev));
  }, [arabicSub]);

  // استرجاع إعدادات الترجمة المحفوظة
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STYLE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SubStyle>;
      setStyle({
        bg: Math.min(100, Math.max(0, Number(parsed.bg ?? DEFAULT_SUB.bg))),
        size: Math.min(40, Math.max(12, Number(parsed.size ?? DEFAULT_SUB.size))),
        pos: Math.min(35, Math.max(2, Number(parsed.pos ?? DEFAULT_SUB.pos))),
      });
    } catch {
      /* تجاهل */
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STYLE_KEY, JSON.stringify(style));
    } catch {
      /* تجاهل */
    }
  }, [style]);

  const flash = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 4200);
  }, []);

  const poke = useCallback(() => {
    setShowUi(true);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    if (menuRef.current) return;
    hideTimer.current = window.setTimeout(() => setShowUi(false), 3200);
  }, []);

  /** التبديل الذكي: يحفظ الثانية والحالة ثم يكمل من نفس المكان. */
  const switchTo = useCallback(
    (next: number, message?: string) => {
      if (next < 0 || next >= sources.length) return;
      const v = videoRef.current;
      pending.current = {
        time: v && Number.isFinite(v.currentTime) ? v.currentTime : lastTime.current,
        play: playingRef.current,
      };
      indexRef.current = next;
      setIndex(next);
      setReady(false);
      setFailed(false);
      setSwitching(sources[next]?.resolution ?? "");
      if (message) flash(message);
    },
    [sources, flash],
  );

  const handleError = useCallback(() => {
    const currentSource = sources[indexRef.current];
    if (!currentSource) return;
    const nextFailed = failedList.includes(currentSource.videoUrl)
      ? failedList
      : [...failedList, currentSource.videoUrl];
    setFailedList(nextFailed);

    const fallback = pickFallbackQuality(sources, nextFailed, indexRef.current);
    if (fallback >= 0) {
      switchTo(
        fallback,
        `جودة ${currentSource.resolution} غير متاحة — بدّلنا تلقائياً إلى ${sources[fallback].resolution}`,
      );
    } else {
      setFailed(true);
    }
  }, [sources, failedList, switchTo]);

  useEffect(() => {
    const onFs = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // حفظ موضع المشاهدة محلياً
  useEffect(() => {
    const t = window.setInterval(() => {
      const v = videoRef.current;
      if (!v || v.paused || !v.duration || !source) return;
      if (Math.abs(v.currentTime - lastSaved.current) < 8) return;
      lastSaved.current = v.currentTime;
      try {
        window.localStorage.setItem(
          `cinemator:cine:${title}`,
          JSON.stringify({ no: index, position: v.currentTime, duration: v.duration, at: Date.now() }),
        );
      } catch {
        /* تجاهل */
      }
    }, 8000);
    return () => window.clearInterval(t);
  }, [title, index, source]);

  // استئناف ذكي: يكمل من آخر موضع محفوظ
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(`cinemator:cine:${title}`);
      if (!raw) return;
      const data = JSON.parse(raw) as { position?: number; duration?: number; at?: number };
      const pos = Number(data.position ?? 0);
      if (!Number.isFinite(pos) || pos < 45) return;
      if (data.duration && pos > Number(data.duration) - 60) return;
      if (data.at && Date.now() - Number(data.at) > 1000 * 60 * 60 * 24 * 45) return;
      const v = videoRef.current;
      if (v && v.readyState >= 1 && Number.isFinite(v.duration) && v.duration > 0) {
        v.currentTime = Math.min(pos, Math.max(0, v.duration - 0.6));
        setCurrent(pos);
      } else {
        pending.current = { time: pos, play: false };
      }
      flash(`سنكمل من حيث توقفت عند ${fmt(pos)}`);
    } catch {
      /* تجاهل */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title]);

  // محرك الترجمة: تحديث مباشر من عنصر الفيديو (مستقل عن أحداث React)
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const apply = () => {
      const list = cuesRef.current;
      const time = v.currentTime;
      let text = "";
      for (let i = 0; i < list.length; i++) {
        if (time >= list[i].start && time <= list[i].end) {
          text = list[i].text;
          break;
        }
        if (list[i].start > time) break;
      }
      setCueText((prev) => (prev === text ? prev : text));
    };
    v.addEventListener("timeupdate", apply);
    v.addEventListener("seeked", apply);
    v.addEventListener("playing", apply);
    const timer = window.setInterval(apply, 250);
    apply();
    return () => {
      v.removeEventListener("timeupdate", apply);
      v.removeEventListener("seeked", apply);
      v.removeEventListener("playing", apply);
      window.clearInterval(timer);
    };
  }, [index, cues, ready]);

  // جلب ملف الترجمة وتحليله لعرضه بشفافية قابلة للتحكم
  useEffect(() => {
    if (!activeSub?.src) {
      setCues([]);
      return;
    }
    let active = true;
    fetch(activeSub.src, { cache: "no-store" })
      .then((res) => (res.ok ? res.text() : ""))
      .then((text) => {
        if (!active) return;
        setCues(parseVtt(text));
      })
      .catch(() => {
        if (active) setCues([]);
      });
    return () => {
      active = false;
    };
  }, [activeSub?.src]);

  const syncCue = useCallback((time: number) => {
    const list = cuesRef.current;
    if (!list.length) {
      if (cueText) setCueText("");
      return;
    }
    let text = "";
    for (let i = 0; i < list.length; i++) {
      if (time >= list[i].start && time <= list[i].end) {
        text = list[i].text;
        break;
      }
      if (list[i].start > time) break;
    }
    setCueText((prev) => (prev === text ? prev : text));
  }, [cueText]);

  // اختصارات لوحة المفاتيح
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const v = videoRef.current;
      if (!v) return;
      switch (event.key.toLowerCase()) {
        case " ":
        case "k":
          event.preventDefault();
          if (v.paused) v.play().catch(() => {});
          else v.pause();
          break;
        case "arrowright":
          v.currentTime = Math.min(v.duration || 0, v.currentTime + 10);
          break;
        case "arrowleft":
          v.currentTime = Math.max(0, v.currentTime - 10);
          break;
        case "arrowup":
          event.preventDefault();
          v.volume = Math.min(1, Math.round((v.volume + 0.1) * 10) / 10);
          break;
        case "arrowdown":
          event.preventDefault();
          v.volume = Math.max(0, Math.round((v.volume - 0.1) * 10) / 10);
          break;
        case "m":
          v.muted = !v.muted;
          break;
        case "c":
          setSub((prev) => (tracks.length ? ((prev + 2) % (tracks.length + 1)) - 1 : prev));
          break;
        case "f":
          if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
          else shellRef.current?.requestFullscreen().catch(() => {});
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tracks.length]);

  if (!source) {
    return (
      <div className="flex aspect-video items-center justify-center rounded-xl border border-line bg-black text-sm text-fg-muted">
        لا تتوفر لينكات مشاهدة لهذا العمل حالياً.
      </div>
    );
  }

  function togglePlay() {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  }

  function expandPlayer() {
    const shell = shellRef.current;
    if (!shell || document.fullscreenElement) return;
    try {
      const request = shell.requestFullscreen({ navigationUI: "hide" });
      if (request && typeof request.catch === "function") request.catch(() => {});
    } catch {
      /* المتصفح يرفض — نكمل بالحجم العادي */
    }
    try {
      if (window.matchMedia("(pointer: coarse)").matches) {
        const orientation = (screen as unknown as { orientation?: { lock?: (mode: string) => Promise<void> } }).orientation;
        const locked = orientation?.lock?.("landscape");
        if (locked && typeof locked.catch === "function") locked.catch(() => {});
      }
    } catch {
      /* دوران الشاشة غير مدعوم */
    }
  }

  function toggleFull() {
    const shell = shellRef.current;
    if (!shell) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else shell.requestFullscreen().catch(() => {});
  }

  function seek(delta: number) {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + delta));
  }

  const pct = duration > 0 ? (current / duration) * 100 : 0;
  const recommended = defaultIndex;

  return (
    <div
      ref={shellRef}
      className={`player-shell group/player aspect-video w-full overflow-hidden rounded-xl ${showUi ? "" : "controls-hidden"}`}
      onMouseMove={poke}
      onMouseLeave={() => {
        if (playing && !menuRef.current) setShowUi(false);
      }}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("button, input, select, a")) return;
        togglePlay();
      }}
    >
      <video
        key={source.videoUrl}
        ref={videoRef}
        src={videoUrl(source.videoUrl)}
        poster={poster}
        className="h-full w-full bg-black object-cover"
        playsInline
        preload="metadata"
        onClick={(e) => e.stopPropagation()}
        onPlay={() => {
          setPlaying(true);
          poke();
          if (!expandedOnce.current) {
            expandedOnce.current = true;
            expandPlayer();
          }
        }}
        onPause={() => {
          setPlaying(false);
          setShowUi(true);
        }}
        onTimeUpdate={(e) => {
          lastTime.current = e.currentTarget.currentTime;
          setCurrent(e.currentTarget.currentTime);
          syncCue(e.currentTarget.currentTime);
        }}
        onSeeked={(e) => syncCue(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          setDuration(v.duration);
          v.playbackRate = rate;
          v.volume = volumeRef.current;
          v.muted = mutedRef.current;

          const resume = pending.current;
          if (resume) {
            pending.current = null;
            const target = Math.min(resume.time, Math.max(0, (v.duration || 0) - 0.5));
            if (Number.isFinite(target) && target > 0.2) {
              try {
                v.currentTime = target;
              } catch {
                /* تجاهل */
              }
            }
            if (resume.play) v.play().catch(() => {});
          }
          setCurrent(resume?.time ?? 0);
          setReady(true);
          setSwitching("");
        }}
        onVolumeChange={(e) => {
          volumeRef.current = e.currentTarget.volume;
          mutedRef.current = e.currentTarget.muted;
          setVolume(e.currentTarget.volume);
          setMuted(e.currentTarget.muted);
        }}
        onEnded={() => {
          setPlaying(false);
          setShowUi(true);
        }}
        onError={handleError}
        aria-label={title}
      />

      {cueText ? (
        <div
          className="pointer-events-none absolute inset-x-0 z-[15] flex justify-center px-4"
          style={{ bottom: `${style.pos}%` }}
        >
          <span
            dir="auto"
            className="sub-cue max-w-[92%] rounded-lg text-center font-semibold leading-snug text-white"
            style={{
              backgroundColor: `rgba(0,0,0,${(style.bg / 100).toFixed(2)})`,
              fontSize: `${style.size}px`,
              padding: `${Math.round(style.size * 0.18)}px ${Math.round(style.size * 0.5)}px`,
              textShadow: style.bg < 35 ? "0 1px 4px rgba(0,0,0,0.95), 0 0 2px rgba(0,0,0,0.9)" : "0 1px 2px rgba(0,0,0,0.6)",
              whiteSpace: "pre-line",
            }}
          >
            {cueText}
          </span>
        </div>
      ) : null}

      {(!ready || switching) && !failed ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full border border-white/10 bg-black/55 backdrop-blur">
            <Spinner size={30} />
          </span>
        </div>
      ) : null}

      {notice ? (
        <div className="pointer-events-none absolute inset-x-3 top-3 z-30 flex justify-center">
          <span className="flex items-center gap-2 rounded-full border border-white/15 bg-black/80 px-3.5 py-2 text-[0.72rem] font-semibold text-white shadow-xl backdrop-blur">
            <ArrowRightLeft className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
            {notice}
          </span>
        </div>
      ) : null}

      {failed ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/85 px-6 text-center">
          <p className="text-base font-bold text-white">تعذّر تشغيل هذا العمل</p>
          <p className="max-w-sm text-sm text-fg-muted">
            جرّبنا كل الجودات المتاحة ولم تعمل — قد يكون المصدر مشغولاً. أعد المحاولة بعد قليل.
          </p>
          <button
            type="button"
            className="btn btn-white btn-sm mt-2"
            onClick={() => {
              setFailed(false);
              setFailedList([]);
              pending.current = { time: lastTime.current, play: playingRef.current };
              indexRef.current = recommended;
              setIndex(recommended);
              setReady(false);
            }}
          >
            إعادة المحاولة
          </button>
        </div>
      ) : null}

      {!playing && ready && !failed ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            togglePlay();
          }}
          className="absolute inset-0 z-10 flex items-center justify-center"
          aria-label="تشغيل"
        >
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-white/95 text-black shadow-2xl transition-transform hover:scale-105">
            <Play className="h-9 w-9 translate-x-1 fill-current" aria-hidden="true" />
          </span>
        </button>
      ) : null}

      <div
        className={`player-ui absolute inset-x-0 bottom-0 z-20 px-3 pb-3 pt-16 transition-opacity sm:px-5 ${showUi ? "opacity-100" : "opacity-0"}`}
      >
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
              syncCue(t);
            }}
            className="player-range"
            style={{ "--p": `${pct}%` } as React.CSSProperties}
            aria-label="موضع التشغيل"
          />
        </div>

        <div className="flex items-center gap-1 text-white sm:gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              togglePlay();
            }}
            className="icon-btn !h-10 !w-10 text-white"
            aria-label={playing ? "إيقاف" : "تشغيل"}
          >
            {playing ? (
              <Pause className="h-5 w-5 fill-current" aria-hidden="true" />
            ) : (
              <Play className="h-5 w-5 fill-current" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              seek(-10);
            }}
            className="icon-btn hidden !h-10 !w-10 text-white sm:flex"
            aria-label="رجوع ١٠ ثوانٍ"
          >
            <RotateCcw className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              seek(10);
            }}
            className="icon-btn hidden !h-10 !w-10 text-white sm:flex"
            aria-label="تقدّم ١٠ ثوانٍ"
          >
            <RotateCw className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const v = videoRef.current;
              if (v) v.muted = !v.muted;
            }}
            className="icon-btn !h-10 !w-10 text-white"
            aria-label={muted ? "إلغاء الكتم" : "كتم"}
          >
            {muted || volume === 0 ? (
              <VolumeX className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Volume2 className="h-5 w-5" aria-hidden="true" />
            )}
          </button>

          <span className="ms-1 select-none text-[0.7rem] font-semibold tabular-nums text-white/85 sm:text-xs">
            {fmt(current)} <span className="text-white/40">/</span> {fmt(duration)}
          </span>

          <span className="chip ms-1 hidden !border-white/20 !bg-black/40 !py-0.5 !text-[0.65rem] text-white/85 sm:inline-flex">
            <Gauge className="h-3 w-3" aria-hidden="true" /> {source.resolution}
          </span>

          <div className="ms-auto flex items-center gap-0.5 sm:gap-1">
            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenu(menu === "subs" ? null : "subs");
                }}
                className={`icon-btn !h-10 !w-10 text-white ${sub >= 0 ? "!text-brand" : ""}`}
                aria-label="الترجمة"
              >
                <Subtitles className="h-5 w-5" aria-hidden="true" />
              </button>
              {menu === "subs" ? (
                <div
                  className="absolute bottom-[5.4rem] end-0 z-40 w-64 rounded-xl border border-line bg-ink/95 p-2 shadow-2xl backdrop-blur-xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  <p className="px-2 pb-1.5 text-[0.66rem] font-bold uppercase tracking-wider text-fg-muted">الترجمة</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSub(-1);
                      setMenu(null);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-sm text-white hover:bg-white/10"
                  >
                    إيقاف {sub === -1 ? <Check className="h-4 w-4 text-brand" aria-hidden="true" /> : null}
                  </button>
                  {tracks.map((track, i) => (
                    <button
                      key={track.src}
                      type="button"
                      onClick={() => {
                        setSub(i);
                        setMenu(null);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-sm text-white hover:bg-white/10"
                    >
                      {track.label} {sub === i ? <Check className="h-4 w-4 text-brand" aria-hidden="true" /> : null}
                    </button>
                  ))}
                  {!tracks.length ? <p className="px-2 py-1.5 text-xs text-fg-muted">لا توجد ترجمة لهذا العمل.</p> : null}

                  {tracks.length ? (
                    <div className="mt-1.5 space-y-2.5 border-t border-line/70 px-2 pb-1 pt-2.5">
                      <p className="flex items-center gap-1.5 text-[0.62rem] font-bold text-fg-muted">
                        <Type className="h-3 w-3" aria-hidden="true" /> شفافية الخلفية
                        <span className="ms-auto tabular-nums text-white/80">{style.bg}%</span>
                      </p>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={style.bg}
                        onChange={(e) => setStyle((prev) => ({ ...prev, bg: Number(e.target.value) }))}
                        className="w-full"
                        style={{ accentColor: "var(--color-brand)" }}
                        aria-label="شفافية خلفية الترجمة"
                      />
                      <p className="flex items-center gap-1.5 text-[0.62rem] font-bold text-fg-muted">
                        <Type className="h-3 w-3" aria-hidden="true" /> حجم الخط
                        <span className="ms-auto tabular-nums text-white/80">{style.size}px</span>
                      </p>
                      <input
                        type="range"
                        min={12}
                        max={40}
                        step={1}
                        value={style.size}
                        onChange={(e) => setStyle((prev) => ({ ...prev, size: Number(e.target.value) }))}
                        className="w-full"
                        style={{ accentColor: "var(--color-brand)" }}
                        aria-label="حجم خط الترجمة"
                      />
                      <p className="flex items-center gap-1.5 text-[0.62rem] font-bold text-fg-muted">
                        <AlignCenter className="h-3 w-3" aria-hidden="true" /> الموضع
                        <span className="ms-auto tabular-nums text-white/80">{style.pos}%</span>
                      </p>
                      <input
                        type="range"
                        min={2}
                        max={35}
                        step={1}
                        value={style.pos}
                        onChange={(e) => setStyle((prev) => ({ ...prev, pos: Number(e.target.value) }))}
                        className="w-full"
                        style={{ accentColor: "var(--color-brand)" }}
                        aria-label="موضع الترجمة"
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenu(menu === "settings" ? null : "settings");
                }}
                className="icon-btn !h-10 !w-10 text-white"
                aria-label="الإعدادات"
              >
                <Settings
                  className={`h-5 w-5 transition-transform ${menu === "settings" ? "rotate-90" : ""}`}
                  aria-hidden="true"
                />
              </button>
              {menu === "settings" ? (
                <div
                  className="absolute bottom-[5.4rem] end-0 z-40 max-h-[70vh] w-72 overflow-y-auto rounded-xl border border-line bg-ink/95 shadow-2xl backdrop-blur-xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="border-b border-line/70 px-4 py-3">
                    <p className="mb-2 flex items-center gap-1.5 text-[0.66rem] font-bold uppercase tracking-wider text-fg-muted">
                      الجودة
                      <span className="rounded bg-brand/15 px-1.5 py-0.5 text-[0.58rem] font-bold text-brand">
                        تبدأ متوسطة
                      </span>
                    </p>
                    <div className="max-h-44 space-y-0.5 overflow-y-auto">
                      {sources.map((file, i) => {
                        const isFailed = failedList.includes(file.videoUrl);
                        return (
                          <button
                            key={file.videoUrl}
                            type="button"
                            disabled={isFailed}
                            onClick={() => switchTo(i)}
                            className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-sm text-white hover:bg-white/10 ${isFailed ? "opacity-40" : ""}`}
                          >
                            <span className="flex items-center gap-1.5">
                              {file.resolution}
                              {file.resolution === "2160p" ? " (4K)" : ""}
                              {i === recommended ? (
                                <span className="rounded bg-white/12 px-1 py-0.5 text-[0.55rem] font-bold text-white/70">
                                  موصى به
                                </span>
                              ) : null}
                              {isFailed ? (
                                <span className="rounded bg-white/10 px-1 py-0.5 text-[0.55rem] font-bold text-white/50">
                                  غير متاح
                                </span>
                              ) : null}
                            </span>
                            {index === i ? <Check className="h-4 w-4 text-brand" aria-hidden="true" /> : null}
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-2 flex items-center gap-1 text-[0.62rem] leading-relaxed text-fg-muted">
                      <Sparkles className="h-3 w-3 text-brand" aria-hidden="true" />
                      التبديل يكمل من نفس الثانية دون إعادة.
                    </p>
                  </div>

                  <div className="px-4 py-3">
                    <p className="mb-2 text-[0.66rem] font-bold uppercase tracking-wider text-fg-muted">سرعة التشغيل</p>
                    <div className="flex flex-wrap gap-1.5">
                      {SPEEDS.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => {
                            const v = videoRef.current;
                            if (v) v.playbackRate = s;
                            setRate(s);
                          }}
                          className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${rate === s ? "border-brand bg-brand/15 text-white" : "border-line text-fg-dim hover:text-white"}`}
                        >
                          {s}×
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleFull();
              }}
              className="icon-btn !h-10 !w-10 text-white"
              aria-label={full ? "إنهاء ملء الشاشة" : "ملء الشاشة"}
            >
              {full ? (
                <Minimize className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Maximize className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
