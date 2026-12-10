'use strict';
/**
 * سجلّ المصادر العربية الستة (نسخة Node من unified.py).
 * كل مصدر يصدّر: id, name, short, desc, kinds, categories(), list(), resolve(), health()
 */
const list = [
  require('./cimawbas'),
  require('./shoffree'),
  require('./shooflive'),
  require('./aloytv'),
  require('./akwams'),
  require('./alwanlive'),
];

const byId = new Map(list.map(s => [s.id, s]));

const get = id => byId.get(String(id || '').trim().toLowerCase()) || null;

/** بيانات عامة للواجهة (بلا دوال). */
const publicList = () => list.map(s => ({
  id: s.id, name: s.name, short: s.short, desc: s.desc,
  kinds: s.kinds, defaultCat: s.defaultCat || '',
}));

const KIND_LABEL = { movie: 'فيلم', series: 'مسلسل', live: 'قناة' };

module.exports = { list, get, publicList, KIND_LABEL };
