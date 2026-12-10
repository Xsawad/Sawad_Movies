'use strict';
const fs = require('fs');
const path = require('path');
const log = require('./logger');

const EMPTY = { users: [], favorites: {}, progress: {}, comments: {}, ratings: {}, settings: { featured: [] } };

/** قاعدة بيانات JSON بسيطة: كتابة ذرية (tmp + rename) وحفظ مؤجل. */
class Store {
  constructor(file) {
    this.file = file;
    this.data = EMPTY;
    this._dirty = false;
    this._timer = null;
    this.load();
  }

  load() {
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      this.data = { ...EMPTY, ...JSON.parse(raw) };
    } catch {
      this.data = JSON.parse(JSON.stringify(EMPTY));
      this.flush();
    }
  }

  save() {
    this._dirty = true;
    if (this._timer) return;
    this._timer = setTimeout(() => { this._timer = null; this.flush(); }, 400).unref();
  }

  flush() {
    if (!this._dirty) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 1));
      fs.renameSync(tmp, this.file);
      this._dirty = false;
    } catch (e) { log.error('store flush failed', e.message); }
  }
}
module.exports = { Store };
