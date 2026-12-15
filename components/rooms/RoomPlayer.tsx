"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Gauge, Maximize, Minimize, Pause, Play, RotateCcw, RotateCw, Subtitles, Volume2, VolumeX } from "lucide-react";
import { pickDefaultQuality, videoUrl } from "@/lib/cinemana";
import { fmtTime, type RoomState } from "@/lib/social";
import { Spinner } from "@/components/Spinner";

type Src = { resolution?: string; videoUrl?: string; container?: string; name?: string; quality?: string };

interface Props {
  code: string;
  title: string;
  poster?: string;
  sources: Src[];
  state: RoomState;
  isHost: boolean;
  hostName: string;
  subAr?: string;
  subEn?: string;
  onHostState: (state: { playing?: boolean; position?: number; rate?: number }) => void;
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export function RoomPlayer({ title, poster, sources, state, isHost, hostName, subAr, subEn, onHostState }: Props) {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const offsetRef = useRef(0);
  const stateRef = useRef(state);
  const hostRef = useRef(isHost);
  const beatRef = useRef(0);
  const expanded = useRef(false);
  const needGestureRef = useRef(false);

  const files = (sources ?? []).filter((s) => s?.videoUrl) as Array<{ resolution: string; videoUrl: string; container?: string; name?: string }>;
  const [index, setIndex] = useState(() => (files.length ? pickDefaultQuality(files as never) : 0));
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [needGesture, setNeedGesture] = useState(false);
  const [showUi, setShowUi] = useState(true);
  const [full, setFull] = useState(false);
  const [subsOn, setSubsOn] = useState(false);
  const [drift, setDrift] = useState(0);
  const source = files[index];

  hostRef.current = isHost;
  needGestureRef.current = needGesture;

  useEffect(() => {
    stateRef.current = state;
    const sample = state.serverTime - Date.now();
    offsetRef.current = offsetRef.current ? offsetRef.current * 0.65 + sample * 0.35 : sample;
  }, [state]);

  /* حلقة مزامنة دقيقة: تصحيح ناعم بسرعة التشغيل ثم قفزة عند الانحراف الكبير */
  useEffect(() => {
    if (isHost) return;
    let raf = 0;
    const loop = () => {
      const v = videoRef.current;
      const s = stateRef.current;
      if (v && v.readyState >= 1 && s) {
        const serverNow = Date.now() + offsetRef.current;
        const target = s.position + (s.playing ? Math.max(0, (serverNow - s.at) / 1000) * (s.rate || 1) : 0);
        if (!s.playing) {
          if (!v.paused) v.pause();
          if (Math.abs(v.currentTime - s.position) > 0.45) {
            try {
              v.currentTime = Math.max(0, s.position);
            } catch {
              /* تجاهل */
            }
          }
        } else {
          if (v.paused && !needGestureRef.current) v.play().catch(() => setNeedGesture(true));
          const d = v.currentTime - target;
          setDrift(d);
          if (Math.abs(d) > 1.1) {
            try {
              v.currentTime = Math.max(0, target);
            } catch {
              /* تجاهل */
            }
            v.playbackRate = s.rate || 1;
          } else {
            const factor = Math.max(-0.1, Math.min(0.1, -d * 0.45));
            v.playbackRate = Math.max(0.85, Math.min(1.2, (s.rate || 1) * (1 + factor)));
          }
        }
      }
      raf = window.requestAnimationFrame(loop);
    };
    raf = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(raf);
  }, [isHost]);

  /* نبض المضيف: يرسل الموضع كل ثانية ليبقى الجميع على نفس اللحظة */
  useEffect(() => {
    if (!isHost) return;
    const timer = window.setInterval(() => {
      const v = videoRef.current;
      if (!v || v.paused) return;
      const stamp = Date.now();
      if (stamp - beatRef.current < 800) return;
      beatRef.current = stamp;
      onHostState({ playing: true, position: v.currentTime, rate: v.playbackRate || 1 });
    }, 900);
    return () => window.clearInterval(timer);
  }, [isHost, onHostState]);

  useEffect(() => {
    const onFs = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const applyTracks = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    const tracks = v.textTracks;
    for (let i = 0; i < tracks.length; i++) tracks[i].mode = subsOn ? "showing" : "hidden";
  }, [subsOn]);

  useEffect(applyTracks, [applyTracks, index]);

  const post = (next: { playing?: boolean; position?: number; rate?: number }) => {
    if (!hostRef.current) return;
    const v = videoRef.current;
    onHostState({ playing: next.playing, position: next.position ?? v?.currentTime ?? 0, rate: next.rate ?? (v?.playbackRate || 1) });
  };

  const toggle = () => {
    const v = videoRef.current;
    if (!v) return;
    if (hostRef.current) {
      if (v.paused) {
        v.play().catch(() => {});
        post({ playing: true, position: v.currentTime });
      } else {
        v.pause();
        post({ playing: false, position: v.currentTime });
      }
    } else if (v.paused) {
      v.play().then(() => setNeedGesture(false)).catch(() => setNeedGesture(true));
    } else {
      v.pause();
    }
  };

  const seek = (delta: number) => {
    const v = videoRef.current;
    if (!v) return;
    const target = Math.max(0, Math.min(v.duration || 0, v.currentTime + delta));
    v.currentTime = target;
    if (hostRef.current) post({ position: target });
  };

  const resync = () => {
    const v = videoRef.current;
    if (!v) return;
    const serverNow = Date.now() + offsetRef.current;
    const s = stateRef.current;
    v.currentTime = Math.max(0, s.position + (s.playing ? ((serverNow - s.at) / 1000) * s.rate : 0));
  };

  const toggleFull = () => {
    const shell = shellRef.current;
    if (!shell) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else shell.requestFullscreen().catch(() => {});
  };

  if (!source) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-2xl border border-line bg-black text-sm text-fg-muted">
        لم يختر المضيف محتوى بعد.
      </div>
    );
  }

  const pct = duration > 0 ? (current / duration) * 100 : 0;

  return (
    <div
      ref={shellRef}
      className="player-shell group/player relative aspect-video w-full overflow-hidden rounded-2xl bg-black"
      onMouseMove={() => setShowUi(true)}
      onMouseLeave={() => playing && setShowUi(false)}
    >
      <video
        key={source.videoUrl}
        ref={videoRef}
        src={videoUrl(source.videoUrl)}
        poster={poster}
        playsInline
        preload="auto"
        crossOrigin="anonymous"
        className="h-full w-full object-contain"
        onPlay={() => {
          setPlaying(true);
          if (!hostRef.current && !expanded.current) setNeedGesture(false);
          if (!expanded.current) {
            expanded.current = true;
            const shell = shellRef.current;
            if (shell && !document.fullscreenElement) {
              const req = shell.requestFullscreen?.({ navigationUI: "hide" });
              if (req && typeof req.catch === "function") req.catch(() => {});
              const orientation = (screen as unknown as { orientation?: { lock?: (m: string) => Promise<void> } }).orientation;
              if (window.matchMedia("(pointer: coarse)").matches) {
                const lock = orientation?.lock?.("landscape");
                if (lock && typeof lock.catch === "function") lock.catch(() => {});
              }
            }
          }
        }}
        onPause={() => {
          setPlaying(false);
          setShowUi(true);
        }}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration);
          setReady(true);
          applyTracks();
          if (!hostRef.current) {
            const s = stateRef.current;
            const serverNow = Date.now() + offsetRef.current;
            const target = s.position + (s.playing ? ((serverNow - s.at) / 1000) * s.rate : 0);
            if (target > 0 && Math.abs(e.currentTarget.currentTime - target) > 0.6) e.currentTarget.currentTime = target;
          }
        }}
        onVolumeChange={(e) => {
          setVolume(e.currentTarget.volume);
          setMuted(e.currentTarget.muted);
        }}
        onClick={toggle}
      >
        {subAr ? <track kind="subtitles" src={subAr} srcLang="ar" label="العربية" /> : null}
        {subEn ? <track kind="subtitles" src={subEn} srcLang="en" label="English" /> : null}
      </video>

      {!ready ? (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/60 backdrop-blur">
            <Spinner size={34} />
          </span>
        </div>
      ) : null}

      {needGesture && !isHost ? (
        <button type="button" onClick={toggle} className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/70">
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-white text-black shadow-2xl">
            <Play className="h-9 w-9 translate-x-1 fill-current" aria-hidden="true" />
          </span>
          <span className="text-xs font-bold text-white">اضغط للانضمام إلى المشاهدة</span>
        </button>
      ) : null}

      <span className="pointer-events-none absolute end-3 top-3 z-20 rounded-full bg-black/60 px-2.5 py-1 text-[0.6rem] font-bold text-white/85 backdrop-blur">
        {isHost ? "أنت المضيف — تحكم كامل" : `المضيف ${hostName}`}
        {!isHost ? <span className="ms-1 text-emerald-300">مزامنة لحظية</span> : null}
      </span>

      <div className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 to-transparent px-3 pb-3 pt-14 transition-opacity sm:px-4 ${showUi ? "opacity-100" : "opacity-0"}`}>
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
          onPointerUp={() => {
            if (isHost) post({ position: videoRef.current?.currentTime ?? 0 });
          }}
          className="player-range mb-2 w-full"
          style={{ "--p": `${pct}%` } as React.CSSProperties}
          aria-label="موضع التشغيل"
        />
        <div className="flex items-center gap-1.5 text-white">
          <button type="button" onClick={toggle} className="icon-btn !h-9 !w-9" aria-label="تشغيل/إيقاف">
            {playing ? <Pause className="h-5 w-5 fill-current" aria-hidden="true" /> : <Play className="h-5 w-5 fill-current" aria-hidden="true" />}
          </button>
          <button type="button" onClick={() => seek(-10)} className="icon-btn hidden !h-9 !w-9 sm:flex" aria-label="رجوع 10">
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => seek(10)} className="icon-btn hidden !h-9 !w-9 sm:flex" aria-label="تقدّم 10">
            <RotateCw className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              const v = videoRef.current;
              if (v) v.muted = !v.muted;
            }}
            className="icon-btn !h-9 !w-9"
            aria-label="كتم"
          >
            {muted || volume === 0 ? <VolumeX className="h-4.5 w-4.5" aria-hidden="true" /> : <Volume2 className="h-4.5 w-4.5" aria-hidden="true" />}
          </button>
          <span className="ms-1 text-[0.7rem] font-semibold tabular-nums text-white/85">
            {fmtTime(current)} <span className="text-white/40">/</span> {fmtTime(duration)}
          </span>
          {!isHost ? (
            <button type="button" onClick={resync} className="ms-1 rounded-md border border-white/20 bg-black/40 px-1.5 py-0.5 text-[0.6rem] font-bold" title={`انحراف ${drift.toFixed(2)} ث`}>
              مزامنة الآن
            </button>
          ) : null}

          <div className="ms-auto flex items-center gap-1">
            {subAr || subEn ? (
              <button
                type="button"
                onClick={() => setSubsOn((v) => !v)}
                className={`flex h-8 items-center gap-1 rounded-md border px-1.5 text-[0.6rem] font-bold ${subsOn ? "border-brand bg-brand/25 text-white" : "border-white/20 bg-black/40 text-white/80"}`}
                aria-label="الترجمة"
              >
                <Subtitles className="h-3.5 w-3.5" aria-hidden="true" /> CC
              </button>
            ) : null}
            <label className="flex items-center gap-1 rounded-md border border-white/20 bg-black/40 px-1.5 py-0.5 text-[0.65rem] font-bold">
              <Gauge className="h-3 w-3" aria-hidden="true" />
              <select
                value={index}
                onChange={(e) => {
                  const at = videoRef.current?.currentTime ?? 0;
                  setIndex(Number(e.target.value));
                  window.setTimeout(() => {
                    const v = videoRef.current;
                    if (v) v.currentTime = at;
                  }, 350);
                }}
                className="bg-transparent text-white outline-none"
                aria-label="الجودة"
              >
                {files.map((file, i) => (
                  <option key={file.videoUrl} value={i} className="text-black">
                    {file.resolution}
                  </option>
                ))}
              </select>
            </label>
            {isHost ? (
              <select
                value={state.rate}
                onChange={(e) => {
                  const rate = Number(e.target.value);
                  const v = videoRef.current;
                  if (v) v.playbackRate = rate;
                  post({ rate });
                }}
                className="rounded-md border border-white/20 bg-black/40 px-1.5 py-0.5 text-[0.65rem] font-bold text-white outline-none"
                aria-label="السرعة"
              >
                {SPEEDS.map((s) => (
                  <option key={s} value={s} className="text-black">
                    {s}×
                  </option>
                ))}
              </select>
            ) : null}
            <button type="button" onClick={toggleFull} className="icon-btn !h-9 !w-9" aria-label="ملء الشاشة">
              {full ? <Minimize className="h-5 w-5" aria-hidden="true" /> : <Maximize className="h-5 w-5" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>
      <span className="sr-only">{title}</span>
    </div>
  );
}
