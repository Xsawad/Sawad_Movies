"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  Copy,
  Crown,
  DoorClosed,
  Film,
  Link2,
  Lock,
  MessageCircle,
  Mic,
  MicOff,
  Pause,
  QrCode,
  Send,
  Settings2,
  Shield,
  SlidersHorizontal,
  Square,
  Unlock,
  UserMinus,
  Users,
  X,
} from "lucide-react";
import { useSession } from "@/components/auth/SessionProvider";
import { api, fmtTime, type RoomInfo, type RoomMember, type RoomMessage, type RoomState } from "@/lib/social";
import { cineFiles, cineSearch, cineTranslations, thumbUrl, type CineItem } from "@/lib/cinemana";
import { RoomPlayer } from "./RoomPlayer";
import { MediaPicker } from "./MediaPicker";
import { Avatar } from "@/components/Avatar";
import { Spinner } from "@/components/Spinner";
import { cn } from "@/lib/utils";

interface ChatPrefs {
  font: "sm" | "md" | "lg";
  compact: boolean;
  timestamps: boolean;
  sound: boolean;
  enterSend: boolean;
}

const CHAT_DEFAULTS: ChatPrefs = { font: "md", compact: false, timestamps: true, sound: true, enterSend: true };

function readChat(): ChatPrefs {
  try {
    return { ...CHAT_DEFAULTS, ...(JSON.parse(localStorage.getItem("ct:chat") ?? "{}") as Partial<ChatPrefs>) };
  } catch {
    return CHAT_DEFAULTS;
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("audio_read_failed"));
    reader.readAsDataURL(blob);
  });
}

export function RoomView({ code }: { code: string }) {
  const { user, loading, openAuth } = useSession();
  const router = useRouter();

  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [state, setState] = useState<RoomState>({ playing: false, position: 0, rate: 1, at: Date.now(), serverTime: Date.now() });
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [text, setText] = useState("");
  const [tab, setTab] = useState<"chat" | "people" | "invite" | "settings">("chat");
  const [copied, setCopied] = useState(false);
  const [picker, setPicker] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [chat, setChat] = useState<ChatPrefs>(CHAT_DEFAULTS);

  const [recording, setRecording] = useState(false);
  const [live, setLive] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);

  const sinceRef = useRef(0);
  const chatRef = useRef<HTMLDivElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedRef = useRef(0);
  const liveModeRef = useRef(false);
  const playedRef = useRef<Set<number>>(new Set());
  const queueRef = useRef<number[]>([]);
  const playingRef = useRef(false);

  const isHost = Boolean(room && user && room.hostId === user.id);

  useEffect(() => {
    setChat(readChat());
  }, []);

  const patchChat = useCallback((next: Partial<ChatPrefs>) => {
    setChat((prev) => {
      const merged = { ...prev, ...next };
      try {
        localStorage.setItem("ct:chat", JSON.stringify(merged));
      } catch {
        /* تجاهل */
      }
      return merged;
    });
  }, []);

  /* الانضمام */
  useEffect(() => {
    if (loading) return;
    if (!user) {
      openAuth("login", "سجّل الدخول للانضمام إلى الغرفة");
      return;
    }
    let active = true;
    (async () => {
      try {
        const info = await api.room(code);
        if (!active) return;
        if (!info.me.joined) await api.joinRoom(code);
        setRoom(info.room);
        setState(info.state);
        setMembers(info.members);
        setReady(true);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "تعذّر فتح الغرفة");
      }
    })();
    return () => {
      active = false;
    };
  }, [code, user, loading, openAuth]);

  /* مزامنة سريعة كل 550ms */
  useEffect(() => {
    if (!ready) return;
    let active = true;
    let timer = 0;
    const tick = async () => {
      try {
        const data = await api.sync(code, sinceRef.current);
        if (!active) return;
        setRoom(data.room);
        setState(data.state);
        setMembers(data.members);
        setMuted(data.me.muted);
        if (data.messages.length) {
          sinceRef.current = Math.max(sinceRef.current, ...data.messages.map((m) => m.id));
          setMessages((prev) => {
            const seen = new Set(prev.map((m) => m.id));
            return [...prev, ...data.messages.filter((m) => !seen.has(m.id))];
          });
          if (chat.sound && data.messages.some((m) => m.kind === "chat" && m.user_id !== user?.id)) {
            try {
              const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
              const osc = ctx.createOscillator();
              const gain = ctx.createGain();
              osc.frequency.value = 660;
              gain.gain.value = 0.04;
              osc.connect(gain).connect(ctx.destination);
              osc.start();
              osc.stop(ctx.currentTime + 0.08);
            } catch {
              /* تجاهل */
            }
          }
        }
      } catch (err) {
        if (err instanceof Error && /not_member|room_not_found/.test(err.message)) setError("لم تعد عضواً في هذه الغرفة.");
      }
      if (active) timer = window.setTimeout(tick, 550);
    };
    tick();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [ready, code, chat.sound, user?.id]);

  /* تشغيل المقاطع الصوتية الحية بالترتيب */
  const pump = useCallback(() => {
    if (playingRef.current) return;
    const next = queueRef.current.shift();
    if (!next) return;
    playingRef.current = true;
    const audio = new Audio(`/api/social/audio/${next}`);
    const done = () => {
      playingRef.current = false;
      pump();
    };
    audio.onended = done;
    audio.onerror = done;
    audio.play().catch(done);
  }, []);

  useEffect(() => {
    for (const msg of messages) {
      if (msg.kind !== "voice") continue;
      if (msg.seconds > 2.05) continue;
      if (msg.user_id === user?.id) continue;
      if (playedRef.current.has(msg.id)) continue;
      playedRef.current.add(msg.id);
      queueRef.current.push(msg.voice_id || msg.id);
    }
    pump();
  }, [messages, user?.id, pump]);

  useEffect(() => {
    chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  const inviteUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}/rooms/${code}`;
  }, [code]);

  const hostName = useMemo(() => {
    const host = members.find((m) => m.user_id === room?.hostId);
    return host?.display_name || "المضيف";
  }, [members, room?.hostId]);

  const sendState = useCallback(
    async (next: { playing?: boolean; position?: number; rate?: number }) => {
      setState((prev) => ({
        playing: next.playing ?? prev.playing,
        position: next.position ?? prev.position,
        rate: next.rate ?? prev.rate,
        at: Date.now(),
        serverTime: Date.now(),
      }));
      try {
        const res = await api.setState(code, next);
        setState(res.state);
      } catch {
        /* تجاهل */
      }
    },
    [code],
  );

  const sendChat = async () => {
    const body = text.trim();
    if (!body || muted) return;
    setText("");
    try {
      await api.chat(code, body);
    } catch {
      /* تجاهل */
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* تجاهل */
    }
  };

  const switchMedia = async (item: CineItem) => {
    setSwitching(true);
    setError(null);
    try {
      const [files, subs] = await Promise.allSettled([cineFiles(item.id), cineTranslations(item.id)]);
      if (files.status !== "fulfilled" || !files.value.length) {
        setError("هذا العمل بلا روابط بث.");
        return;
      }
      await api.setMedia(code, {
        mediaUid: `cine:${item.id}`,
        title: item.title,
        poster: item.poster,
        sources: files.value,
        subAr: subs.status === "fulfilled" ? subs.value.ar ?? "" : "",
        subEn: subs.status === "fulfilled" ? subs.value.en ?? "" : "",
      });
      setPicker(false);
    } finally {
      setSwitching(false);
    }
  };

  /* ---------------- المايك ---------------- */
  const stopMic = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") rec.stop();
    recorderRef.current = null;
    liveModeRef.current = false;
    setRecording(false);
    setLive(false);
  }, []);

  const startMic = async (mode: "note" | "live") => {
    setMicError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicError("المتصفح لا يدعم المايك.");
      return;
    }
    if (!window.isSecureContext) {
      setMicError("المايك يحتاج اتصالاً آمناً (HTTPS) أو localhost — افتح الموقع من نفس الجهاز.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;
      chunksRef.current = [];
      startedRef.current = Date.now();
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/webm";
      const rec = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 32000 });
      liveModeRef.current = mode === "live";
      rec.ondataavailable = async (event) => {
        if (event.data.size < 900) return;
        try {
          const data = await blobToDataUrl(event.data);
          if (liveModeRef.current) await api.voice(code, data, 1.5);
          else chunksRef.current.push(event.data);
        } catch {
          /* تجاهل */
        }
      };
      rec.onstop = async () => {
        const seconds = Math.max(0.6, Math.min(90, (Date.now() - startedRef.current) / 1000));
        stream.getTracks().forEach((t) => t.stop());
        if (!liveModeRef.current && chunksRef.current.length) {
          const blob = new Blob(chunksRef.current, { type: "audio/webm" });
          try {
            const data = await blobToDataUrl(blob);
            if (data.length > 600) await api.voice(code, data, seconds);
          } catch {
            /* تجاهل */
          }
        }
        chunksRef.current = [];
      };
      recorderRef.current = rec;
      rec.start(mode === "live" ? 1400 : undefined);
      setRecording(true);
      setLive(mode === "live");
    } catch {
      setMicError("تعذّر الوصول للمايك — تحقق من الأذونات.");
    }
  };

  useEffect(() => () => stopMic(), [stopMic]);

  if (loading || (!ready && !error)) {
    return (
      <div className="rail flex min-h-[60vh] items-center justify-center pt-28">
        <Spinner size={40} />
      </div>
    );
  }

  if (error || !room) {
    return (
      <div className="rail pt-28">
        <div className="mx-auto max-w-md rounded-2xl border border-line bg-surface/70 p-8 text-center">
          <p className="text-lg font-black text-white">{error ?? "الغرفة غير متاحة"}</p>
          <p className="mt-2 text-sm text-fg-muted">تأكد من الرمز أو اطلب رابطاً جديداً من المضيف.</p>
          <div className="mt-5 flex justify-center gap-2">
            <Link href="/rooms" className="btn btn-white btn-sm">كل الغرف</Link>
            <Link href="/" className="btn btn-outline btn-sm">الرئيسية</Link>
          </div>
        </div>
      </div>
    );
  }

  const fontClass = chat.font === "lg" ? "chat-lg" : chat.font === "sm" ? "chat-sm" : "chat-md";

  return (
    <div className="rail pb-20 pt-24">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link href="/rooms" className="inline-flex items-center gap-1 text-xs text-fg-muted hover:text-white">
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /> الغرف
          </Link>
          <h1 className="mt-1 truncate text-xl font-black text-white sm:text-2xl">{room.name}</h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[0.7rem] text-fg-muted">
            <span className="font-mono font-bold text-brand" dir="ltr">{room.code}</span>
            <span>·</span>
            <span className="truncate">{room.title || "بلا محتوى"}</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1"><Users className="h-3 w-3" aria-hidden="true" /> {members.length}</span>
            {live ? <span className="inline-flex items-center gap-1 text-emerald-300"><span className="live-dot" aria-hidden="true" /> مايك مفتوح</span> : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isHost ? (
            <>
              <button type="button" onClick={() => setPicker(true)} className="btn btn-outline btn-sm">
                <Film className="h-4 w-4" aria-hidden="true" /> تغيير المحتوى
              </button>
              <button
                type="button"
                onClick={async () => {
                  await api.lock(code, !room.locked);
                  setRoom({ ...room, locked: !room.locked });
                }}
                className="btn btn-outline btn-sm"
              >
                {room.locked ? <Lock className="h-4 w-4 text-brand" aria-hidden="true" /> : <Unlock className="h-4 w-4" aria-hidden="true" />}
                {room.locked ? "مقفلة" : "مفتوحة"}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await api.close(code);
                  router.push("/rooms");
                }}
                className="btn btn-outline btn-sm !text-brand"
              >
                إنهاء الغرفة
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={async () => {
                await api.leave(code);
                router.push("/rooms");
              }}
              className="btn btn-outline btn-sm"
            >
              <DoorClosed className="h-4 w-4" aria-hidden="true" /> خروج
            </button>
          )}
        </div>
      </header>

      {error ? (
        <p className="mb-3 rounded-xl border border-brand/40 bg-brand/10 px-4 py-2 text-xs font-bold text-white">{error}</p>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <div className="space-y-3">
          <RoomPlayer
            code={code}
            title={room.title || "محتوى الغرفة"}
            poster={room.poster ? thumbUrl(room.poster) : undefined}
            sources={room.sources ?? []}
            state={state}
            isHost={isHost}
            hostName={hostName}
            subAr={room.subAr}
            subEn={room.subEn}
            onHostState={sendState}
          />

          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface/60 px-4 py-3 text-[0.7rem] text-fg-muted">
            <span className="inline-flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5 text-brand" aria-hidden="true" /> المضيف يتحكم بالتشغيل
            </span>
            <span>·</span>
            <span className="tabular-nums">الوقت {fmtTime(state.position)}</span>
            <span>·</span>
            <span>{state.playing ? "يعمل الآن" : "متوقف"}</span>
            <span>·</span>
            <span>السرعة {state.rate}×</span>
            <span>·</span>
            <span className="text-emerald-300">مزامنة كل نصف ثانية</span>
            {room.locked ? <span className="ms-auto rounded bg-brand/15 px-2 py-0.5 font-bold text-brand">الغرفة مقفلة</span> : null}
          </div>
        </div>

        <aside className="flex h-[620px] flex-col overflow-hidden rounded-2xl border border-line bg-surface/60">
          <div className="flex shrink-0 overflow-x-auto border-b border-line/70 [scrollbar-width:none]">
            {[
              { key: "chat" as const, label: "الدردشة", icon: MessageCircle },
              { key: "people" as const, label: `الأعضاء ${members.length}`, icon: Users },
              { key: "invite" as const, label: "الدعوة", icon: QrCode },
              { key: "settings" as const, label: "إعدادات", icon: SlidersHorizontal },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={cn(
                    "flex flex-1 shrink-0 items-center justify-center gap-1.5 px-2 py-3 text-[0.7rem] font-bold transition-colors",
                    tab === item.key ? "border-b-2 border-brand text-white" : "text-fg-muted hover:text-white",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {item.label}
                </button>
              );
            })}
          </div>

          {tab === "chat" ? (
            <>
              <div ref={chatRef} className={cn("flex-1 space-y-2 overflow-y-auto px-3 py-3", chat.compact && "chat-compact", fontClass)}>
                {messages.length === 0 ? (
                  <p className="py-10 text-center text-xs text-fg-muted">لا رسائل بعد — ابدأ الحديث</p>
                ) : null}
                {messages.map((msg) => {
                  const mine = msg.user_id === user?.id;
                  if (msg.kind === "system") {
                    return (
                      <p key={msg.id} className="mx-auto w-fit rounded-full bg-white/[0.04] px-3 py-1 text-center text-[0.6rem] text-fg-muted">
                        {msg.body}
                      </p>
                    );
                  }
                  if (msg.kind === "voice" && msg.seconds <= 2.05) {
                    return (
                      <p key={msg.id} className="mx-auto w-fit rounded-full bg-emerald-500/10 px-2.5 py-1 text-[0.58rem] text-emerald-200">
                        {msg.display_name || "عضو"}: صوت مباشر
                      </p>
                    );
                  }
                  return (
                    <div key={msg.id} className={cn("flex items-start gap-2", mine && "flex-row-reverse")}>
                      <Avatar
                        user={{ displayName: msg.display_name, avatar: msg.avatar, accent: msg.accent, frame: msg.frame, nameColor: msg.name_color }}
                        size="xs"
                      />
                      <div className={cn("chat-bubble max-w-[80%] rounded-2xl px-3 py-2", mine ? "bg-brand/20" : "bg-white/[0.05]")}>
                        <p className="flex items-center gap-1.5 text-[0.58rem] font-bold text-fg-muted">
                          <span style={msg.name_color ? { color: msg.name_color } : undefined}>{msg.display_name || "عضو"}</span>
                          {chat.timestamps ? <span className="text-white/25">{new Date(msg.created_at).toLocaleTimeString("ar-IQ", { hour: "2-digit", minute: "2-digit" })}</span> : null}
                        </p>
                        {msg.kind === "voice" ? (
                          <audio controls preload="none" src={`/api/social/audio/${msg.voice_id || msg.id}`} className="mt-1 h-8 w-52 max-w-full" />
                        ) : (
                          <p className="mt-0.5 break-words leading-relaxed text-white">{msg.body}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="shrink-0 border-t border-line/70 p-2">
                {muted ? (
                  <p className="flex items-center justify-center gap-1.5 py-2 text-[0.7rem] font-bold text-brand">
                    <MicOff className="h-3.5 w-3.5" aria-hidden="true" /> أنت مكتوم — لا يمكنك الإرسال
                  </p>
                ) : (
                  <>
                    <div className="flex gap-1.5">
                      <input
                        className="input !py-2 text-sm"
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey && chat.enterSend) {
                            e.preventDefault();
                            sendChat();
                          }
                        }}
                        placeholder="اكتب رسالة…"
                        maxLength={400}
                      />
                      <button type="button" onClick={sendChat} className="btn btn-white btn-sm shrink-0" aria-label="إرسال">
                        <Send className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => (recording ? stopMic() : startMic("live"))}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.62rem] font-bold",
                          live ? "border-emerald-400 bg-emerald-500/15 text-emerald-200" : "border-line text-fg-dim",
                        )}
                      >
                        {live ? <Square className="h-3 w-3" aria-hidden="true" /> : <Mic className="h-3 w-3" aria-hidden="true" />}
                        {live ? "إغلاق المايك" : "مايك مفتوح"}
                      </button>
                      <button
                        type="button"
                        onClick={() => (recording ? stopMic() : startMic("note"))}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.62rem] font-bold",
                          recording && !live ? "border-brand bg-brand/15 text-white" : "border-line text-fg-dim",
                        )}
                      >
                        {recording && !live ? <Pause className="h-3 w-3" aria-hidden="true" /> : <Mic className="h-3 w-3" aria-hidden="true" />}
                        {recording && !live ? "إيقاف وإرسال" : "رسالة صوتية"}
                      </button>
                      <button type="button" onClick={() => setTab("settings")} className="ms-auto icon-btn !h-7 !w-7" aria-label="إعدادات الدردشة">
                        <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    {micError ? <p className="mt-1 text-[0.6rem] font-bold text-brand">{micError}</p> : null}
                  </>
                )}
              </div>
            </>
          ) : null}

          {tab === "people" ? (
            <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
              {members.map((member) => {
                const host = member.user_id === room.hostId;
                return (
                  <div key={member.user_id} className="flex items-center gap-2 rounded-xl border border-line/60 bg-white/[0.02] px-2.5 py-2">
                    <Avatar user={{ displayName: member.display_name, avatar: member.avatar, accent: member.accent, frame: member.frame, nameColor: member.name_color }} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1 truncate text-xs font-bold text-white">
                        <span style={member.name_color ? { color: member.name_color } : undefined}>{member.display_name}</span>
                        {host ? <Crown className="h-3 w-3 fill-gold text-gold" aria-hidden="true" /> : null}
                        {member.muted ? <MicOff className="h-3 w-3 text-brand" aria-hidden="true" /> : null}
                      </p>
                      <p className="truncate text-[0.6rem] text-fg-muted" dir="ltr">@{member.username}</p>
                    </div>
                    {isHost && !host ? (
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await api.mute(code, member.user_id, !member.muted);
                            setMembers((prev) => prev.map((m) => (m.user_id === member.user_id ? { ...m, muted: member.muted ? 0 : 1 } : m)));
                          }}
                          className="icon-btn !h-7 !w-7"
                          aria-label={member.muted ? "إلغاء الكتم" : "كتم"}
                        >
                          <MicOff className={cn("h-3.5 w-3.5", member.muted ? "text-brand" : "")} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.kick(code, member.user_id);
                            setMembers((prev) => prev.filter((m) => m.user_id !== member.user_id));
                          }}
                          className="icon-btn !h-7 !w-7 !text-brand"
                          aria-label="إخراج"
                        >
                          <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}

          {tab === "invite" ? (
            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              <div className="rounded-2xl border border-line bg-black/30 p-3 text-center">
                <p className="text-[0.65rem] font-bold text-fg-muted">رمز الغرفة</p>
                <p className="mt-1 font-mono text-2xl font-black tracking-[0.35em] text-white" dir="ltr">{room.code}</p>
              </div>
              <div className="rounded-2xl border border-line bg-black/30 p-3">
                <p className="mb-2 flex items-center gap-1.5 text-[0.65rem] font-bold text-fg-muted"><Link2 className="h-3 w-3" aria-hidden="true" /> الرابط</p>
                <p className="break-all rounded-lg bg-white/[0.04] px-2 py-1.5 text-[0.62rem] text-white/80" dir="ltr">{inviteUrl}</p>
                <button type="button" onClick={copy} className="btn btn-white btn-sm mt-2 w-full">
                  {copied ? <><Check className="h-4 w-4" aria-hidden="true" /> تم النسخ</> : <><Copy className="h-4 w-4" aria-hidden="true" /> نسخ الرابط</>}
                </button>
              </div>
              <div className="rounded-2xl border border-line bg-white p-3 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/social/qr?text=${encodeURIComponent(inviteUrl)}`} alt="باركود الغرفة" className="mx-auto h-44 w-44" />
                <p className="mt-2 text-[0.62rem] font-bold text-black/70">امسح الباركود للانضمام</p>
              </div>
            </div>
          ) : null}

          {tab === "settings" ? (
            <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
              <div>
                <p className="mb-1.5 text-[0.65rem] font-bold text-fg-muted">حجم الخط</p>
                <div className="flex gap-1">
                  {([["sm", "صغير"], ["md", "وسط"], ["lg", "كبير"]] as const).map(([key, label]) => (
                    <button key={key} type="button" onClick={() => patchChat({ font: key })} className={cn("rounded-full border px-2.5 py-1 text-[0.62rem] font-bold", chat.font === key ? "border-brand bg-brand/15 text-white" : "border-line text-fg-muted")}>{label}</button>
                  ))}
                </div>
              </div>
              {([
                ["compact", "وضع مضغوط"],
                ["timestamps", "إظهار الوقت"],
                ["sound", "صوت التنبيه"],
                ["enterSend", "Enter للإرسال"],
              ] as const).map(([key, label]) => (
                <button key={key} type="button" onClick={() => patchChat({ [key]: !chat[key] } as Partial<ChatPrefs>)} className="flex w-full items-center justify-between rounded-xl border border-line/60 bg-white/[0.02] px-3 py-2">
                  <span className="text-[0.72rem] font-bold text-white">{label}</span>
                  <span className={cn("relative h-5 w-9 rounded-full", chat[key] ? "bg-brand" : "bg-white/15")}>
                    <span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all", chat[key] ? "start-0.5" : "start-[1.05rem]")} />
                  </span>
                </button>
              ))}
              {isHost ? (
                <div className="rounded-xl border border-line/60 bg-white/[0.02] p-3">
                  <p className="mb-1 text-[0.65rem] font-bold text-fg-muted">تحكم المضيف</p>
                  <p className="text-[0.62rem] leading-relaxed text-fg-dim">المحتوى والتشغيل والسرعة والقفل والكتم والإخراج كلها بيدك من الأزرار أعلى الصفحة.</p>
                  <button type="button" onClick={async () => { await api.lock(code, !room.locked); setRoom({ ...room, locked: !room.locked }); }} className="btn btn-outline btn-sm mt-2 w-full">
                    {room.locked ? "فتح الغرفة للجميع" : "قفل الغرفة"}
                  </button>
                </div>
              ) : null}
              <button type="button" onClick={() => setTab("chat")} className="btn btn-white btn-sm w-full">
                <X className="h-3.5 w-3.5" aria-hidden="true" /> إغلاق الإعدادات
              </button>
            </div>
          ) : null}
        </aside>
      </div>

      <MediaPicker open={picker} onClose={() => setPicker(false)} onPick={switchMedia} busy={switching} />
    </div>
  );
}
