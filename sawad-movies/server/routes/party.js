'use strict';
/**
 * غرف مشاهدة جماعية (Watch Party) بلا WebSocket:
 * SSE للبثّ الفوري + POST للأحداث. تعمل على أي استضافة تدعم HTTP الطويل.
 */
const crypto = require('crypto');
const { sendJSON, fail, readBody } = require('../lib/http');
const log = require('../lib/logger');

const rooms = new Map();     // code -> { data, clients:Set<res>, timer }
const TTL = 6 * 3600 * 1000; // 6 ساعات
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const newCode = () => Array.from({ length: 6 }, () =>
  CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join('');

function broadcast(room, type, payload) {
  const msg = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of room.clients) { try { res.write(msg); } catch { room.clients.delete(res); } }
}

function snapshot(room) {
  const d = room.data;
  return {
    code: d.code, title: d.title, itemId: d.itemId, src: d.src,
    hostName: d.hostName, playing: d.playing, t: d.t, at: Date.now(),
    guests: room.clients.size, chat: d.chat.slice(-50),
  };
}

module.exports = (ctx) => {
  const { router } = ctx;

  // تنظيف الغرف المنتهية
  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms) {
      if (now - room.data.createdAt > TTL && room.clients.size === 0) {
        clearInterval(room.timer); rooms.delete(code);
      }
    }
  }, 60000).unref();

  router.post('/api/party', async (req, res) => {
    const body = await readBody(req).catch(() => null);
    if (!body || !body.itemId || !body.src) return fail(res, 400, 'itemId وsrc مطلوبان');
    let code = newCode();
    while (rooms.has(code)) code = newCode();
    const token = crypto.randomUUID();
    const room = {
      data: {
        code, token, itemId: String(body.itemId), title: String(body.title || '').slice(0, 120),
        src: String(body.src), hostName: String(body.hostName || 'المضيف').slice(0, 30),
        playing: false, t: 0, createdAt: Date.now(),
        chat: [{ name: 'النظام', text: 'أُنشئت الغرفة — شارك الرمز مع أصدقائك', at: Date.now(), sys: true }],
      },
      clients: new Set(), timer: null,
    };
    rooms.set(code, room);
    room.timer = setInterval(() => {
      for (const r of room.clients) { try { r.write(': ping\n\n'); } catch { room.clients.delete(r); } }
      if (room.clients.size === 0 && Date.now() - room.data.createdAt > TTL) { clearInterval(room.timer); rooms.delete(code); }
    }, 20000);
    room.timer.unref();
    log.info('party created', code);
    sendJSON(res, 201, { ok: true, code, token });
  });

  router.get('/api/party/:code', (req, res) => {
    const room = rooms.get(String(req.params.code).toUpperCase());
    if (!room) return fail(res, 404, 'الغرفة غير موجودة أو انتهت');
    sendJSON(res, 200, { ok: true, party: snapshot(room) });
  });

  /** SSE: كل التحديثات الفورية. */
  router.get('/api/party/:code/stream', (req, res) => {
    const room = rooms.get(String(req.params.code).toUpperCase());
    if (!room) return fail(res, 404, 'الغرفة غير موجودة');
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write(': connected\n\n');
    room.clients.add(res);
    broadcast(room, 'presence', { guests: room.clients.size });
    res.write(`event: state\ndata: ${JSON.stringify(snapshot(room))}\n\n`);
    req.on('close', () => {
      room.clients.delete(res);
      broadcast(room, 'presence', { guests: room.clients.size });
    });
  });

  router.post('/api/party/:code/action', async (req, res) => {
    const room = rooms.get(String(req.params.code).toUpperCase());
    if (!room) return fail(res, 404, 'الغرفة غير موجودة');
    const body = await readBody(req).catch(() => null);
    if (!body || !body.type) return fail(res, 400, 'type مطلوب');
    const d = room.data;

    if (body.type === 'chat') {
      const text = String(body.text || '').trim().slice(0, 300);
      if (!text) return fail(res, 400, 'نص فارغ');
      const msg = { name: String(body.name || 'ضيف').slice(0, 30), text, at: Date.now() };
      d.chat.push(msg);
      if (d.chat.length > 200) d.chat.shift();
      broadcast(room, 'chat', msg);
      return sendJSON(res, 200, { ok: true });
    }

    // تحكم التشغيل: للمضيف فقط
    if (body.token !== d.token) return fail(res, 403, 'المضيف فقط يتحكم بالتشغيل');
    if (body.type === 'play' || body.type === 'pause') {
      d.playing = body.type === 'play';
      d.t = Number(body.t) || d.t;
    } else if (body.type === 'seek') {
      d.t = Math.max(0, Number(body.t) || 0);
    } else if (body.type === 'sync') {
      d.t = Number(body.t) || d.t;
    } else return fail(res, 400, 'نوع غير معروف');

    d.at = Date.now();
    broadcast(room, 'state', snapshot(room));
    sendJSON(res, 200, { ok: true });
  });

  router.post('/api/party/:code/close', async (req, res) => {
    const code = String(req.params.code).toUpperCase();
    const room = rooms.get(code);
    if (!room) return fail(res, 404, 'الغرفة غير موجودة');
    const body = await readBody(req).catch(() => null);
    if (!body || body.token !== room.data.token) return fail(res, 403, 'المضيف فقط');
    broadcast(room, 'closed', { code });
    for (const r of room.clients) { try { r.end(); } catch {} }
    clearInterval(room.timer); rooms.delete(code);
    sendJSON(res, 200, { ok: true });
  });
};
