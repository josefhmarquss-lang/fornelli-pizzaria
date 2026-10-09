import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { HttpError, nowIso, sha256 } from './util.js';

const DUMMY_HASH = hashPassword('senha-falsa-para-tempo-constante');

export function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const [alg, saltHex, hashHex] = String(stored).split('$');
  if (alg !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(actual, expected);
}

export function validatePasswordStrength(pw) {
  if (typeof pw !== 'string' || pw.length < 10) throw new HttpError(400, 'A senha deve ter ao menos 10 caracteres');
  if (pw.length > 200) throw new HttpError(400, 'Senha longa demais');
}

export function validateEmail(e) {
  if (typeof e !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim()) || e.length > 200) {
    throw new HttpError(400, 'E-mail inválido');
  }
  return e.trim().toLowerCase();
}

export function createSession(db, userId, hours) {
  const token = randomBytes(32).toString('hex');
  const t = new Date();
  const exp = new Date(t.getTime() + hours * 3600_000);
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(t.toISOString());
  db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES (?,?,?,?)')
    .run(sha256(token), userId, exp.toISOString(), t.toISOString());
  return { token, expires: exp };
}

export function getSessionUser(db, token) {
  if (!token) return null;
  const row = db.prepare(
    `SELECT u.id, u.email, u.role, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
  ).get(sha256(token));
  if (!row) return null;
  if (row.expires_at < nowIso()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
    return null;
  }
  return { id: row.id, email: row.email, role: row.role };
}

export function destroySession(db, token) {
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
}

export function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function login(db, email, password) {
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').trim().toLowerCase());
  const ok = verifyPassword(String(password || ''), user ? user.password_hash : DUMMY_HASH);
  return user && ok ? user : null;
}

/** Limita tentativas de login por chave (ip+email). */
export class LoginLimiter {
  constructor(max = 5, windowMs = 15 * 60_000) {
    this.max = max;
    this.windowMs = windowMs;
    this.hits = new Map();
  }
  _recent(key) {
    const now = Date.now();
    const arr = (this.hits.get(key) || []).filter((t) => now - t < this.windowMs);
    this.hits.set(key, arr);
    return arr;
  }
  blocked(key) { return this._recent(key).length >= this.max; }
  fail(key) { this._recent(key).push(Date.now()); }
  reset(key) { this.hits.delete(key); }
}
