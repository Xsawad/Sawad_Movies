"use client";

/* متابعة المشاهدة — تُحفظ محلياً على الجهاز. */

export interface ProgressEntry {
  id: string;
  realid: string;
  title: string;
  thumbnail: string;
  isSeries: boolean;
  episode?: string;
  position: number;
  duration: number;
  updatedAt: number;
}

const KEY = "cinemator:progress";
const EVENT = "cinemator:progress-change";

function read(): ProgressEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is ProgressEntry => Boolean(x && typeof x.id === "string"));
  } catch {
    return [];
  }
}

function write(items: ProgressEntry[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items.slice(0, 60)));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    /* تجاهل */
  }
}

export function getProgress(): ProgressEntry[] {
  if (typeof window === "undefined") return [];
  return read().sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getProgressFor(id: string): ProgressEntry | undefined {
  if (typeof window === "undefined") return undefined;
  return read().find((x) => x.id === id);
}

export function saveProgress(entry: Omit<ProgressEntry, "updatedAt">) {
  if (!entry.id || !Number.isFinite(entry.position)) return;
  if (entry.duration > 0 && entry.position / entry.duration > 0.97) {
    removeProgress(entry.id);
    return;
  }
  if (entry.position < 15) return;
  const items = read().filter((x) => x.id !== entry.id);
  write([{ ...entry, updatedAt: Date.now() }, ...items]);
}

export function removeProgress(id: string) {
  write(read().filter((x) => x.id !== id));
}

export function subscribeProgress(handler: () => void): () => void {
  window.addEventListener(EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}
