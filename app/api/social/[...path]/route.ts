import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { getDb } from "@/lib/db";
import {
  COOKIE,
  DAY,
  createSession,
  currentUser,
  ensureStat,
  hashPassword,
  isBanned,
  isMember,
  membersOf,
  metricsFor,
  now,
  num,
  progressFor,
  publicRoom,
  publicUser,
  roomByCode,
  roomCode,
  roomState,
  safeEqual,
  statsFor,
  str,
  visitorHash,
  type Row,
} from "@/lib/social-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_VOICE = 900_000;

function json(data: unknown, status = 200, cookie?: string) {
  const res = NextResponse.json({ ok: status < 400, data }, { status, headers: { "Cache-Control": "no-store" } });
  if (cookie) res.cookies.set(COOKIE, cookie, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 60 });
  return res;
}

function fail(message: string, status = 400) {
  return NextResponse.json({ ok: false, error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

export async function GET(request: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path: seg } = await ctx.params;
  const parts = (seg ?? []).map((p) => decodeURIComponent(p));
  const joined = parts.join("/");
  const q = request.nextUrl.searchParams;
  const me = currentUser(request);
  const db = getDb();

  try {
    if (joined === "auth/me") return json({ user: me ? publicUser(me) : null });

    if (joined === "stats") {
      const uids = str(q.get("uids"), 4000).split(",").map((s) => s.trim()).filter(Boolean).slice(0, 60);
      return json(statsFor(uids, me?.id ?? null));
    }

    if (joined === "top") {
      return json(
        db.prepare("SELECT media_uid, title, poster, kind, views, likes, dislikes, rating_sum, rating_count FROM media_stats ORDER BY views DESC LIMIT 24").all() as Row[],
      );
    }

    if (joined === "progress") {
      if (!me) return json(null);
      return json(progressFor(me.id));
    }

    if (parts[0] === "profile" && parts[1]) {
      const row = db.prepare("SELECT * FROM users WHERE username = ?").get(parts[1].toLowerCase()) as Row | undefined;
      if (!row) return fail("not_found", 404);
      const progress = progressFor(Number(row.id));
      const counts = {
        hits: Number((db.prepare("SELECT COALESCE(SUM(views),0) AS c FROM media_stats WHERE media_uid IN (SELECT media_uid FROM watch_history WHERE user_id = ?)").get(Number(row.id)) as Row | undefined)?.c ?? 0),
      };
      return json({
        user: {
          id: Number(row.id),
          username: String(row.username),
          displayName: String(row.display_name),
          avatar: String(row.avatar ?? ""),
          accent: String(row.accent ?? "#e11d2e"),
          frame: String(row.frame ?? "none"),
          nameColor: String(row.name_color ?? ""),
          bio: String(row.bio ?? ""),
          banner: String(row.banner ?? ""),
          createdAt: Number(row.created_at),
        },
        progress,
        counts,
      });
    }

    if (joined === "history") {
      if (!me) return json([]);
      return json(db.prepare("SELECT * FROM watch_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 120").all(me.id) as Row[]);
    }

    if (joined === "list") {
      if (!me) return json([]);
      return json(db.prepare("SELECT * FROM mylist WHERE user_id = ? ORDER BY added_at DESC").all(me.id) as Row[]);
    }

    if (joined === "rooms") {
      if (!me) return json([]);
      return json(
        db
          .prepare(
            `SELECT r.id, r.code, r.name, r.host_id, r.title, r.poster, r.media_uid, r.is_playing, r.is_locked, r.updated_at,
                    (SELECT COUNT(*) FROM room_members m WHERE m.room_id = r.id) AS members
             FROM rooms r
             WHERE r.closed = 0 AND (r.host_id = ? OR r.id IN (SELECT room_id FROM room_members WHERE user_id = ?))
             ORDER BY r.updated_at DESC LIMIT 30`,
          )
          .all(me.id, me.id) as Row[],
      );
    }

    if (parts[0] === "audio" && parts[1]) {
      const row = db.prepare("SELECT mime, data FROM room_voice WHERE id = ?").get(Number(parts[1])) as Row | undefined;
      if (!row) return new NextResponse("not_found", { status: 404 });
      const base64 = String(row.data).replace(/^data:[^;]+;base64,/, "");
      const bytes = Buffer.from(base64, "base64");
      return new NextResponse(new Uint8Array(bytes), {
        headers: { "Content-Type": String(row.mime || "audio/webm"), "Cache-Control": "private, max-age=86400", "Accept-Ranges": "none" },
      });
    }

    if (parts[0] === "rooms" && parts[1] === "room" && parts[2] && !parts[3]) {
      const room = roomByCode(parts[2]);
      if (!room) return fail("room_not_found", 404);
      if (!me) return json({ room: { code: room.code, name: room.name, locked: Boolean(room.is_locked) }, needAuth: true });
      const roomId = Number(room.id);
      if (!isMember(roomId, me.id) && Boolean(room.is_locked) && Number(room.host_id) !== me.id) return fail("room_locked", 403);
      return json({
        room: publicRoom(room),
        state: roomState(room),
        members: membersOf(roomId),
        me: { id: me.id, isHost: Number(room.host_id) === me.id, joined: isMember(roomId, me.id) },
      });
    }

    if (parts[0] === "rooms" && parts[1] === "room" && parts[2] && parts[3] === "events") {
      if (!me) return fail("unauthorized", 401);
      const room = roomByCode(parts[2]);
      if (!room) return fail("room_not_found", 404);
      const roomId = Number(room.id);
      if (!isMember(roomId, me.id)) return fail("not_member", 403);
      db.prepare("UPDATE room_members SET last_seen = ? WHERE room_id = ? AND user_id = ?").run(now(), roomId, me.id);
      const since = num(q.get("since"), 0);
      const messages = db
        .prepare(
          `SELECT m.id, m.body, m.kind, m.voice_id, m.seconds, m.created_at, m.user_id,
                  u.display_name, u.avatar, u.accent, u.frame, u.name_color
           FROM room_messages m LEFT JOIN users u ON u.id = m.user_id
           WHERE m.room_id = ? AND m.id > ? ORDER BY m.id ASC LIMIT 100`,
        )
        .all(roomId, since) as Row[];
      const member = db.prepare("SELECT muted FROM room_members WHERE room_id = ? AND user_id = ?").get(roomId, me.id) as Row | undefined;
      return json({
        room: publicRoom(room),
        state: roomState(room),
        messages,
        members: membersOf(roomId),
        hostId: Number(room.host_id),
        me: { muted: Boolean(member?.muted) },
      });
    }

    return fail("not_found", 404);
  } catch (error) {
    return fail(error instanceof Error ? error.message.slice(0, 140) : "server_error", 500);
  }
}

export async function POST(request: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path: seg } = await ctx.params;
  const parts = (seg ?? []).map((p) => decodeURIComponent(p));
  const joined = parts.join("/");
  const db = getDb();
  let body: Row = {};
  try {
    body = (await request.json()) as Row;
  } catch {
    body = {};
  }
  const ua = str(request.headers.get("user-agent"), 120);

  try {
    /* ------------------------------- الحسابات ------------------------------- */
    if (joined === "auth/register") {
      const email = str(body.email, 120).toLowerCase();
      const username = str(body.username, 24).toLowerCase().replace(/[^a-z0-9_.]/g, "");
      const password = String(body.password ?? "");
      const confirm = String(body.confirm ?? body.password ?? "");
      const displayName = str(body.displayName, 40) || username;

      if (!EMAIL_RE.test(email)) return fail("اكتب بريداً إلكترونياً صحيحاً.");
      if (username.length < 3) return fail("اسم المستخدم قصير — 3 أحرف على الأقل.");
      if (password.length < 6) return fail("كلمة المرور قصيرة — 6 أحرف على الأقل.");
      if (password !== confirm) return fail("كلمتا المرور غير متطابقتين.");
      if (db.prepare("SELECT 1 FROM users WHERE email = ?").get(email)) return fail("هذا البريد مسجّل مسبقاً.");
      if (db.prepare("SELECT 1 FROM users WHERE username = ?").get(username)) return fail("اسم المستخدم محجوز، جرّب غيره.");

      const salt = crypto.randomBytes(16).toString("hex");
      const result = db
        .prepare("INSERT INTO users (username, email, display_name, pass_hash, salt, created_at) VALUES (?,?,?,?,?,?)")
        .run(username, email, displayName, hashPassword(password, salt), salt, now());
      const userId = Number(result.lastInsertRowid);
      const token = createSession(userId, ua);
      const created = currentUser(new NextRequest(request.url, { headers: request.headers })) ?? null;
      void created;
      const row = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as Row;
      return json(
        {
          user: {
            id: userId,
            username: String(row.username),
            email: String(row.email),
            displayName: String(row.display_name),
            avatar: "",
            accent: "#e11d2e",
            frame: "none",
            nameColor: "",
            bio: "",
            banner: "",
            prefs: {},
            createdAt: Number(row.created_at),
          },
        },
        200,
        token,
      );
    }

    if (joined === "auth/login") {
      const login = str(body.login ?? body.username ?? body.email, 120).toLowerCase();
      const password = String(body.password ?? "");
      const row = (db.prepare("SELECT * FROM users WHERE username = ? OR email = ?").get(login, login) as Row | undefined) ?? undefined;
      if (!row) return fail("البيانات غير صحيحة.", 401);
      if (!safeEqual(hashPassword(password, String(row.salt)), String(row.pass_hash))) return fail("البيانات غير صحيحة.", 401);
      const token = createSession(Number(row.id), ua);
      return json(
        {
          user: {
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
            prefs: {},
            createdAt: Number(row.created_at),
          },
        },
        200,
        token,
      );
    }

    if (joined === "auth/logout") {
      const me = currentUser(request);
      if (me) db.prepare("DELETE FROM sessions WHERE token = ?").run(me.token);
      const res = json({ ok: true });
      res.cookies.set(COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
      return res;
    }

    if (joined === "profile") {
      const me = currentUser(request);
      if (!me) return fail("unauthorized", 401);
      const displayName = str(body.displayName, 40) || me.displayName;
      const username = str(body.username, 24).toLowerCase().replace(/[^a-z0-9_.]/g, "") || me.username;
      const avatar = String(body.avatar ?? me.avatar).slice(0, 1_200_000);
      const accent = /^#[0-9a-fA-F]{6}$/.test(str(body.accent, 7)) ? str(body.accent, 7) : me.accent;
      const frame = str(body.frame, 16) || me.frame;
      const nameColor = /^(#[0-9a-fA-F]{6})?$/.test(str(body.nameColor, 7)) ? str(body.nameColor, 7) : me.nameColor;
      const bio = str(body.bio, 160);
      const banner = String(body.banner ?? me.banner).slice(0, 1_200_000);

      if (username !== me.username) {
        if (username.length < 3) return fail("اسم المستخدم قصير.");
        if (db.prepare("SELECT 1 FROM users WHERE username = ? AND id <> ?").get(username, me.id)) return fail("اسم المستخدم محجوز.");
      }
      db.prepare("UPDATE users SET display_name = ?, username = ?, avatar = ?, accent = ?, frame = ?, name_color = ?, bio = ?, banner = ? WHERE id = ?").run(
        displayName, username, avatar, accent, frame, nameColor, bio, banner, me.id,
      );
      const refreshed = currentUser(request);
      return json({ user: refreshed ? publicUser(refreshed) : null });
    }

    if (joined === "account") {
      const me = currentUser(request);
      if (!me) return fail("unauthorized", 401);
      const password = String(body.password ?? "");
      const row = db.prepare("SELECT salt, pass_hash FROM users WHERE id = ?").get(me.id) as Row;
      if (!safeEqual(hashPassword(password, String(row.salt)), String(row.pass_hash))) return fail("كلمة المرور الحالية خاطئة.", 401);
      const email = str(body.email, 120).toLowerCase();
      if (!EMAIL_RE.test(email)) return fail("بريد غير صحيح.");
      if (db.prepare("SELECT 1 FROM users WHERE email = ? AND id <> ?").get(email, me.id)) return fail("هذا البريد مستخدم بحساب آخر.");
      db.prepare("UPDATE users SET email = ? WHERE id = ?").run(email, me.id);
      return json({ ok: true, email });
    }

    if (joined === "password") {
      const me = currentUser(request);
      if (!me) return fail("unauthorized", 401);
      const newPass = String(body.newPassword ?? "");
      const confirm = String(body.confirm ?? newPass);
      if (newPass.length < 6) return fail("كلمة المرور الجديدة قصيرة.");
      if (newPass !== confirm) return fail("كلمتا المرور غير متطابقتين.");
      const row = db.prepare("SELECT salt, pass_hash FROM users WHERE id = ?").get(me.id) as Row;
      if (!safeEqual(hashPassword(String(body.oldPassword ?? ""), String(row.salt)), String(row.pass_hash)))
        return fail("كلمة المرور الحالية خاطئة.", 401);
      const salt = crypto.randomBytes(16).toString("hex");
      db.prepare("UPDATE users SET salt = ?, pass_hash = ? WHERE id = ?").run(salt, hashPassword(newPass, salt), me.id);
      db.prepare("DELETE FROM sessions WHERE user_id = ? AND token <> ?").run(me.id, me.token);
      return json({ ok: true });
    }

    if (joined === "prefs") {
      const me = currentUser(request);
      if (!me) return fail("unauthorized", 401);
      const prefs = typeof body.prefs === "object" && body.prefs ? body.prefs : {};
      db.prepare("UPDATE users SET prefs = ? WHERE id = ?").run(JSON.stringify(prefs).slice(0, 4000), me.id);
      return json({ prefs });
    }

    /* ------------------------------ التفاعلات ------------------------------ */
    if (joined === "view") {
      const uid = str(body.uid, 80);
      if (!uid) return fail("missing_uid");
      const title = str(body.title, 160);
      const poster = str(body.poster, 400);
      const kind = str(body.kind, 12) || "movie";
      ensureStat(uid, title, poster, kind);
      const me = currentUser(request);
      const day = new Date().toISOString().slice(0, 10);
      const visitor = visitorHash(request) + (me ? `u${me.id}` : "");
      const inserted = db.prepare("INSERT OR IGNORE INTO views (media_uid, visitor, day, created_at) VALUES (?,?,?,?)").run(uid, visitor, day, now());
      if (Number(inserted.changes) > 0) db.prepare("UPDATE media_stats SET views = views + 1 WHERE media_uid = ?").run(uid);
      if (me) {
        db.prepare(
          `INSERT INTO watch_history (user_id, media_uid, title, poster, kind, created_at) VALUES (?,?,?,?,?,?)
           ON CONFLICT(user_id, media_uid) DO UPDATE SET created_at = excluded.created_at`,
        ).run(me.id, uid, title, poster, kind, now());
      }
      const stat = db.prepare("SELECT views FROM media_stats WHERE media_uid = ?").get(uid) as Row;
      return json({ views: Number(stat?.views ?? 0), counted: Number(inserted.changes) > 0 });
    }

    if (joined === "rate") {
      const me = currentUser(request);
      if (!me) return fail("unauthorized", 401);
      const uid = str(body.uid, 80);
      const stars = Math.max(1, Math.min(5, Math.round(num(body.stars, 0))));
      if (!uid || !stars) return fail("bad_rate");
      ensureStat(uid, str(body.title, 160), str(body.poster, 400), str(body.kind, 12) || "movie");
      const prev = db.prepare("SELECT stars FROM ratings WHERE user_id = ? AND media_uid = ?").get(me.id, uid) as Row | undefined;
      if (prev) {
        db.prepare("UPDATE ratings SET stars = ?, updated_at = ? WHERE user_id = ? AND media_uid = ?").run(stars, now(), me.id, uid);
        db.prepare("UPDATE media_stats SET rating_sum = rating_sum - ? + ? WHERE media_uid = ?").run(Number(prev.stars), stars, uid);
      } else {
        db.prepare("INSERT INTO ratings (user_id, media_uid, stars, updated_at) VALUES (?,?,?,?)").run(me.id, uid, stars, now());
        db.prepare("UPDATE media_stats SET rating_sum = rating_sum + ?, rating_count = rating_count + 1 WHERE media_uid = ?").run(stars, uid);
      }
      const stat = db.prepare("SELECT rating_sum, rating_count FROM media_stats WHERE media_uid = ?").get(uid) as Row;
      const count = Number(stat.rating_count);
      return json({ ratingSum: Number(stat.rating_sum), ratingCount: count, average: count ? Number(stat.rating_sum) / count : 0, myRating: stars });
    }

    if (joined === "react") {
      const me = currentUser(request);
      if (!me) return fail("unauthorized", 401);
      const uid = str(body.uid, 80);
      const value = Math.round(num(body.value, 0));
      if (!uid || ![1, -1].includes(value)) return fail("bad_reaction");
      ensureStat(uid, str(body.title, 160), str(body.poster, 400), str(body.kind, 12) || "movie");
      const prev = db.prepare("SELECT value FROM reactions WHERE user_id = ? AND media_uid = ?").get(me.id, uid) as Row | undefined;
      const prevValue = prev ? Number(prev.value) : 0;
      if (prevValue === value) {
        db.prepare("DELETE FROM reactions WHERE user_id = ? AND media_uid = ?").run(me.id, uid);
        db.prepare(`UPDATE media_stats SET ${value === 1 ? "likes = likes - 1" : "dislikes = dislikes - 1"} WHERE media_uid = ?`).run(uid);
        const stat = db.prepare("SELECT likes, dislikes FROM media_stats WHERE media_uid = ?").get(uid) as Row;
        return json({ likes: Number(stat.likes), dislikes: Number(stat.dislikes), myReaction: 0 });
      }
      if (prev) {
        db.prepare("UPDATE reactions SET value = ?, updated_at = ? WHERE user_id = ? AND media_uid = ?").run(value, now(), me.id, uid);
        if (prevValue === 1) db.prepare("UPDATE media_stats SET likes = likes - 1 WHERE media_uid = ?").run(uid);
        else db.prepare("UPDATE media_stats SET dislikes = dislikes - 1 WHERE media_uid = ?").run(uid);
      } else {
        db.prepare("INSERT INTO reactions (user_id, media_uid, value, updated_at) VALUES (?,?,?,?)").run(me.id, uid, value, now());
      }
      db.prepare(`UPDATE media_stats SET ${value === 1 ? "likes = likes + 1" : "dislikes = dislikes + 1"} WHERE media_uid = ?`).run(uid);
      const stat = db.prepare("SELECT likes, dislikes FROM media_stats WHERE media_uid = ?").get(uid) as Row;
      return json({ likes: Number(stat.likes), dislikes: Number(stat.dislikes), myReaction: value });
    }

    if (joined === "list") {
      const me = currentUser(request);
      if (!me) return fail("unauthorized", 401);
      const action = str(body.action, 10);
      const uid = str(body.uid, 80);
      if (action !== "bulk" && !uid) return fail("missing_uid");
      if (action === "remove") {
        db.prepare("DELETE FROM mylist WHERE user_id = ? AND media_uid = ?").run(me.id, uid);
        return json({ ok: true });
      }
      if (action === "add") {
        db.prepare(
          `INSERT INTO mylist (user_id, media_uid, title, poster, kind, added_at) VALUES (?,?,?,?,?,?)
           ON CONFLICT(user_id, media_uid) DO UPDATE SET title = excluded.title, poster = excluded.poster`,
        ).run(me.id, uid, str(body.title, 160), str(body.poster, 400), str(body.kind, 12) || "movie", now());
        return json({ ok: true });
      }
      if (action === "bulk") {
        const items = Array.isArray(body.items) ? (body.items as Row[]).slice(0, 200) : [];
        for (const item of items) {
          const itemUid = str(item.uid, 80);
          if (!itemUid) continue;
          db.prepare("INSERT OR IGNORE INTO mylist (user_id, media_uid, title, poster, kind, added_at) VALUES (?,?,?,?,?,?)").run(
            me.id, itemUid, str(item.title, 160), str(item.poster, 400), str(item.kind, 12) || "movie", now(),
          );
        }
        return json(db.prepare("SELECT * FROM mylist WHERE user_id = ? ORDER BY added_at DESC").all(me.id) as Row[]);
      }
      return fail("bad_action");
    }

    /* ---------------------------------- الغرف --------------------------------- */
    if (joined === "rooms") {
      const me = currentUser(request);
      if (!me) return fail("unauthorized", 401);
      const name = str(body.name, 60) || "غرفة سينما";
      const sources = Array.isArray(body.sources) ? body.sources.slice(0, 12) : [];
      let code = roomCode();
      for (let i = 0; i < 6 && db.prepare("SELECT 1 FROM rooms WHERE code = ?").get(code); i++) code = roomCode();
      const result = db
        .prepare(
          `INSERT INTO rooms (code, host_id, name, media_uid, title, poster, sources, sub_ar, sub_en, is_playing, position, rate, starts_at, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,0,0,1,?,?,?)`,
        )
        .run(
          code, me.id, name, str(body.mediaUid, 80), str(body.title, 160), str(body.poster, 400),
          JSON.stringify(sources), str(body.subAr, 300), str(body.subEn, 300), now(), now(), now(),
        );
      const roomId = Number(result.lastInsertRowid);
      db.prepare("INSERT INTO room_members (room_id, user_id, joined_at, last_seen) VALUES (?,?,?,?)").run(roomId, me.id, now(), now());
      db.prepare("INSERT INTO room_messages (room_id, user_id, body, kind, created_at) VALUES (?,?,?,?,?)").run(roomId, me.id, "أُنشئت الغرفة", "system", now());
      return json({ code, id: roomId });
    }

    if (joined === "rooms/join") {
      const me = currentUser(request);
      if (!me) return fail("unauthorized", 401);
      const room = roomByCode(str(body.code, 10));
      if (!room) return fail("لا توجد غرفة بهذا الرمز.", 404);
      const roomId = Number(room.id);
      if (isBanned(roomId, me.id)) return fail("تم إخراجك من هذه الغرفة.", 403);
      if (!isMember(roomId, me.id)) {
        if (Boolean(room.is_locked)) return fail("الغرفة مقفلة حالياً.", 403);
        db.prepare("INSERT INTO room_members (room_id, user_id, joined_at, last_seen) VALUES (?,?,?,?)").run(roomId, me.id, now(), now());
        db.prepare("INSERT INTO room_messages (room_id, user_id, body, kind, created_at) VALUES (?,?,?,?,?)").run(roomId, me.id, "انضم إلى الغرفة", "system", now());
      } else {
        db.prepare("UPDATE room_members SET last_seen = ? WHERE room_id = ? AND user_id = ?").run(now(), roomId, me.id);
      }
      return json({ code: String(room.code) });
    }

    if (parts[0] === "rooms" && parts[1] === "room" && parts[2]) {
      const me = currentUser(request);
      if (!me) return fail("unauthorized", 401);
      const room = roomByCode(parts[2]);
      if (!room) return fail("room_not_found", 404);
      const roomId = Number(room.id);
      const action = parts[3] ?? "";
      const host = Number(room.host_id) === me.id;
      if (!isMember(roomId, me.id) && !host) return fail("not_member", 403);

      if (action === "state") {
        if (!host) return fail("host_only", 403);
        const playing = body.playing === undefined ? Boolean(room.is_playing) : Boolean(body.playing);
        const position = Math.max(0, num(body.position, Number(room.position)));
        const rate = Math.max(0.25, Math.min(4, num(body.rate, Number(room.rate) || 1)));
        const resuming = playing && !Boolean(room.is_playing);
        const at = now() + (resuming ? 900 : 0);
        db.prepare("UPDATE rooms SET is_playing = ?, position = ?, rate = ?, starts_at = ?, updated_at = ? WHERE id = ?").run(
          playing ? 1 : 0, position, rate, at, now(), roomId,
        );
        return json({ state: { playing, position, rate, at, serverTime: now() } });
      }

      if (action === "media") {
        if (!host) return fail("host_only", 403);
        const sources = Array.isArray(body.sources) ? body.sources.slice(0, 12) : [];
        db.prepare(
          "UPDATE rooms SET media_uid = ?, title = ?, poster = ?, sources = ?, sub_ar = ?, sub_en = ?, position = 0, is_playing = 0, starts_at = ?, updated_at = ? WHERE id = ?",
        ).run(
          str(body.mediaUid, 80), str(body.title, 160), str(body.poster, 400), JSON.stringify(sources),
          str(body.subAr, 300), str(body.subEn, 300), now(), now(), roomId,
        );
        db.prepare("INSERT INTO room_messages (room_id, user_id, body, kind, created_at) VALUES (?,?,?,?,?)").run(
          roomId, me.id, `غيّر المحتوى إلى: ${str(body.title, 160) || "عمل جديد"}`, "system", now(),
        );
        return json({ ok: true });
      }

      if (action === "theme") {
        if (!host) return fail("host_only", 403);
        db.prepare("UPDATE rooms SET chat_theme = ? WHERE id = ?").run(JSON.stringify(body.theme ?? {}).slice(0, 600), roomId);
        return json({ ok: true });
      }

      if (action === "chat") {
        const member = db.prepare("SELECT muted FROM room_members WHERE room_id = ? AND user_id = ?").get(roomId, me.id) as Row | undefined;
        if (member && Number(member.muted) === 1) return fail("أنت مكتوم في هذه الغرفة.", 403);
        const text = str(body.body, 400);
        if (!text) return fail("empty");
        const result = db.prepare("INSERT INTO room_messages (room_id, user_id, body, kind, created_at) VALUES (?,?,?,?,?)").run(roomId, me.id, text, "chat", now());
        db.prepare("UPDATE rooms SET updated_at = ? WHERE id = ?").run(now(), roomId);
        return json({ id: Number(result.lastInsertRowid) });
      }

      if (action === "voice") {
        const member = db.prepare("SELECT muted FROM room_members WHERE room_id = ? AND user_id = ?").get(roomId, me.id) as Row | undefined;
        if (member && Number(member.muted) === 1) return fail("أنت مكتوم في هذه الغرفة.", 403);
        const data = String(body.data ?? "");
        if (!data.startsWith("data:audio") || data.length < 400) return fail("bad_audio");
        if (data.length > MAX_VOICE) return fail("المقطع طويل جداً — حدّ أقصى 60 ثانية.");
        const seconds = Math.max(0, Math.min(90, num(body.seconds, 0)));
        const mime = data.slice(5, data.indexOf(";")) || "audio/webm";
        const inserted = db
          .prepare("INSERT INTO room_voice (room_id, user_id, mime, seconds, data, created_at) VALUES (?,?,?,?,?,?)")
          .run(roomId, me.id, mime, seconds, data, now());
        const voiceId = Number(inserted.lastInsertRowid);
        const message = db
          .prepare("INSERT INTO room_messages (room_id, user_id, body, kind, voice_id, seconds, created_at) VALUES (?,?,?,?,?,?,?)")
          .run(roomId, me.id, "رسالة صوتية", "voice", voiceId, seconds, now());
        db.prepare("UPDATE rooms SET updated_at = ? WHERE id = ?").run(now(), roomId);
        return json({ id: Number(message.lastInsertRowid), voiceId });
      }

      if (action === "kick") {
        if (!host) return fail("host_only", 403);
        const target = num(body.userId, 0);
        if (!target || target === me.id) return fail("bad_target");
        db.prepare("DELETE FROM room_members WHERE room_id = ? AND user_id = ?").run(roomId, target);
        db.prepare("INSERT OR IGNORE INTO room_bans (room_id, user_id) VALUES (?,?)").run(roomId, target);
        db.prepare("INSERT INTO room_messages (room_id, user_id, body, kind, created_at) VALUES (?,?,?,?,?)").run(roomId, me.id, "تم إخراج عضو من الغرفة", "system", now());
        return json({ ok: true });
      }

      if (action === "mute") {
        if (!host) return fail("host_only", 403);
        const target = num(body.userId, 0);
        if (!target) return fail("bad_target");
        const muted = body.muted ? 1 : 0;
        db.prepare("UPDATE room_members SET muted = ? WHERE room_id = ? AND user_id = ?").run(muted, roomId, target);
        return json({ ok: true, muted: Boolean(muted) });
      }

      if (action === "lock") {
        if (!host) return fail("host_only", 403);
        const locked = body.locked ? 1 : 0;
        db.prepare("UPDATE rooms SET is_locked = ? WHERE id = ?").run(locked, roomId);
        return json({ locked: Boolean(locked) });
      }

      if (action === "leave") {
        db.prepare("DELETE FROM room_members WHERE room_id = ? AND user_id = ?").run(roomId, me.id);
        return json({ ok: true });
      }

      if (action === "close") {
        if (!host) return fail("host_only", 403);
        db.prepare("UPDATE rooms SET closed = 1 WHERE id = ?").run(roomId);
        db.prepare("INSERT INTO room_messages (room_id, user_id, body, kind, created_at) VALUES (?,?,?,?,?)").run(roomId, me.id, "أُغلقت الغرفة", "system", now());
        return json({ ok: true });
      }

      return fail("not_found", 404);
    }

    return fail("not_found", 404);
  } catch (error) {
    return fail(error instanceof Error ? error.message.slice(0, 160) : "server_error", 500);
  }
}

export async function DELETE() {
  return fail("not_found", 404);
}

export const revalidate = 0;
export const maxDuration = 30;
export const _internal = { metricsFor, DAY };
