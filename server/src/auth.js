// 登录：只凭手机号识别用户，不发短信验证。凭证是随机串，服务端只保存其哈希
import crypto from 'node:crypto';
import { db, now } from './db.js';
import { AES_KEY, HMAC_KEY } from './config.js';

const TOKEN_DAYS = 90; // 登录有效天数
const LOGIN_LIMIT_PER_MINUTE = 10; // 同一来源每分钟最多登录次数

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
const phoneHash = (phone) => crypto.createHmac('sha256', HMAC_KEY).update(`phone:${phone}`).digest('hex');

function encryptPhone(phone) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', AES_KEY, iv);
  const data = Buffer.concat([cipher.update(phone, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}

function decryptPhone(cipherText) {
  const [iv, tag, data] = cipherText.split('.').map((s) => Buffer.from(s, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', AES_KEY, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

const mask = (phone) => phone.replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2');
export const isValidPhone = (phone) => typeof phone === 'string' && /^1\d{10}$/.test(phone);

/**
 * 手机号登录，未注册的手机号自动注册。
 * 新用户必须先完成监护人确认，否则返回 needGuardianConfirm。
 */
export function loginOrRegister(phone, guardianConfirmed) {
  const hash = phoneHash(phone);
  let user = db.prepare('SELECT id, phone_cipher FROM users WHERE phone_hash = ?').get(hash);
  if (!user) {
    if (!guardianConfirmed) return { needGuardianConfirm: true };
    const info = db.prepare('INSERT INTO users (phone_cipher, phone_hash, created_at) VALUES (?, ?, ?)')
      .run(encryptPhone(phone), hash, now());
    user = { id: Number(info.lastInsertRowid) };
  }
  return { user: issueToken(user.id) };
}

function issueToken(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + TOKEN_DAYS * 86400 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(sha256(token), userId, now(), expires);
  return publicUser(userId, token);
}

function publicUser(userId, token) {
  const row = db.prepare('SELECT phone_cipher FROM users WHERE id = ?').get(userId);
  return { id: userId, phoneMasked: mask(decryptPhone(row.phone_cipher)), token };
}

/** 根据请求头中的凭证找到用户，找不到返回 null */
export function userFromRequest(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.id, u.phone_cipher FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?`).get(sha256(token), now());
  if (!row) return null;
  return publicUser(row.id);
}

export function attachUser(req, _res, next) {
  req.user = userFromRequest(req);
  next();
}

export function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'needLogin', message: '请先登录' });
  next();
}

export function logout(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
}

/** 删除账号及其全部学习数据 */
export function deleteAccount(userId) {
  db.exec('BEGIN');
  try {
    for (const table of ['sessions', 'answer_records', 'wrong_items']) {
      db.prepare(`DELETE FROM ${table} WHERE user_id = ?`).run(userId);
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/** 登录接口的简单频率限制 */
const loginAttempts = new Map();
export function loginRateLimit(req, res, next) {
  const key = req.ip;
  const currentMinute = Math.floor(Date.now() / 60000);
  const record = loginAttempts.get(key);
  if (!record || record.minute !== currentMinute) {
    loginAttempts.set(key, { minute: currentMinute, count: 1 });
    return next();
  }
  record.count += 1;
  if (record.count > LOGIN_LIMIT_PER_MINUTE) return res.status(429).json({ error: 'tooMany', message: '操作太频繁，请稍后再试' });
  next();
}
