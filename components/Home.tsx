"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Clapperboard, Sparkles, Tv } from "lucide-react";
import { CineHero } from "./cine/CineHero";
import { CineRow } from "./cine/CineRow";
import { TitleRow } from "./TitleRow";
import { cineHome, cinePopular, type CineGroup, type CineItem } from "@/lib/cinemana";
import { getProgress } from "@/lib/progress";
import type { MediaPost } from "@/lib/types";

/** ترجمة أسماء مجموعات سينمانا إلى العربية. */
const GROUP_AR: Record<string, string> = {
  "chirstmas 2026": "عيد الميلاد 2026",
  "4k inside nolan's mind": "4K — داخل عقل نولان",
  "coming soon": "قريباً جداً",
  "featured movies": "أفلام مميزة",
  "featured series": "مسلسلات مميزة",
  "4k movie": "أفلام 4K",
  "4k war of the rings": "4K — حرب الخواتم",
  "4k most popular series": "أشهر المسلسلات 4K",
  "currently airing – turkish": "يُعرض الآن — تركي",
  "currently airing - turkish": "يُعرض الآن — تركي",
  "latest asian series": "أحدث المسلسلات الآسيوية",
  "latest series": "أحدث المسلسلات",
};

const arabicGroupTitle = (title: string): string => GROUP_AR[title.trim().toLowerCase()] ?? title;

function HeroSkeleton() {
  return (
    <section className="hero" aria-hidden="true">
      <div className="skeleton absolute inset-0" />
      <div className="rail relative z-10 w-full pb-16 pt-28 sm:pb-20">
        <div className="skeleton h-6 w-32 rounded-full" />
        <div className="skeleton mt-5 h-14 w-[min(560px,80%)] rounded-xl" />
        <div className="skeleton mt-3 h-4 w-2/3 max-w-md rounded" />
        <div className="mt-7 flex gap-3">
          <div className="skeleton h-12 w-36 rounded-xl" />
          <div className="skeleton h-12 w-44 rounded-xl" />
        </div>
      </div>
    </section>
  );
}

function RowsSkeleton() {
  return (
    <>
      {[0, 1].map((row) => (
        <div key={row} className="rail pt-8">
          <div className="skeleton mb-4 h-6 w-44 rounded" />
          <div className="flex gap-3 overflow-hidden">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="skeleton aspect-[2/3] w-[150px] shrink-0 rounded-xl" />
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

export function Home() {
  const [groups, setGroups] = useState<CineGroup[]>([]);
  const [popular, setPopular] = useState<CineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState<Record<string, { percent: number; title: string; thumbnail: string; id: string }>>({});

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    (async () => {
      const [home, trending] = await Promise.allSettled([
        cineHome(controller.signal),
        cinePopular("W", controller.signal),
      ]);
      if (!active) return;
      if (home.status === "fulfilled") setGroups(home.value);
      if (trending.status === "fulfilled") setPopular(trending.value.slice(0, 18));
      setLoading(false);
    })().catch(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  useEffect(() => {
    const items = getProgress();
    const map: Record<string, { percent: number; title: string; thumbnail: string; id: string }> = {};
    for (const item of items) {
      map[item.id] = {
        percent: item.duration > 0 ? (item.position / item.duration) * 100 : 0,
        title: item.title,
        thumbnail: item.thumbnail,
        id: item.id,
      };
    }
    setProgress(map);
  }, []);

  const heroItems = useMemo(() => {
    const pick = (needle: string) => groups.find((g) => g.title.trim().toLowerCase().includes(needle))?.content ?? [];
    const pool = [...pick("featured movies"), ...pick("featured series")];
    const source = pool.length ? pool : groups.flatMap((g) => g.content);
    const seen = new Set<string>();
    const out: CineItem[] = [];
    for (const item of source) {
      if (!item.poster || !item.title || seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
      if (out.length >= 5) break;
    }
    if (!out.length) {
      for (const item of popular) {
        if (!item.poster || seen.has(item.id)) continue;
        seen.add(item.id);
        out.push(item);
        if (out.length >= 5) break;
      }
    }
    return out;
  }, [groups, popular]);

  const trendingItems = useMemo(() => {
    if (popular.length) return popular;
    const seen = new Set<string>();
    const out: CineItem[] = [];
    for (const group of groups) {
      for (const item of group.content) {
        if (!item.poster || !item.title || seen.has(item.id)) continue;
        seen.add(item.id);
        out.push(item);
        if (out.length >= 18) break;
      }
      if (out.length >= 18) break;
    }
    return out;
  }, [popular, groups]);

  const rows = useMemo(
    () =>
      groups
        .filter((group) => group.content.length > 0)
        .map((group) => ({ title: arabicGroupTitle(group.title), items: group.content })),
    [groups],
  );

  const continuePosts = useMemo(
    () =>
      Object.values(progress)
        .filter((p) => p.percent > 0 && p.percent < 97)
        .slice(0, 14)
        .map(
          (p) =>
            ({
              id: p.id,
              realid: p.id,
              title: p.title,
              thumbnail: p.thumbnail,
              year: "",
              is_series: false,
              series_slug: "",
              season_slug: "",
              story: "",
              meta: {},
            }) as MediaPost,
        ),
    [progress],
  );

  return (
    <>
      {loading ? <HeroSkeleton /> : <CineHero items={heroItems} />}

      <div className="relative z-20 -mt-6">
        {continuePosts.length > 0 ? (
          <TitleRow
            title="متابعة المشاهدة"
            posts={continuePosts}
            progressMap={Object.fromEntries(Object.entries(progress).map(([id, p]) => [id, p.percent]))}
          />
        ) : null}

        {loading ? (
          <RowsSkeleton />
        ) : (
          <>
            <CineRow
              title="الأكثر رواجاً اليوم"
              items={trendingItems}
              href="/catalog"
              ranked
              subtitle="من كل المكتبات — جودات حتى 4K وترجمة عربية"
            />
            {rows.map((row) => (
              <CineRow key={row.title} title={row.title} items={row.items} href="/catalog" />
            ))}
          </>
        )}

        <section className="rail section" aria-labelledby="discover-heading">
          <div className="mb-6 flex items-end justify-between gap-4">
            <div>
              <p className="eyebrow mb-2">استكشف المكتبة</p>
              <h2 id="discover-heading" className="text-2xl font-extrabold text-white">
                تصفّح كل شيء
              </h2>
            </div>
            <Link href="/catalog" className="btn btn-outline btn-sm">
              كل المحتوى
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Link href="/movies" className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-6 transition-colors hover:border-white/25">
              <Clapperboard className="h-7 w-7 text-brand" aria-hidden="true" />
              <h3 className="mt-4 text-lg font-extrabold text-white">أفلام</h3>
              <p className="mt-1 text-sm text-fg-muted">أحدث الأفلام العربية والأجنبية والهندية.</p>
              <ArrowLeft className="absolute bottom-6 end-6 h-5 w-5 text-fg-muted transition-transform group-hover:-translate-x-1" aria-hidden="true" />
            </Link>
            <Link href="/series" className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-6 transition-colors hover:border-white/25">
              <Tv className="h-7 w-7 text-brand" aria-hidden="true" />
              <h3 className="mt-4 text-lg font-extrabold text-white">مسلسلات</h3>
              <p className="mt-1 text-sm text-fg-muted">مواسم كاملة وحلقات جديدة بانتظارك.</p>
              <ArrowLeft className="absolute bottom-6 end-6 h-5 w-5 text-fg-muted transition-transform group-hover:-translate-x-1" aria-hidden="true" />
            </Link>
            <Link href="/browse" className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-6 transition-colors hover:border-white/25">
              <Sparkles className="h-7 w-7 text-brand" aria-hidden="true" />
              <h3 className="mt-4 text-lg font-extrabold text-white">جديد كلياً</h3>
              <p className="mt-1 text-sm text-fg-muted">كل ما أُضيف حديثاً إلى Sawad Movies.</p>
              <ArrowLeft className="absolute bottom-6 end-6 h-5 w-5 text-fg-muted transition-transform group-hover:-translate-x-1" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>
    </>
  );
}
