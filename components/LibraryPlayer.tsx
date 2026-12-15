"use client";

/* مشغّل مكتبة الموقع (المصادر غير سينمانا): HLS حقيقي مع كل مستويات الجودة
   الموجودة في المانيفست، وترجمة شفافة قابلة للتحكم (خلفية/حجم/موضع).
   لا يفرض الترجمة: تبدأ مغلقة ويمكن تشغيلها/إيقافها في أي وقت. */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Spinner } from "@/components/Spinner";
import Hls from "hls.js";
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
  X,
  Layers3,
} from "lucide-react";
import { getStream } from "@/lib/api-client";
import {
  DEFAULT_SUB_STYLE,
  cueAt,
  parseCues,
  proxySubtitle,
  readStyle,
  saveStyle,
  type Cue,
  type SubStyle,
} from "@/lib/subtitles";

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const STORE_KEY = "cinemator:library";

const isM3u8 = (u: string) => /\.m3u8($|\?)/i.test(u) || u.includes("m3u8");
/** كل بث HLS يمرّ عبر وسيطنا: سياسة CSP تمنع الاتصال المباشر بالمصادر الخارجية. */
const playableUrl = (u: string) => (isM3u8(u) ? `/api/hls?url=${encodeURIComponent(u)}` : u);

interface LibraryPlayerProps {
  realid: string;
  /** مصدر مباشر (تشخيص/اختبار) يتجاوز جلب المكتبة */
  srcOverride?: string;
  title: string;
  poster?: string;
  episodeLabel?: string;
  onClose?: () => void;
}

interface Level {
  index: number;
  label: string;
  bitrate: number;
}

interface Track {
  index: number;
  label: string;
  lang: string;
  url: string;
}

function fmt(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const s = Math.floor(seconds % 60);
  const m = Math.floor((seconds / 60) % 60);
  const h = Math.floor(seconds / 3600);
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

function labelFor(height: number, bitrate: number): string {
  if (height >= 2000) return "2160p";
  if (height) return `${height}p`;
  const kbps = Math.round(bitrate / 1000);
  return kbps > 0 ? `${kbps} kbps` : "مستوى";
}

export function LibraryPlayer({ realid, title, poster, episodeLabel, onClose, srcOverride }: LibraryPlayerProps) {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const expandedOnce = useRef(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimer = useRef<number | null>(null);
  const noticeTimer = useRef<number | null>(null);
  const menuRef = useRef<"settings" | "subs" | null>(null);

  const [src, setSrc] = useState("");
  const [state, setState] = useState<"loading" | "ready" | "empty" | "error">("loading");
  const [message, setMessage] = useState("");
  const [levels, setLevels] = useState<Level[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [menu, setMenu] = useState<"settings" | "subs" | null>(null);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [full, setFull] = useState(false);
  const [showUi, setShowUi] = useState(true);
  const [autoQuality, setAutoQuality] = useState(true);
  const [activeLevel, setActiveLevel] = useState(-1);
  const [notice, setNotice] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  // الترجمة: مغلقة افتراضياً — لا فرض
  const [sub, setSub] = useState(-1);
  const [cues, setCues] = useState<Cue[]>([]);
  const [cueText, setCueText] = useState("");
  const [style, setStyle] = useState<SubStyle>(DEFAULT_SUB_STYLE);

  useEffect(() => {
    setStyle(readStyle());
  }, []);

  useEffect(() => {
    saveStyle(style);
  }, [style]);

  useEffect(() => {
    menuRef.current = menu;
    if (menu) {
      setShowUi(true);
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
    }
  }, [menu]);

  const flash = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 4200);
  }, []);

  const poke = useCallback(() => {
    setShowUi(true);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    if (menuRef.current) return;
    hideTimer.current = window.setTimeout(() => setShowUi(false), 3200);
  }, []);

  // جلب رابط البث من المكتبة
  useEffect(() => {
    if (srcOverride) {
      setSrc(playableUrl(srcOverride));
      setState("ready");
      return;
    }

    const controller = new AbortController();
    let active = true;
    setState("loading");
    setMessage("");
    setReady(false);

    getStream(realid, controller.signal)
      .then((info) => {
        if (!active) return;
        if (!info?.url) {
          setState("empty");
          setMessage("لا يوجد مصدر بث لهذا العمل في المكتبة.");
          return;
        }
        try {
          const parsed = new URL(info.url);
          if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            setState("empty");
            return;
          }
        } catch {
          setState("empty");
          return;
        }
        setSrc(playableUrl(info.url));
        setState("ready");
      })
      .catch(() => {
        if (!active) return;
        setState("error");
        setMessage("تعذّر الوصول إلى مكتبة المشاهدة الآن.");
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [realid, srcOverride]);

  // ربط HLS: مستويات الجودة + مسارات الترجمة من المانيفست
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;
    let cancelled = false;
    setFailed(false);
    setReady(false);
    setLevels([]);
    setTracks([]);
    setCues([]);
    setCueText("");
    setSub(-1);

    const isHls = src.includes("/api/hls") || isM3u8(src);

    if (!isHls) {
      video.src = src;
      setReady(true);
      return () => {
        video.removeAttribute("src");
        try {
          video.load();
        } catch {
          /* تجاهل */
        }
      };
    }

    let hls: Hls | null = null;
    if (Hls.isSupported()) {
      hls = new Hls({ enableWorker: true, lowLatencyMode: false, capLevelToPlayerSize: false });
      hlsRef.current = hls;
      hls.loadSource(src);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (cancelled || !hls) return;
        setReady(true);
        const list = hls.levels
          .map((l, i) => ({ index: i, label: labelFor(l.height ?? 0, l.bitrate ?? 0), bitrate: l.bitrate ?? 0 }))
          .sort((a, b) => b.bitrate - a.bitrate);
        setLevels(list);
        const subs = (hls.subtitleTracks ?? []).map((t, i) => ({
          index: i,
          label: t.name || t.lang || `ترجمة ${i + 1}`,
          lang: t.lang ?? "",
          url: t.url ?? "",
        }));
        setTracks(subs);
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_e, data) => {
        if (!cancelled) setActiveLevel(data.level);
      });

      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (cancelled || !data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          try {
            hls?.startLoad();
            return;
          } catch {
            /* تجاهل */
          }
        }
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          try {
            hls?.recoverMediaError();
            return;
          } catch {
            /* تجاهل */
          }
        }
        setFailed(true);
      });
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = src;
      setReady(true);
    } else {
      setFailed(true);
    }

    return () => {
      cancelled = true;
      if (hls) {
        hls.destroy();
        hls = null;
        hlsRef.current = null;
      }
      video.removeAttribute("src");
      try {
        video.load();
      } catch {
        /* تجاهل */
      }
    };
  }, [src]);

  // جلب ملف الترجمة المختار (يمرّ عبر محوّل SRT→VTT)
  useEffect(() => {
    if (sub < 0) {
      setCues([]);
      setCueText("");
      return;
    }
    const track = tracks[sub];
    if (!track?.url) {
      setCues([]);
      return;
    }
    let active = true;
    fetch(proxySubtitle(track.url), { cache: "no-store" })
      .then((res) => (res.ok ? res.text() : ""))
      .then((text) => {
        if (active) setCues(parseCues(text));
      })
      .catch(() => {
        if (active) setCues([]);
      });
    return () => {
      active = false;
    };
  }, [sub, tracks]);

  // محرك عرض الترجمة
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const apply = () => {
      const text = cueAt(cues, video.currentTime);
      setCueText((prev) => (prev === text ? prev : text));
    };
    video.addEventListener("timeupdate", apply);
    video.addEventListener("seeked", apply);
    video.addEventListener("playing", apply);
    const timer = window.setInterval(apply, 250);
    apply();
    return () => {
      video.removeEventListener("timeupdate", apply);
      video.removeEventListener("seeked", apply);
      video.removeEventListener("playing", apply);
      window.clearInterval(timer);
    };
  }, [cues]);

  // حالة ملء الشاشة
  useEffect(() => {
    const onFs = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // حفظ/استئناف الموضع محلياً

  useEffect(() => {
    const timer = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || video.paused || !video.duration) return;
      try {
        localStorage.setItem(
          `${STORE_KEY}:${realid}`,
          JSON.stringify({ t: video.currentTime, d: video.duration, at: Date.now() }),
        );
      } catch {
        /* تجاهل */
      }
    }, 8000);
    return () => window.clearInterval(timer);
  }, [realid]);

  const resumeOnce = useRef(false);
  useEffect(() => {
    if (resumeOnce.current) return;
    const video = videoRef.current;
    if (!video) return;
    resumeOnce.current = true;
    try {
      const raw = localStorage.getItem(`${STORE_KEY}:${realid}`);
      if (!raw) return;
      const data = JSON.parse(raw) as { t?: number; d?: number; at?: number };
      const pos = Number(data.t ?? 0);
      if (!Number.isFinite(pos) || pos < 45) return;
      if (data.d && pos > Number(data.d) - 60) return;
      const apply = () => {
        if (Number.isFinite(video.duration) && video.duration > pos) {
          video.currentTime = pos;
          flash(`سنكمل من حيث توقفت عند ${fmt(pos)}`);
        }
      };
      if (video.readyState >= 1) apply();
      else video.addEventListener("loadedmetadata", apply, { once: true });
    } catch {
      /* تجاهل */
    }
  }, [realid, flash]);

  // اختصارات لوحة المفاتيح
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const video = videoRef.current;
      if (!video) return;
      switch (event.key.toLowerCase()) {
        case " ":
        case "k":
          event.preventDefault();
          if (video.paused) video.play().catch(() => {});
          else video.pause();
          break;
        case "arrowright":
          video.currentTime = Math.min(video.duration || 0, video.currentTime + 10);
          break;
        case "arrowleft":
          video.currentTime = Math.max(0, video.currentTime - 10);
          break;
        case "m":
          video.muted = !video.muted;
          break;
        case "c":
          setSub((prev) => (tracks.length ? (prev + 2) % (tracks.length + 1) - 1 : -1));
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

  const qualityLabel = useMemo(() => {
    if (autoQuality) {
      const current = levels.find((l) => l.index === activeLevel);
      return current ? `تلقائي · ${current.label}` : "تلقائي";
    }
    const chosen = levels.find((l) => l.index === activeLevel);
    return chosen?.label ?? "—";
  }, [autoQuality, activeLevel, levels]);

  function togglePlay() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) video.play().catch(() => setFailed(true));
    else video.pause();
  }

  function expandPlayer() {
    const shell = shellRef.current;
    if (!shell || document.fullscreenElement) return;
    try {
      const request = shell.requestFullscreen({ navigationUI: "hide" });
      if (request && typeof request.catch === "function") request.catch(() => {});
    } catch {
      /* تجاهل */
    }
    try {
      if (window.matchMedia("(pointer: coarse)").matches) {
        const orientation = (screen as unknown as { orientation?: { lock?: (mode: string) => Promise<void> } }).orientation;
        const locked = orientation?.lock?.("landscape");
        if (locked && typeof locked.catch === "function") locked.catch(() => {});
      }
    } catch {
      /* تجاهل */
    }
  }

  function toggleFull() {
    const shell = shellRef.current;
    if (!shell) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else shell.requestFullscreen().catch(() => {});
  }

  function seek(delta: number) {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + delta));
  }

  function chooseLevel(index: number) {
    const hls = hlsRef.current;
    if (!hls) {
      flash("هذا المصدر لا يدعم تبديل الجودة.");
      return;
    }
    try {
      hls.currentLevel = index;
      setAutoQuality(false);
      setActiveLevel(index);
      const level = levels.find((l) => l.index === index);
      flash(`الجودة: ${level?.label ?? index} — يكمل من نفس اللحظة`);
    } catch {
      flash("تعذّر تبديل الجودة، أعدنا الوضع التلقائي.");
      hls.currentLevel = -1;
      setAutoQuality(true);
    }
  }

  function chooseAuto() {
    const hls = hlsRef.current;
    if (hls) hls.currentLevel = -1;
    setAutoQuality(true);
    flash("الجودة التلقائية حسب سرعة الاتصال");
  }

  const pct = duration > 0 ? (current / duration) * 100 : 0;

  if (state === "loading") {
    return (
      <div className="player-shell flex aspect-video w-full items-center justify-center rounded-xl border border-line bg-black text-sm text-fg-muted">
<Spinner size={38} />
      </div>
    );
  }

  if (state === "empty" || state === "error") {
    return (
      <div className="player-shell flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-xl border border-line bg-black px-6 text-center">
        <p className="text-base font-bold text-white">لا يوجد مصدر مشاهدة</p>
        <p className="max-w-sm text-sm text-fg-muted">{message || "هذا العمل بلا رابط بث في المكتبة."}</p>
        {onClose ? (
          <button type="button" onClick={onClose} className="btn btn-white btn-sm mt-2">
            رجوع
          </button>
        ) : null}
      </div>
    );
  }

  if (!src) return null;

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
        ref={videoRef}
        poster={poster}
        className="h-full w-full bg-black object-cover"
        playsInline
        preload="metadata"
        crossOrigin="anonymous"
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
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration);
          e.currentTarget.playbackRate = rate;
        }}
        onVolumeChange={(e) => {
          setVolume(e.currentTarget.volume);
          setMuted(e.currentTarget.muted);
        }}
        onEnded={() => {
          setPlaying(false);
          setShowUi(true);
        }}
        aria-label={title}
      />

      {cueText ? (
        <div
          className="pointer-events-none absolute inset-x-0 z-[15] flex justify-center px-4"
          style={{ bottom: `${style.pos}%` }}
        >
          <span
            dir="auto"
            className="max-w-[92%] rounded-lg text-center font-semibold leading-snug text-white"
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

      {!ready && !failed ? (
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
          <p className="text-base font-bold text-white">تعذّر تشغيل هذا المصدر</p>
          <p className="max-w-sm text-sm text-fg-muted">جرّب الجودة التلقائية أو أعد فتح العمل بعد قليل.</p>
          <button
            type="button"
            className="btn btn-white btn-sm mt-2"
            onClick={() => {
              setFailed(false);
              const video = videoRef.current;
              const hls = hlsRef.current;
              if (hls) {
                hls.currentLevel = -1;
                hls.startLoad();
              } else if (video) {
                video.load();
              }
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

      {onClose ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          className={`absolute end-3 top-3 z-30 icon-btn !h-9 !w-9 bg-black/60 text-white backdrop-blur transition-opacity ${showUi ? "opacity-100" : "opacity-0"}`}
          aria-label="إغلاق المشغّل"
        >
          <X className="h-4.5 w-4.5" aria-hidden="true" />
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
              const video = videoRef.current;
              const t = Number(e.target.value);
              if (video) video.currentTime = t;
              setCurrent(t);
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
              const video = videoRef.current;
              if (video) video.muted = !video.muted;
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
            <Gauge className="h-3 w-3" aria-hidden="true" /> {qualityLabel}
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
                  <p className="px-2 pb-1.5 text-[0.66rem] font-bold uppercase tracking-wider text-fg-muted">
                    الترجمة {tracks.length ? `(${tracks.length})` : ""}
                  </p>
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
                      key={`${track.index}-${track.lang}`}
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
                  {!tracks.length ? (
                    <p className="px-2 py-1.5 text-xs text-fg-muted">هذا المصدر لا يوفّر ملفات ترجمة.</p>
                  ) : null}

                  {tracks.length && sub >= 0 ? (
                    <div className="mt-1.5 space-y-2.5 border-t border-line/70 px-2 pb-1 pt-2.5">
                      <div>
                        <p className="flex items-center justify-between text-[0.62rem] font-semibold text-fg-dim">
                          <span>شفافية الخلفية</span>
                          <span className="tabular-nums text-white/80">{style.bg}%</span>
                        </p>
                        <input
                          type="range" min={0} max={100} step={1} value={style.bg}
                          onChange={(e) => setStyle((prev) => ({ ...prev, bg: Number(e.target.value) }))}
                          className="mt-1 w-full" style={{ accentColor: "var(--color-brand)" }}
                          aria-label="شفافية خلفية الترجمة"
                        />
                      </div>
                      <div>
                        <p className="flex items-center justify-between text-[0.62rem] font-semibold text-fg-dim">
                          <span className="flex items-center gap-1"><Type className="h-3 w-3" aria-hidden="true" /> حجم الخط</span>
                          <span className="tabular-nums text-white/80">{style.size}px</span>
                        </p>
                        <input
                          type="range" min={12} max={40} step={1} value={style.size}
                          onChange={(e) => setStyle((prev) => ({ ...prev, size: Number(e.target.value) }))}
                          className="mt-1 w-full" style={{ accentColor: "var(--color-brand)" }}
                          aria-label="حجم خط الترجمة"
                        />
                      </div>
                      <div>
                        <p className="flex items-center justify-between text-[0.62rem] font-semibold text-fg-dim">
                          <span className="flex items-center gap-1"><AlignCenter className="h-3 w-3" aria-hidden="true" /> الموضع</span>
                          <span className="tabular-nums text-white/80">{style.pos}%</span>
                        </p>
                        <input
                          type="range" min={2} max={35} step={1} value={style.pos}
                          onChange={(e) => setStyle((prev) => ({ ...prev, pos: Number(e.target.value) }))}
                          className="mt-1 w-full" style={{ accentColor: "var(--color-brand)" }}
                          aria-label="موضع الترجمة"
                        />
                      </div>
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
                      <Layers3 className="h-3.5 w-3.5" aria-hidden="true" /> الجودة
                      <span className="ms-auto rounded bg-brand/15 px-1.5 py-0.5 text-[0.55rem] font-bold normal-case tracking-normal text-brand">
                        {levels.length ? `${levels.length} مستوى` : "حسب المصدر"}
                      </span>
                    </p>
                    <div className="max-h-44 space-y-0.5 overflow-y-auto">
                      <button
                        type="button"
                        onClick={chooseAuto}
                        className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-sm text-white hover:bg-white/10"
                      >
                        <span className="flex items-center gap-1.5">
                          تلقائي
                          <span className="rounded bg-white/12 px-1 py-0.5 text-[0.55rem] font-bold text-white/70">
                            موصى به
                          </span>
                        </span>
                        {autoQuality ? <Check className="h-4 w-4 text-brand" aria-hidden="true" /> : null}
                      </button>
                      {levels.map((level) => (
                        <button
                          key={level.index}
                          type="button"
                          onClick={() => chooseLevel(level.index)}
                          className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-sm text-white hover:bg-white/10"
                        >
                          <span>{level.label}</span>
                          {!autoQuality && activeLevel === level.index ? (
                            <Check className="h-4 w-4 text-brand" aria-hidden="true" />
                          ) : null}
                        </button>
                      ))}
                      {!levels.length ? (
                        <p className="px-2 py-1.5 text-[0.7rem] leading-relaxed text-fg-muted">
                          المصدر يبث مستوى واحداً فقط — لا توجد جودات متعددة.
                        </p>
                      ) : null}
                    </div>
                    <p className="mt-2 flex items-center gap-1 text-[0.62rem] leading-relaxed text-fg-muted">
                      <Sparkles className="h-3 w-3 text-brand" aria-hidden="true" />
                      تبديل الجودة يكمل من نفس اللحظة دون إعادة.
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
                            const video = videoRef.current;
                            if (video) video.playbackRate = s;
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

      {episodeLabel ? (
        <span className="pointer-events-none absolute start-3 top-3 z-10 rounded-md bg-black/60 px-2 py-1 text-[0.65rem] font-bold text-white/90 backdrop-blur">
          {episodeLabel}
        </span>
      ) : null}
    </div>
  );
}
