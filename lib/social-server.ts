import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { ACHIEVEMENTS, achievementStates, levelOf, xpOf, type Metrics } from "@/lib/achievements";

export type Row = Record<string, unknown>;

export const COOKIE = "ct_session";
export const DAY = 1000 * 60 * 60 * 24;
export const now = () => Date.now();
export const str = (v: unknown, max = 200): string => String(v ?? "").trim().slice(0, max);
export const num = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

export interface SessionUser {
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
  token: string;
}

export function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  if (ba.length !== bb.length || !ba.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function currentUser(request: NextRequest): SessionUser | null {
  const token = request.cookies.get(COOKIE)?.value;
  if (!token) return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT s.token, s.expires_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`,
    )
    .get(token) as Row | undefined;
  if (!row) return null;
  if (Number(row.expires_at) < now()) {
    db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
    return null;
  }
  let prefs: Record<string, unknown> = {};
  try {
    prefs = JSON.parse(String(row.prefs ?? "{}")) as Record<string, unknown>;
  } catch {
    prefs = {};
  }
  return {
    id: Number(row.id),
    username: String(row.username),
    email: String(row.email ?? ""),
    displayName: String(row.display_name),
    avatar: String(row.avatar ?? ""),
    accent: String(row.accent ?? "#e11d2e"),
    frame: String(row.frame ?? "none"),
    nameColor: String(row.name_color ?? ""),
    bio: String(row.bio ?? ""),
    banner: String(row.banner ?? ""),
    prefs,
    createdAt: Number(row.created_at),
    token,
  };
}

export function publicUser(user: SessionUser) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    displayName: user.displayName,
    avatar: user.avatar,
    accent: user.accent,
    frame: user.frame,
    nameColor: user.nameColor,
    bio: user.bio,
    banner: user.banner,
    prefs: user.prefs,
    createdAt: user.createdAt,
  };
}

export function createSession(userId: number, ua: string): string {
  const token = crypto.randomBytes(32).toString("hex");
  getDb()
    .prepare("INSERT INTO sessions (token, user_id, created_at, expires_at, ua) VALUES (?,?,?,?,?)")
    .run(token, userId, now(), now() + DAY * 60, str(ua, 120));
  return token;
}

export function visitorHash(request: NextRequest): string {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
  const ua = request.headers.get("user-agent") ?? "unknown";
  return crypto.createHash("sha256").update(`${ip}|${ua}|ct-social`).digest("hex").slice(0, 32);
}

export function ensureStat(uid: string, title = "", poster = "", kind = "movie") {
  getDb()
    .prepare(
      `INSERT INTO media_stats (media_uid, title, poster, kind) VALUES (?,?,?,?)
       ON CONFLICT(media_uid) DO UPDATE SET
         title = CASE WHEN excluded.title <> '' THEN excluded.title ELSE media_stats.title END,
         poster = CASE WHEN excluded.poster <> '' THEN excluded.poster ELSE media_stats.poster END`,
    )
    .run(uid, title, poster, kind);
}

export function statsFor(uids: string[], userId: number | null) {
  const db = getDb();
  if (!uids.length) return {};
  const marks = uids.map(() => "?").join(",");
  const rows = db.prepare(`SELECT * FROM media_stats WHERE media_uid IN (${marks})`).all(...uids) as Row[];
  const map: Record<string, Row & { myRating?: number; myReaction?: number }> = {};
  for (const row of rows) map[String(row.media_uid)] = { ...row };
  if (userId) {
    const ratings = db.prepare(`SELECT media_uid, stars FROM ratings WHERE user_id = ? AND media_uid IN (${marks})`).all(userId, ...uids) as Row[];
    for (const row of ratings) if (map[String(row.media_uid)]) map[String(row.media_uid)].myRating = Number(row.stars);
    const reactions = db.prepare(`SELECT media_uid, value FROM reactions WHERE user_id = ? AND media_uid IN (${marks})`).all(userId, ...uids) as Row[];
    for (const row of reactions) if (map[String(row.media_uid)]) map[String(row.media_uid)].myReaction = Number(row.value);
  }
  return map;
}

export function metricsFor(userId: number): Metrics {
  const db = getDb();
  const one = (sql: string): number => Number((db.prepare(sql).get(userId) as Row | undefined)?.c ?? 0);
  const user = db.prepare("SELECT created_at FROM users WHERE id = ?").get(userId) as Row | undefined;
  return {
    watches: one("SELECT COUNT(*) AS c FROM watch_history WHERE user_id = ?"),
    ratings: one("SELECT COUNT(*) AS c FROM ratings WHERE user_id = ?"),
    likes: one("SELECT COUNT(*) AS c FROM reactions WHERE user_id = ? AND value = 1"),
    rooms: one("SELECT COUNT(*) AS c FROM rooms WHERE host_id = ?"),
    lists: one("SELECT COUNT(*) AS c FROM mylist WHERE user_id = ?"),
    messages: one("SELECT COUNT(*) AS c FROM room_messages WHERE user_id = ? AND kind = 'chat'"),
    days: Math.max(1, Math.floor((now() - Number(user?.created_at ?? now())) / DAY) + 1),
  };
}

export function progressFor(userId: number) {
  const metrics = metricsFor(userId);
  const xp = xpOf(metrics);
  return {
    metrics,
    xp,
    level: levelOf(xp),
    achievements: achievementStates(metrics),
    total: ACHIEVEMENTS.length,
  };
}

/* ---------------------------------- الغرف --------------------------------- */

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function roomCode(): string {
  let out = "";
  for (let i = 0; i < 6; i++) out += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
  return out;
}

export function roomByCode(code: string) {
  return getDb().prepare("SELECT * FROM rooms WHERE code = ? AND closed = 0").get(code.toUpperCase()) as Row | undefined;
}

export function isMember(roomId: number, userId: number): boolean {
  return Boolean(getDb().prepare("SELECT 1 FROM room_members WHERE room_id = ? AND user_id = ?").get(roomId, userId));
}

export function isBanned(roomId: number, userId: number): boolean {
  return Boolean(getDb().prepare("SELECT 1 FROM room_bans WHERE room_id = ? AND user_id = ?").get(roomId, userId));
}

export function membersOf(roomId: number) {
  return getDb()
    .prepare(
      `SELECT m.user_id, m.muted, m.joined_at, m.last_seen, u.username, u.display_name, u.avatar, u.accent, u.frame, u.name_color
       FROM room_members m JOIN users u ON u.id = m.user_id WHERE m.room_id = ? ORDER BY m.joined_at ASC`,
    )
    .all(roomId) as Row[];
}

export function roomState(room: Row) {
  const playing = Boolean(room.is_playing);
  const at = Number(room.starts_at ?? 0) || Number(room.updated_at ?? now());
  return {
    playing,
    position: Number(room.position ?? 0),
    rate: Number(room.rate ?? 1),
    at,
    serverTime: now(),
  };
}

export function publicRoom(room: Row) {
  let chatTheme: Record<string, unknown> = {};
  try {
    chatTheme = JSON.parse(String(room.chat_theme ?? "{}")) as Record<string, unknown>;
  } catch {
    chatTheme = {};
  }
  return {
    code: String(room.code),
    name: String(room.name),
    hostId: Number(room.host_id),
    mediaUid: String(room.media_uid ?? ""),
    title: String(room.title ?? ""),
    poster: String(room.poster ?? ""),
    sources: JSON.parse(String(room.sources || "[]")),
    subAr: String(room.sub_ar ?? ""),
    subEn: String(room.sub_en ?? ""),
    locked: Boolean(room.is_locked),
    chatTheme,
  };
}
