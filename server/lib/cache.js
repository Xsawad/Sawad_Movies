'use strict';
const fs = require('fs');
const path = require('path');
const log = require('./logger');

/**
 * كاش من مستويين: ذاكرة سريعة + ملفات على القرص تبقى بعد إعادة التشغيل.
 * يمنع ضرب المصادر الخارجية في كل طلب.
 */
class Cache {
  constructor({ dir = null, maxEntries = 500 } = {}) {
    this.dir = dir; this.max = maxEntries; this.mem = new Map();
    this.stats_ = { hits: 0, misses: 0, sets: 0 };
    if (dir) fs.mkdirSync(dir, { recursive: true });
  }

  _file(key) {
    const h = require('crypto').createHash('sha1').update(key).digest('hex');
    return path.join(this.dir, h + '.json');
  }

  get(key, ttlMs) {
    const hit = this.mem.get(key);
    if (hit && Date.now() - hit.t < ttlMs) { this.stats_.hits++; return hit.v; }
    this.stats_.misses++;
    if (!this.dir) return null;
    try {
      const raw = JSON.parse(fs.readFileSync(this._file(key), 'utf8'));
      if (Date.now() - raw.t >= ttlMs) return null;
      this.mem.set(key, raw);
      return raw.v;
    } catch { return null; }
  }

  set(key, value) {
    this.stats_.sets++;
    const rec = { t: Date.now(), v: value };
    this.mem.set(key, rec);
    if (this.mem.size > this.max) this.mem.delete(this.mem.keys().next().value);
    if (this.dir) {
      try { fs.writeFileSync(this._file(key), JSON.stringify(rec)); }
      catch (e) { log.warn('cache write failed', e.message); }
    }
    return value;
  }

  /** ينفّذ fn إن لم تكن القيمة موجودة، ويجمع الطلبات المتزامنة على نفس المفتاح. */
  async wrap(key, ttlMs, fn) {
    const hit = this.get(key, ttlMs);
    if (hit !== null && hit !== undefined) return hit;
    if (!this.pending) this.pending = new Map();
    if (this.pending.has(key)) return this.pending.get(key);
    const p = (async () => {
      try { const v = await fn(); this.set(key, v); return v; }
      finally { this.pending.delete(key); }
    })();
    this.pending.set(key, p);
    return p;
  }

  stats() {
    let files = 0, bytes = 0;
    if (this.dir) {
      for (const f of fs.readdirSync(this.dir)) {
        files++;
        try { bytes += fs.statSync(path.join(this.dir, f)).size; } catch {}
      }
    }
    const total = this.stats_.hits + this.stats_.misses;
    return { memory: this.mem.size, diskFiles: files, diskBytes: bytes,
      hits: this.stats_.hits, misses: this.stats_.misses, sets: this.stats_.sets,
      hitRate: total ? Math.round((this.stats_.hits / total) * 100) : 0 };
  }

  clear() {
    this.mem.clear();
    if (this.dir) for (const f of fs.readdirSync(this.dir)) {
      try { fs.unlinkSync(path.join(this.dir, f)); } catch {}
    }
  }
}
module.exports = { Cache };
