"use client";

/* قائمة المشاهدة: تُحفظ على الجهاز دائماً، وتُزامن مع الحساب عند تسجيل الدخول. */

export interface ListItem {
  id: string;
  title: string;
  thumbnail: string;
  isSeries: boolean;
  year?: string;
}

const KEY = "cinemator:mylist";
const EVENT = "cinemator:mylist-change";

let remote = false;

export function setRemoteList(enabled: boolean) {
  remote = enabled;
}

function serverCall(action: "add" | "remove", item: ListItem) {
  if (!remote) return;
  fetch("/api/social/list", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action,
      uid: `site:${item.id}`,
      title: item.title,
      poster: item.thumbnail,
      kind: item.isSeries ? "series" : "movie",
    }),
  }).catch(() => {});
}

function read(): ListItem[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is ListItem => Boolean(x && typeof x.id === "string"));
  } catch {
    return [];
  }
}

function write(items: ListItem[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items.slice(0, 300)));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    /* ممتلئ */
  }
}

export function getMyList(): ListItem[] {
  if (typeof window === "undefined") return [];
  return read();
}

export function isInMyList(id: string): boolean {
  return read().some((x) => x.id === id);
}

export function toggleMyList(item: ListItem): boolean {
  const items = read();
  const exists = items.some((x) => x.id === item.id);
  const next = exists ? items.filter((x) => x.id !== item.id) : [item, ...items];
  write(next);
  serverCall(exists ? "remove" : "add", item);
  return !exists;
}

export function removeFromMyList(id: string) {
  const target = read().find((x) => x.id === id);
  write(read().filter((x) => x.id !== id));
  if (target) serverCall("remove", target);
}

export function subscribeMyList(handler: () => void): () => void {
  window.addEventListener(EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}
