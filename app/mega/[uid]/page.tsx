"use client";

import Link from "next/link";
import { Spinner } from "@/components/Spinner";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, ExternalLink, Loader2, Star, Tv, Clock, Play, Info } from "lucide-react";
import { aniById, megaPoster, tvShow, type MegaItem } from "@/lib/mega";

export default function MegaDetailPage() {
  const params = useParams<{ uid: string }>();
  const uid = decodeURIComponent(params?.uid ?? "");
  const [item, setItem] = useState<MegaItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!uid) return;
    const controller = new AbortController();
    let active = true;
    setLoading(true);

    const run = async () => {
      try {
        if (uid.startsWith("anilist-")) {
          const data = await aniById(uid.slice("anilist-".length), controller.signal);
          if (active) setItem(data);
        } else if (uid.startsWith("tvmaze-")) {
          const data = await tvShow(uid.slice("tvmaze-".length), controller.signal);
          if (active) setItem(data);
        } else {
          if (active) setFailed(true);
        }
      } catch {
        if (active) setFailed(true);
      } finally {
        if (active) setLoading(false);
      }
    };

    run();
    return () => {
      active = false;
      controller.abort();
    };
  }, [uid]);

  if (loading) {
    return (
      <div className="rail flex min-h-[50vh] items-center gap-3 pb-20 pt-28 text-sm text-fg-muted">
        <Spinner size={28} />
      </div>
    );
  }

  if (failed || !item) {
    return (
      <div className="rail pb-20 pt-28">
        <div className="mx-auto max-w-lg rounded-2xl border border-line bg-surface/70 px-6 py-12 text-center">
          <p className="text-lg font-bold text-white">تعذّر تحميل هذا العمل</p>
          <p className="mt-2 text-sm text-fg-muted">قد يكون الرابط قديماً أو المكتبة غير متاحة الآن.</p>
          <Link href="/" className="btn btn-white btn-sm mt-5">الرئيسية</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="pb-16">
      <div className="relative h-[42vh] min-h-[280px] w-full overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={megaPoster(item.banner || item.poster)}
          alt=""
          aria-hidden="true"
          className="h-full w-full scale-110 object-cover opacity-35 blur-[3px]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/80 to-ink/30" />
      </div>

      <div className="rail relative z-10 -mt-52">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-fg-dim hover:text-white">
          <ArrowRight className="h-4 w-4" aria-hidden="true" /> رجوع
        </Link>

        <div className="mt-4 grid gap-6 sm:grid-cols-[190px_1fr] sm:gap-8 lg:grid-cols-[230px_1fr]">
          <div className="mx-auto w-[150px] sm:mx-0 sm:w-full">
            <div className="poster aspect-[2/3] w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={megaPoster(item.poster)} alt={item.title} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
            </div>
          </div>

          <div className="min-w-0">
            <p className="mb-2 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand">
              {item.source === "anilist" ? <Play className="h-3.5 w-3.5" aria-hidden="true" /> : <Tv className="h-3.5 w-3.5" aria-hidden="true" />}
              {item.source === "anilist" ? "أنمي" : "مسلسل"}
            </p>
            <h1 className="display text-3xl font-black leading-tight text-white sm:text-4xl">{item.title}</h1>
            {item.originalTitle && item.originalTitle !== item.title ? (
              <p className="mt-1 text-sm text-fg-muted" dir="ltr">{item.originalTitle}</p>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-3 text-sm font-semibold text-fg-dim">
              {item.rating > 0 ? (
                <span className="inline-flex items-center gap-1 text-gold">
                  <Star className="h-4 w-4 fill-gold" aria-hidden="true" /> {item.rating.toFixed(1)}/10
                </span>
              ) : null}
              {item.year ? <span>{item.year}</span> : null}
              {item.episodes ? (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4" aria-hidden="true" /> {item.episodes} حلقة
                </span>
              ) : null}
              {item.status ? <span className="chip">{item.status}</span> : null}
              {item.language ? <span className="chip">{item.language}</span> : null}
            </div>

            {item.genres.length ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {item.genres.map((g) => (
                  <span key={g} className="chip">{g}</span>
                ))}
              </div>
            ) : null}

            {item.story ? <p className="mt-4 max-w-3xl text-sm leading-relaxed text-fg-dim sm:text-base">{item.story}</p> : null}

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              {item.trailer ? (
                <a href={item.trailer} target="_blank" rel="noopener noreferrer" className="btn btn-white btn-lg">
                  <ExternalLink className="h-5 w-5" aria-hidden="true" /> مشاهدة الإعلان
                </a>
              ) : null}
              <Link href="/movies" className="btn btn-glass">
                <Play className="h-4.5 w-4.5" aria-hidden="true" /> من مكتبة المشاهدة
              </Link>
            </div>

            <div className="mt-5 flex items-start gap-2 rounded-xl border border-line bg-surface/60 px-4 py-3 text-[0.78rem] leading-relaxed text-fg-muted">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
              <p>
                هذه الصفحة من مكتبة بيانات عالمية (TVMaze / AniList): الاسم والتقييم والملخص والإعلان.
                للمشاهدة الكاملة مع الجودات والترجمة، استخدم بحث المكتبة في الأعلى — الأعمال المتوفرة ستظهر
                بجودات حتى 4K وترجمة عربية.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
