"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bookmark, Trash2, Play } from "lucide-react";
import { getMyList, removeFromMyList, subscribeMyList, type ListItem } from "@/lib/mylist";
import { PosterImage } from "./PosterImage";
import { cleanTitle } from "@/lib/title";

export function MyList() {
  const [items, setItems] = useState<ListItem[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sync = () => { setItems(getMyList()); setReady(true); };
    sync();
    return subscribeMyList(sync);
  }, []);

  return (
    <div className="rail pb-16 pt-28">
      <header className="mb-8">
        <p className="eyebrow mb-3 text-brand">محفوظاتك</p>
        <h1 className="display text-3xl font-black text-white sm:text-4xl">قائمتي</h1>
        <p className="mt-3 text-sm text-fg-dim">كل ما حفظته للمشاهدة لاحقاً، محفوظ على هذا الجهاز.</p>
      </header>

      {!ready ? null : items.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface/60 px-6 py-16 text-center">
          <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-line bg-ink text-fg-muted">
            <Bookmark className="h-6 w-6" aria-hidden="true" />
          </span>
          <h2 className="text-lg font-bold text-white">قائمتك فارغة</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-fg-muted">أضف الأفلام والمسلسلات التي تريد مشاهدتها لاحقاً بالضغط على زر + في أي بطاقة.</p>
          <Link href="/browse" className="btn btn-white mt-6">تصفّح المكتبة</Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {items.map((item) => (
            <div key={item.id} className="group relative">
              <Link href={`/title/${item.id}`} className="block">
                <div className="poster aspect-[2/3]">
                  <PosterImage src={item.thumbnail} title={cleanTitle(item.title)} />
                  <span className="card-overlay">
                    <span className="mb-auto" />
                    <span className="play-orb mx-auto mb-3"><Play className="h-4.5 w-4.5 translate-x-0.5 fill-current" aria-hidden="true" /></span>
                  </span>
                </div>
                <h2 className="mt-2.5 line-2 text-sm font-semibold text-white group-hover:text-brand">{cleanTitle(item.title)}</h2>
                <p className="mt-1 text-xs text-fg-muted">{item.isSeries ? "مسلسل" : "فيلم"}{item.year ? ` · ${item.year}` : ""}</p>
              </Link>
              <button
                type="button"
                onClick={() => removeFromMyList(item.id)}
                className="absolute end-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white opacity-0 backdrop-blur transition-opacity hover:bg-brand group-hover:opacity-100"
                aria-label={`إزالة ${cleanTitle(item.title)} من قائمتي`}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
