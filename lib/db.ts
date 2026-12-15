/* قاعدة البيانات المحلية (SQLite) — ملف واحد داخل المشروع: data/social.db
   كل شيء محلي 100%: حسابات، تقييمات، إعجابات، مشاهدات، قائمة، سجل مشاهدة، غرف، صوت. */

import fs from "node:fs";
import path from "node:path";

interface Statement {
  all: (...args: unknown[]) => unknown[];
  get: (...args: unknown[]) => unknown;
  run: (...args: unknown[]) => { changes: number; lastInsertRowid: number | bigint };
}

interface SqliteDb {
  exec: (sql: string) => void;
  prepare: (sql: string) => Statement;
  close: () => void;
}

type DatabaseCtor = new (file: string) => SqliteDb;

function loadSqlite(): DatabaseCtor {
  const builtins = (process as unknown as { getBuiltinModule?: (id: string) => { DatabaseSync?: DatabaseCtor } }).getBuiltinModule;
  if (!builtins) throw new Error("sqlite_unsupported_node");
  const mod = builtins("node:sqlite");
  if (!mod?.DatabaseSync) throw new Error("sqlite_unavailable");
  return mod.DatabaseSync;
}

const DIR = path.join(process.cwd(), "data");
const FILE = path.join(DIR, "social.db");

const BASE = `
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA busy_timeout = 5000;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    pass_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    ua TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS ratings (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    media_uid TEXT NOT NULL,
    stars INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, media_uid)
  );

  CREATE TABLE IF NOT EXISTS reactions (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    media_uid TEXT NOT NULL,
    value INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, media_uid)
  );

  CREATE TABLE IF NOT EXISTS views (
    media_uid TEXT NOT NULL,
    visitor TEXT NOT NULL,
    day TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (media_uid, visitor, day)
  );

  CREATE TABLE IF NOT EXISTS watch_history (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    media_uid TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    poster TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'movie',
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, media_uid)
  );

  CREATE TABLE IF NOT EXISTS media_stats (
    media_uid TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '',
    poster TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'movie',
    views INTEGER NOT NULL DEFAULT 0,
    likes INTEGER NOT NULL DEFAULT 0,
    dislikes INTEGER NOT NULL DEFAULT 0,
    rating_sum INTEGER NOT NULL DEFAULT 0,
    rating_count INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS mylist (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    media_uid TEXT NOT NULL,
    title TEXT NOT NULL,
    poster TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'movie',
    added_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, media_uid)
  );

  CREATE TABLE IF NOT EXISTS rooms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    host_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    media_uid TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL DEFAULT '',
    poster TEXT NOT NULL DEFAULT '',
    sources TEXT NOT NULL DEFAULT '[]',
    sub_ar TEXT NOT NULL DEFAULT '',
    sub_en TEXT NOT NULL DEFAULT '',
    is_playing INTEGER NOT NULL DEFAULT 0,
    position REAL NOT NULL DEFAULT 0,
    rate REAL NOT NULL DEFAULT 1,
    is_locked INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    closed INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS room_members (
    room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    joined_at INTEGER NOT NULL,
    muted INTEGER NOT NULL DEFAULT 0,
    last_seen INTEGER NOT NULL,
    PRIMARY KEY (room_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS room_bans (
    room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (room_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS room_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL,
    body TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'chat',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS room_voice (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL,
    mime TEXT NOT NULL DEFAULT 'audio/webm',
    seconds REAL NOT NULL DEFAULT 0,
    data TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_views_media ON views(media_uid);
  CREATE INDEX IF NOT EXISTS idx_messages_room ON room_messages(room_id, id);
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_history_user ON watch_history(user_id);
`;

/* أعمدة تُضاف للجداول القديمة (ترحيل تلقائي) */
const MIGRATE: Array<[string, string, string]> = [
  ["users", "email", "TEXT NOT NULL DEFAULT ''"],
  ["users", "avatar", "TEXT NOT NULL DEFAULT ''"],
  ["users", "accent", "TEXT NOT NULL DEFAULT '#e11d2e'"],
  ["users", "frame", "TEXT NOT NULL DEFAULT 'none'"],
  ["users", "name_color", "TEXT NOT NULL DEFAULT ''"],
  ["users", "bio", "TEXT NOT NULL DEFAULT ''"],
  ["users", "banner", "TEXT NOT NULL DEFAULT ''"],
  ["users", "prefs", "TEXT NOT NULL DEFAULT '{}'"],
  ["rooms", "starts_at", "INTEGER NOT NULL DEFAULT 0"],
  ["rooms", "chat_theme", "TEXT NOT NULL DEFAULT '{}'"],
  ["room_messages", "voice_id", "INTEGER NOT NULL DEFAULT 0"],
  ["room_messages", "seconds", "REAL NOT NULL DEFAULT 0"],
];

function open(): SqliteDb {
  if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
  const DatabaseSync = loadSqlite();
  const db = new DatabaseSync(FILE);
  db.exec(BASE);

  for (const [table, column, def] of MIGRATE) {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<Record<string, unknown>>;
    if (!cols.some((c) => String(c.name) === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
    }
  }
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email) WHERE email <> '';");
  return db;
}

type Db = ReturnType<typeof open>;
const globalForDb = globalThis as unknown as { __ctDb?: Db };

export function getDb(): Db {
  if (!globalForDb.__ctDb) globalForDb.__ctDb = open();
  return globalForDb.__ctDb;
}
