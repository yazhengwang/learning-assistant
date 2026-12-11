// SQLite 数据库连接与建表（使用 Node.js 22 自带的 node:sqlite，无需安装数据库服务）
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DATA_DIR } from './config.js';

fs.mkdirSync(DATA_DIR, { recursive: true });
export const db = new DatabaseSync(path.join(DATA_DIR, 'app.db'));

// 预写日志模式：读写互不阻塞；备份时请使用 sqlite3 的 .backup 命令
db.exec('PRAGMA journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  phone_cipher TEXT NOT NULL,               -- 加密后的手机号
  phone_hash   TEXT NOT NULL UNIQUE,        -- 手机号哈希，登录时用于查找
  created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,              -- 登录凭证的哈希，不保存明文
  user_id    INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS answer_records (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL,
  question_id TEXT    NOT NULL,
  mode        TEXT    NOT NULL,              -- unit / term / point / custom / redo
  difficulty  INTEGER NOT NULL,
  user_answer TEXT    NOT NULL,
  is_correct  INTEGER NOT NULL,
  created_at  TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_records_user_time ON answer_records(user_id, created_at);

CREATE TABLE IF NOT EXISTS wrong_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL,
  question_id TEXT    NOT NULL,
  wrong_count INTEGER NOT NULL DEFAULT 1,
  status      TEXT    NOT NULL DEFAULT 'learning',  -- learning 未掌握 / mastered 已掌握
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL,
  UNIQUE(user_id, question_id)
);

CREATE TABLE IF NOT EXISTS question_feedback (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  question_id TEXT NOT NULL,
  reason      TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
`);

export const now = () => new Date().toISOString();
