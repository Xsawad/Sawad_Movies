'use strict';
const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const level = LEVELS[process.env.LOG_LEVEL] ?? LEVELS.info;

function ts() { return new Date().toISOString().replace('T', ' ').slice(0, 19); }
function write(lvl, args) {
  if (LEVELS[lvl] > level) return;
  const line = `[${ts()}] ${lvl.toUpperCase().padEnd(5)} ${args.map(a =>
    typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ')}`;
  (lvl === 'error' ? console.error : console.log)(line);
}
module.exports = {
  error: (...a) => write('error', a),
  warn: (...a) => write('warn', a),
  info: (...a) => write('info', a),
  debug: (...a) => write('debug', a),
};
