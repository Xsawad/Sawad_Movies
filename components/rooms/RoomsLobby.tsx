"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Film, KeyRound, Plus, Search, Sparkles, Tv, Users } from "lucide-react";
import { useSession } from "@/components/auth/SessionProvider";
import { api, type RoomInfo } from "@/lib/social";
import { cineFiles, cineLatest, cineSearch, cineTranslations, thumbUrl, type CineItem } from "@/lib/cinemana";
import { Spinner } from "@/components/Spinner";

export function RoomsLobby() {
  const { user, loading, openAuth } = useSession();
  const router = useRouter();
  const [rooms, setRooms] = useState<RoomInfo[]>([]);
  const [items, setItems] = useState<CineItem[]>([]);
  const [term, setTerm] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");

  useEffect(() => {
    (async () => {
      const [latestM, latestS] = await Promise.allSettled([cineLatest("movie", 1), cineLatest("series", 1)]);
      const merged = [
        ...(latestM.status === "fulfilled" ? latestM.value : []),
        ...(latestS.status === "fulfilled" ? latestS.value : []),
      ];
      setItems(merged.slice(0, 24));
    })();
  }, []);

  useEffect(() => {
    if (!user) return;
    api.myRooms().then(setRooms).catch(() => {});
  }, [user]);

  useEffect(() => {
    if (!term.trim() || term.trim().length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      cineSearch(term.trim(), controller.signal).then((list) => setItems(list.slice(0, 20))).catch(() => {});
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term]);

  const createFrom = async (item: CineItem) => {
    if (!user) {
      openAuth("login", "سجّل الدخول لإنشاء غرفة مشاهدة");
      return;
    }
    setBusy(item.id);
    setError(null);
    try {
      const [files, subs] = await Promise.allSettled([cineFiles(item.id), cineTranslations(item.id)]);
      const sources = files.status === "fulfilled" ? files.value : [];
      if (!sources.length) {
        setError("هذا العمل بلا روابط بث — جرّب عملاً آخر.");
        return;
      }
      const res = await api.createRoom({
        name: name.trim() || `مشاهدة ${item.title}`,
        mediaUid: `cine:${item.id}`,
        title: item.title,
        poster: item.poster,
        sources,
        subAr: subs.status === "fulfilled" ? subs.value.ar ?? "" : "",
        subEn: subs.status === "fulfilled" ? subs.value.en ?? "" : "",
      });
      router.push(`/rooms/${res.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذّر إنشاء الغرفة");
    } finally {
      setBusy(null);
    }
  };

  const join = async () => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    if (!user) {
      openAuth("login", "سجّل الدخول للانضمام إلى الغرفة");
      return;
    }
    setBusy("join");
    setError(null);
    try {
      await api.joinRoom(clean);
      router.push(`/rooms/${clean}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "رمز غير صحيح");
    } finally {
      setBusy(null);
    }
  };

  const grid = useMemo(() => items.filter((i) => i.poster), [items]);

  if (loading) {
    return (
      <div className="rail flex min-h-[50vh] items-center justify-center pt-28">
        <Spinner size={38} />
      </div>
    );
  }

  return (
    <div className="rail pb-20 pt-28">
      <header className="mb-6 max-w-2xl">
        <p className="eyebrow mb-2 text-brand">مشاهدة جماعية</p>
        <h1 className="display text-3xl font-black text-white sm:text-4xl">غرف المشاهدة</h1>
        <p className="mt-3 text-sm leading-relaxed text-fg-dim">
          أنشئ غرفة، أرسل الرابط أو الباركود لأصدقائك، وشاهدوا الفيلم معاً — التشغيل والوقفات والانتقالات تتزامن عند الجميع.
        </p>
      </header>

      {!user ? (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-brand/30 bg-brand/10 px-4 py-3">
          <Sparkles className="h-4 w-4 text-brand" aria-hidden="true" />
          <p className="text-xs font-bold text-white">الغرف تحتاج حساباً — سجّل الدخول بنقرة واحدة بلا بريد.</p>
          <button type="button" onClick={() => openAuth("login", "سجّل الدخول للانضمام إلى غرف المشاهدة")} className="btn btn-white btn-sm ms-auto">
            دخول / حساب جديد
          </button>
        </div>
      ) : null}

      <div className="mb-8 grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="rounded-2xl border border-line bg-surface/60 p-4">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-fg-dim">
            <Search className="h-3.5 w-3.5" aria-hidden="true" /> اختر فيلماً أو مسلسلاً ثم اضغط إنشاء
          </p>
          <input className="input" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="ابحث باسم الفيلم/المسلسل…" />
          <input className="input mt-2" value={name} onChange={(e) => setName(e.target.value)} placeholder="اسم الغرفة (اختياري)" maxLength={60} />
          {error ? <p className="mt-2 rounded-lg border border-brand/40 bg-brand/10 px-3 py-2 text-xs font-bold text-white">{error}</p> : null}
        </div>

        <div className="rounded-2xl border border-line bg-surface/60 p-4">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-fg-dim">
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> عندك رمز غرفة؟
          </p>
          <div className="flex gap-2">
            <input
              className="input text-center font-mono text-lg tracking-[0.3em]"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="ABC123"
              maxLength={6}
              dir="ltr"
            />
            <button type="button" onClick={join} disabled={busy === "join"} className="btn btn-white shrink-0">
              {busy === "join" ? <Spinner size={18} light /> : "دخول"}
            </button>
          </div>
          <p className="mt-2 text-[0.65rem] leading-relaxed text-fg-muted">الرمز يظهر للمضيف ويمكن نسخه أو مسح الباركود.</p>
        </div>
      </div>

      {rooms.length ? (
        <section className="mb-8">
          <h2 className="mb-3 flex items-center gap-2 text-lg font-extrabold text-white">
            <Users className="h-4 w-4 text-brand" aria-hidden="true" /> غرفي النشطة
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rooms.map((room) => (
              <Link key={room.code} href={`/rooms/${room.code}`} className="group rounded-2xl border border-line bg-surface/60 p-4 transition-colors hover:border-white/25">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-bold text-white">{room.name}</p>
                  <span className="rounded-md bg-brand/15 px-2 py-0.5 font-mono text-[0.7rem] font-bold text-brand" dir="ltr">{room.code}</span>
                </div>
                <p className="mt-1 truncate text-xs text-fg-muted">{room.title || "بلا محتوى بعد"}</p>
                <p className="mt-2 flex items-center gap-1.5 text-[0.65rem] text-fg-muted">
                  <Users className="h-3 w-3" aria-hidden="true" /> {room.members ?? 1} مشارك
                </p>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <h2 className="mb-3 flex items-center gap-2 text-lg font-extrabold text-white">
        <Film className="h-4 w-4 text-brand" aria-hidden="true" /> ابدأ من هنا
      </h2>
      <div className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
        {grid.map((item) => (
          <div key={item.id} className="group">
            <button type="button" onClick={() => createFrom(item)} className="relative block w-full text-start">
              <div className="poster aspect-[2/3]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbUrl(item.poster)} alt={item.title} loading="lazy" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                <span className="absolute inset-0 flex items-center justify-center bg-black/60 opacity-0 transition-opacity group-hover:opacity-100">
                  {busy === item.id ? <Spinner size={28} /> : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[0.65rem] font-black text-black">
                      <Plus className="h-3 w-3" aria-hidden="true" /> غرفة
                    </span>
                  )}
                </span>
              </div>
              <p className="mt-2 line-2 text-[0.78rem] font-semibold text-white">{item.title}</p>
              <p className="mt-0.5 flex items-center gap-1 text-[0.62rem] text-fg-muted">
                {item.isSeries ? <Tv className="h-2.5 w-2.5" aria-hidden="true" /> : <Film className="h-2.5 w-2.5" aria-hidden="true" />}
                {item.year || "—"}
              </p>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
