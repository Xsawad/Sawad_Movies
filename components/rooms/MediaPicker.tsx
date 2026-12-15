"use client";

import { useEffect, useRef, useState } from "react";
import { Film, Search, Tv, X } from "lucide-react";
import { cineSearch, thumbUrl, type CineItem } from "@/lib/cinemana";
import { Spinner } from "@/components/Spinner";
import { cn } from "@/lib/utils";

interface Props {
  open: boolean;
  onClose: () => void;
  onPick: (item: CineItem) => void;
  busy?: boolean;
}

export function MediaPicker({ open, onClose, onPick, busy }: Props) {
  const [term, setTerm] = useState("");
  const [tab, setTab] = useState<"all" | "movie" | "series">("all");
  const [items, setItems] = useState<CineItem[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setTerm("");
    setTab("all");
    setLoading(true);
    cineSearch("2026", undefined)
      .then((list) => setItems(list.slice(0, 30)))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
    window.setTimeout(() => inputRef.current?.focus(), 260);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const q = term.trim();
    if (q.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      cineSearch(q, controller.signal)
        .then((list) => setItems(list.slice(0, 36)))
        .catch(() => {})
        .finally(() => setLoading(false));
    }, 340);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [term, open]);

  if (!open) return null;

  const filtered = items.filter((item) => (tab === "all" ? true : tab === "series" ? item.isSeries : !item.isSeries));

  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-black/80 p-3 backdrop-blur-md sm:p-6" role="dialog" aria-modal="true">
      <div className="picker-card w-full max-w-4xl overflow-hidden rounded-3xl border border-line bg-ink shadow-[0_40px_120px_-30px_rgba(0,0,0,1)]">
        <div className="sticky top-0 z-10 border-b border-line bg-ink/95 p-3 backdrop-blur sm:p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-sm font-black text-white">
              <Film className="h-4 w-4 text-brand" aria-hidden="true" /> غيّر المحتوى للجميع
            </p>
            <button type="button" onClick={onClose} className="icon-btn" aria-label="إغلاق">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <span className="relative flex-1">
              <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
              <input
                ref={inputRef}
                className="input !pe-10"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder="ابحث باسم الفيلم أو المسلسل…"
                aria-label="بحث المحتوى"
              />
            </span>
            <button type="button" onClick={onClose} className="btn btn-outline btn-sm shrink-0">إلغاء</button>
          </div>

          <div className="mt-2 flex gap-1.5">
            {([
              { key: "all" as const, label: "الكل", icon: Film },
              { key: "movie" as const, label: "أفلام", icon: Film },
              { key: "series" as const, label: "مسلسلات", icon: Tv },
            ]).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[0.68rem] font-bold",
                    tab === item.key ? "border-brand/60 bg-brand/15 text-white" : "border-line text-fg-muted",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="min-h-[280px] p-3 sm:p-4">
          {loading ? (
            <div className="flex justify-center py-16"><Spinner size={32} /></div>
          ) : filtered.length === 0 ? (
            <p className="py-16 text-center text-sm text-fg-muted">لا نتائج — جرّب اسماً آخر.</p>
          ) : (
            <div className="picker-grid grid grid-cols-3 gap-2.5 sm:grid-cols-5 md:grid-cols-6">
              {filtered.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={busy}
                  onClick={() => onPick(item)}
                  className="group text-start disabled:opacity-60"
                >
                  <span className="poster aspect-[2/3] block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={thumbUrl(item.poster)}
                      alt={item.title}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                  </span>
                  <span className="mt-1 line-2 block text-[0.65rem] font-semibold text-white">{item.title}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
