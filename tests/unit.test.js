import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyTelegram, signSession, verifySession, browserLoginEnabled } from '../api/_lib/auth.js';
import { toCsv } from '../api/_lib/csv.js';
import { routePath } from '../api/index.js';
import { addDays, today } from '../api/_lib/time.js';

function initData(user, { token = 'test-bot-token', authDate = Math.floor(Date.now() / 1000) } = {}) {
  const params = new URLSearchParams({ auth_date: String(authDate), user: JSON.stringify(user) });
  const check = [...params.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  params.set('hash', crypto.createHmac('sha256', secret).update(check).digest('hex'));
  return params.toString();
}

test('Telegram: egasi kiradi, begona va soxta imzo kirmaydi', () => {
  assert.equal(verifyTelegram(initData({ id: 42 })).id, 42);
  assert.throws(() => verifyTelegram(initData({ id: 7 })), { status: 403 });
  assert.throws(() => verifyTelegram(initData({ id: 42 }, { token: 'boshqa' })), { status: 401 });
  const old = Math.floor(Date.now() / 1000) - 8 * 86400;
  assert.throws(() => verifyTelegram(initData({ id: 42 }, { authDate: old })), { status: 401 });
});

test('Brauzer sessiyasi: imzo, muddat va parol almashishi', () => {
  const exp = Date.now() + 60000;
  const token = signSession(exp);
  assert.equal(verifySession(token), true);
  assert.equal(verifySession(token, { password: 'boshqa uzun parol 123' }), false);
  assert.equal(verifySession(signSession(Date.now() - 1)), false);
  assert.equal(verifySession(token.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a'))), false);
  assert.equal(verifySession('garbage'), false);
  assert.equal(browserLoginEnabled('qisqa'), false);
  assert.equal(verifySession(token, { password: 'qisqa' }), false);
});

test('CSV: qo\'shtirnoq, vergul va yangi qator', () => {
  const csv = toCsv([{ a: 'x, "y"', b: null, c: { k: 1 } }, { a: 'line\nbreak', b: 2, c: 'ok' }]);
  assert.equal(csv, '\uFEFFa,b,c\r\n"x, ""y""",,"{""k"":1}"\r\n"line\nbreak",2,ok\r\n');
});

test('Router yo\'li: rewrite query va oddiy URL', () => {
  assert.deepEqual(routePath({ url: '/api/index?path=export/telegram', query: { path: 'export/telegram' } }), ['export', 'telegram']);
  assert.deepEqual(routePath({ url: '/api/export/telegram' }), ['export', 'telegram']);
  const req = { url: '/api/cron?job=morning', query: { path: ['cron'] } };
  assert.deepEqual(routePath(req), ['cron']);
  assert.equal(req.query.job, 'morning');
});

test('Vaqt yordamchilari', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(today('Asia/Tashkent', new Date('2026-12-20T20:30:00Z')), '2026-12-21');
});
