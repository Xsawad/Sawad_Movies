import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { currentUser, isMember, membersOf, now, publicRoom, roomByCode, roomState, type Row } from "@/lib/social-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** مزامنة سريعة خفيفة: حالة الغرفة + الرسائل الجديدة + الأعضاء. */
export async function GET(request: NextRequest) {
  const me = currentUser(request);
  if (!me) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const code = (request.nextUrl.searchParams.get("code") ?? "").toUpperCase();
  const since = Number(request.nextUrl.searchParams.get("since") ?? 0) || 0;
  const room = roomByCode(code);
  if (!room) return NextResponse.json({ ok: false, error: "room_not_found" }, { status: 404 });
  const roomId = Number(room.id);
  if (!isMember(roomId, me.id)) return NextResponse.json({ ok: false, error: "not_member" }, { status: 403 });

  const db = getDb();
  db.prepare("UPDATE room_members SET last_seen = ? WHERE room_id = ? AND user_id = ?").run(now(), roomId, me.id);

  const messages = since
    ? (db
        .prepare(
          `SELECT m.id, m.body, m.kind, m.voice_id, m.seconds, m.created_at, m.user_id,
                  u.display_name, u.avatar, u.accent, u.frame, u.name_color
           FROM room_messages m LEFT JOIN users u ON u.id = m.user_id
           WHERE m.room_id = ? AND m.id > ? ORDER BY m.id ASC LIMIT 60`,
        )
        .all(roomId, since) as Row[])
    : [];

  const member = db.prepare("SELECT muted FROM room_members WHERE room_id = ? AND user_id = ?").get(roomId, me.id) as Row | undefined;

  return NextResponse.json(
    {
      ok: true,
      data: {
        room: publicRoom(room),
        state: roomState(room),
        messages,
        members: membersOf(roomId),
        hostId: Number(room.host_id),
        me: { muted: Boolean(member?.muted) },
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
