// Usajili na kuingia kwa wamiliki: nenosiri kwa scrypt, session cookie (HttpOnly, SameSite=Lax)
const crypto = require('crypto');
const db = require('./db');

const SESSION_DAYS = 7;
const COOKIE = 'mc_session';

function hashPassword(pass) {
  const salt = crypto.randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${crypto.scryptSync(String(pass), salt, 64).toString('hex')}`;
}
function verifyPassword(pass, stored) {
  const [, salt, hash] = String(stored).split('$');
  if (!salt || !hash) return false;
  const got = crypto.scryptSync(String(pass), Buffer.from(salt, 'hex'), 64);
  return crypto.timingSafeEqual(got, Buffer.from(hash, 'hex'));
}

const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
function cookies(req) {
  return Object.fromEntries(String(req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((x) => x[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
}

function login(res, operatorId, secure) {
  const token = crypto.randomBytes(32).toString('base64url');
  const exp = new Date(Date.now() + SESSION_DAYS * 86400000);
  db.prepare('INSERT INTO sessions (token_hash, operator_id, expires_at) VALUES (?,?,?)').run(sha(token), operatorId, exp.toISOString());
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Expires=${exp.toUTCString()}${secure ? '; Secure' : ''}`);
}
function logout(req, res) {
  const t = cookies(req)[COOKIE];
  if (t) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(t));
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}
function current(req) {
  const t = cookies(req)[COOKIE];
  if (!t) return null;
  return db.prepare(`SELECT o.* FROM sessions s JOIN operators o ON o.id=s.operator_id
                     WHERE s.token_hash=? AND s.expires_at > ? AND o.status='active'`).get(sha(t), new Date().toISOString()) || null;
}
function requireOperator(req, res, next) {
  const op = current(req);
  if (!op) return res.redirect('/login');
  req.operator = op;
  next();
}

// Kuzuia kubahatisha nenosiri: majaribio 10 kwa dakika 15 kwa kila IP
const attempts = new Map();
function tooManyAttempts(ip) {
  const now = Date.now();
  const a = (attempts.get(ip) || []).filter((t) => now - t < 15 * 60000);
  attempts.set(ip, a);
  return a.length >= 10;
}
function recordFailure(ip) { (attempts.get(ip) || attempts.set(ip, []).get(ip)).push(Date.now()); }

// CSRF: POST kutoka tovuti nyingine (Origin tofauti) inakataliwa
function sameOrigin(req, res, next) {
  if (req.method !== 'POST') return next();
  const origin = req.headers.origin;
  if (origin && new URL(origin).host !== req.headers.host) return res.status(403).send('Ombi limekataliwa (origin)');
  next();
}

module.exports = { hashPassword, verifyPassword, login, logout, current, requireOperator, tooManyAttempts, recordFailure, sameOrigin };
