import crypto from 'node:crypto';
import { HttpError, parseCookies, setCookie } from './http.js';
import { query } from './db.js';

export const SESSION_COOKIE = 'lifeos_session';
const SESSION_DAYS = 30;
const MIN_PASSWORD = 12;
const MAX_FAILS = 10; // 15 daqiqada
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Telegram Mini App initData imzosini tekshiradi; faqat OWNER_ID ga ruxsat. */
export function verifyTelegram(initData, { botToken = process.env.BOT_TOKEN, ownerId = process.env.OWNER_ID, now = Date.now() } = {}) {
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  params.delete('hash');
  const dataCheck = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = hmac('WebAppData', botToken || '');
  const calc = crypto.createHmac('sha256', secret).update(dataCheck).digest('hex');
  if (!hash || !safeEqual(hash, calc)) throw new HttpError(401, "Imzo noto'g'ri");
  const authDate = Number(params.get('auth_date')) * 1000;
  if (now - authDate > 7 * 86400000) throw new HttpError(401, 'Sessiya eskirgan, ilovani qayta oching');
  const user = JSON.parse(params.get('user') || '{}');
  if (!ownerId || String(user.id) !== String(ownerId)) throw new HttpError(403, 'Bu ilova shaxsiy');
  return user;
}

// Brauzer sessiyasi: parol (APP_PASSWORD) bilan kirish, imzolangan cookie.
// Kalit paroldan olinadi: parol almashtirilsa, barcha eski sessiyalar bekor bo'ladi.
export function browserLoginEnabled(password = process.env.APP_PASSWORD) {
  return typeof password === 'string' && password.length >= MIN_PASSWORD;
}

function sessionKey(password = process.env.APP_PASSWORD) {
  return hmac('lifeos-session-v1', `${password}|${process.env.BOT_TOKEN || ''}`);
}

export function signSession(expiresAt, password) {
  return `${expiresAt}.${hmac(sessionKey(password), String(expiresAt)).toString('hex')}`;
}

export function verifySession(token, { password = process.env.APP_PASSWORD, now = Date.now() } = {}) {
  if (!browserLoginEnabled(password) || !token) return false;
  const [exp, sig] = String(token).split('.');
  if (!exp || !sig || Number(exp) < now) return false;
  return safeEqual(sig, signSession(exp, password).split('.')[1]);
}

/** So'rov kim tomonidan: 'telegram' | 'browser'. Aks holda 401. */
export function requireAuth(req) {
  const initData = req.headers['x-init-data'];
  if (initData) {
    verifyTelegram(initData);
    return 'telegram';
  }
  if (verifySession(parseCookies(req)[SESSION_COOKIE])) return 'browser';
  throw new HttpError(401, 'Kirish talab qilinadi');
}

export async function login(req, res, password) {
  if (!browserLoginEnabled()) throw new HttpError(403, 'Brauzer orqali kirish sozlanmagan (APP_PASSWORD)');
  const [{ fails }] = await query(
    "SELECT COUNT(*)::int AS fails FROM lifeos.login_attempts WHERE NOT ok AND at > now() - interval '15 minutes'",
  );
  if (fails >= MAX_FAILS) throw new HttpError(429, "Juda ko'p urinish. 15 daqiqadan keyin qayta urining");
  const given = hmac('cmp', String(password ?? ''));
  const expected = hmac('cmp', process.env.APP_PASSWORD);
  const ok = crypto.timingSafeEqual(given, expected);
  await query('INSERT INTO lifeos.login_attempts (ok) VALUES ($1)', [ok]);
  if (!ok) throw new HttpError(401, "Parol noto'g'ri");
  const exp = Date.now() + SESSION_DAYS * 86400000;
  setCookie(res, SESSION_COOKIE, signSession(exp), { maxAge: SESSION_DAYS * 86400 });
}

export function logout(res) {
  setCookie(res, SESSION_COOKIE, '', { maxAge: 0 });
}
