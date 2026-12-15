"use client";

/* عميل الحسابات والتفاعل — كل الطلبات عبر /api/social والكوكي محمي httpOnly. */

export interface SocialUser {
  id: number;
  username: string;
  email: string;
  displayName: string;
  avatar: string;
  accent: string;
  frame: string;
  nameColor: string;
  bio: string;
  banner: string;
  prefs: Record<string, unknown>;
  createdAt: number;
}

export interface MediaStat {
  media_uid: string;
  title?: string;
  poster?: string;
  views: number;
  likes: number;
  dislikes: number;
  rating_sum: number;
  rating_count: number;
  myRating?: number;
  myReaction?: number;
}

export interface AchievementRow {
  id: string;
  title: string;
  desc: string;
  unit: string;
  metric: number;
  tier: number;
  index: number;
  target: number;
  percent: number;
  color: string;
  tierName: string;
}

export interface Progress {
  metrics: Record<string, number>;
  xp: number;
  level: { level: number; current: number; next: number; percent: number };
  achievements: AchievementRow[];
  total: number;
}

export interface RoomInfo {
  code: string;
  name: string;
  hostId: number;
  mediaUid: string;
  title: string;
  poster: string;
  sources: Array<{ resolution?: string; container?: string; videoUrl?: string; name?: string }>;
  subAr?: string;
  subEn?: string;
  locked?: boolean;
  chatTheme?: Record<string, unknown>;
  members?: number;
}

export interface RoomState {
  playing: boolean;
  position: number;
  rate: number;
  at: number;
  serverTime: number;
}

export interface RoomMessage {
  id: number;
  body: string;
  kind: string;
  voice_id: number;
  seconds: number;
  created_at: number;
  user_id: number;
  display_name?: string;
  avatar?: string;
  accent?: string;
  frame?: string;
  name_color?: string;
}

export interface RoomMember {
  user_id: number;
  muted: number;
  joined_at: number;
  last_seen: number;
  username: string;
  display_name: string;
  avatar: string;
  accent: string;
  frame: string;
  name_color: string;
}

interface Envelope<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/social/${path}`, {
    ...init,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(init?.headers as Record<string, string>) },
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as Envelope<T>;
  if (!res.ok || json.ok === false) throw new Error(json.error || "request_failed");
  return (json.data ?? (json as unknown)) as T;
}

const post = <T,>(path: string, body: unknown = {}) => call<T>(path, { method: "POST", body: JSON.stringify(body) });

export const api = {
  me: () => call<{ user: SocialUser | null }>("auth/me"),
  register: (payload: { email: string; username: string; displayName: string; password: string; confirm: string }) =>
    post<{ user: SocialUser }>("auth/register", payload),
  login: (login: string, password: string) => post<{ user: SocialUser }>("auth/login", { login, password }),
  logout: () => post<{ ok: boolean }>("auth/logout"),
  authLogoutSafe: () => post<{ ok: boolean }>("auth/logout"),
  profile: (data: Partial<SocialUser>) => post<{ user: SocialUser }>("profile", data),
  account: (email: string, password: string) => post<{ ok: boolean; email: string }>("account", { email, password }),
  password: (oldPassword: string, newPassword: string, confirm: string) =>
    post<{ ok: boolean }>("password", { oldPassword, newPassword, confirm }),
  prefs: (prefs: Record<string, unknown>) => post<{ prefs: Record<string, unknown> }>("prefs", { prefs }),
  progress: () => call<Progress | null>("progress"),
  publicProfile: (username: string) =>
    call<{ user: Partial<SocialUser>; progress: Progress; counts: { hits: number } }>(`profile/${encodeURIComponent(username)}`),
  history: () => call<Array<Record<string, unknown>>>("history"),
  stats: (uids: string[]) => call<Record<string, MediaStat>>(`stats?uids=${encodeURIComponent(uids.join(","))}`),
  view: (uid: string, title: string, poster: string, kind: string) => post<{ views: number; counted: boolean }>("view", { uid, title, poster, kind }),
  rate: (uid: string, stars: number, title: string, poster: string, kind: string) =>
    post<{ ratingSum: number; ratingCount: number; average: number; myRating: number }>("rate", { uid, stars, title, poster, kind }),
  react: (uid: string, value: 1 | -1, title: string, poster: string, kind: string) =>
    post<{ likes: number; dislikes: number; myReaction: number }>("react", { uid, value, title, poster, kind }),
  list: () => call<Array<Record<string, unknown>>>("list"),
  listAction: (action: "add" | "remove" | "bulk", payload: Record<string, unknown>) => post<unknown>("list", { action, ...payload }),
  top: () => call<MediaStat[]>("top"),

  myRooms: () => call<RoomInfo[]>("rooms"),
  roomsSafe: () => call<RoomInfo[]>("rooms"),
  createRoom: (payload: Record<string, unknown>) => post<{ code: string; id: number }>("rooms", payload),
  joinRoom: (code: string) => post<{ code: string }>("rooms/join", { code }),
  room: (code: string) =>
    call<{ room: RoomInfo; state: RoomState; members: RoomMember[]; me: { id: number; isHost: boolean; joined: boolean }; needAuth?: boolean }>(
      `rooms/room/${code}`,
    ),
  events: (code: string, since: number) =>
    call<{ room: RoomInfo; state: RoomState; messages: RoomMessage[]; members: RoomMember[]; hostId: number; me: { muted: boolean } }>(
      `rooms/room/${code}/events?since=${since}`,
    ),
  sync: (code: string, since: number) =>
    call<{ room: RoomInfo; state: RoomState; messages: RoomMessage[]; members: RoomMember[]; hostId: number; me: { muted: boolean } }>(
      `sync?code=${encodeURIComponent(code)}&since=${since}`,
    ),
  setState: (code: string, state: { playing?: boolean; position?: number; rate?: number }) =>
    post<{ state: RoomState }>(`rooms/room/${code}/state`, state),
  setMedia: (code: string, payload: Record<string, unknown>) => post<{ ok: boolean }>(`rooms/room/${code}/media`, payload),
  setTheme: (code: string, theme: Record<string, unknown>) => post<{ ok: boolean }>(`rooms/room/${code}/theme`, { theme }),
  chat: (code: string, body: string) => post<{ id: number }>(`rooms/room/${code}/chat`, { body }),
  voice: (code: string, data: string, seconds: number) => post<{ id: number; voiceId: number }>(`rooms/room/${code}/voice`, { data, seconds }),
  kick: (code: string, userId: number) => post<{ ok: boolean }>(`rooms/room/${code}/kick`, { userId }),
  mute: (code: string, userId: number, muted: boolean) => post<{ ok: boolean }>(`rooms/room/${code}/mute`, { userId, muted }),
  lock: (code: string, locked: boolean) => post<{ locked: boolean }>(`rooms/room/${code}/lock`, { locked }),
  leave: (code: string) => post<{ ok: boolean }>(`rooms/room/${code}/leave`),
  close: (code: string) => post<{ ok: boolean }>(`rooms/room/${code}/close`),
};

export const arNumber = (value: number): string =>
  new Intl.NumberFormat("ar-IQ", { notation: "compact", maximumFractionDigits: 1 }).format(value || 0);

export const fmtTime = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const s = Math.floor(seconds % 60);
  const m = Math.floor((seconds / 60) % 60);
  const h = Math.floor(seconds / 3600);
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
};
