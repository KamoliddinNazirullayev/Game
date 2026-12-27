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

test('Odatlar: jadval, bugungi holat va izchillik (streak/jazo yo\'q)', async () => {
  const { isoDow, weekStart, isScheduled, summarize, rate30 } = await import('../api/_lib/habits.js');
  assert.equal(isoDow('2026-12-21'), 1); // dushanba
  assert.equal(isoDow('2026-12-20'), 7); // yakshanba
  assert.equal(weekStart('2026-12-20'), '2026-12-14');
  const wd = { frequency_type: 'weekdays', weekdays: [1, 3, 5], started_on: '2026-11-01' };
  assert.equal(isScheduled(wd, '2026-12-21'), true);
  assert.equal(isScheduled(wd, '2026-12-22'), false);
  assert.equal(isScheduled({ ...wd, started_on: '2026-12-25' }, '2026-12-21'), false);

  const daily = { frequency_type: 'daily', started_on: '2026-12-11' };
  const logs = {};
  for (let i = 0; i < 10; i++) logs[addDays('2026-12-11', i)] = { status: i < 6 ? 'done' : i === 6 ? 'skipped' : null };
  for (const k of Object.keys(logs)) if (!logs[k].status) delete logs[k];
  // 11..20 dekabr: 6 bajarilgan, 1 o'tkazilgan, 20-dekabr (bugun) hali belgilanmagan -> 6/8
  assert.equal(rate30(daily, logs, '2026-12-20'), 6 / 8);
  const s = summarize(daily, logs, '2026-12-20');
  assert.equal(s.due_today, true);
  assert.equal(s.today_status, null);
  assert.equal(s.last_14.length, 14);
  assert.equal(s.last_14[13].day, '2026-12-20');
  assert.equal(summarize(daily, { ...logs, '2026-12-20': { status: 'done' } }, '2026-12-20').due_today, false);
  assert.equal(rate30({ ...daily, started_on: '2026-12-20' }, {}, '2026-12-20'), null, 'birinchi kun bugun bajarilmasa foiz yo\'q');

  const tpw = { frequency_type: 'times_per_week', times_per_week: 3, started_on: '2026-11-23' };
  const w = { '2026-12-15': { status: 'done' }, '2026-12-17': { status: 'done' }, '2026-12-19': { status: 'done' } };
  const sw = summarize(tpw, w, '2026-12-20');
  assert.deepEqual(sw.week, { done: 3, target: 3 });
  assert.equal(sw.due_today, false, 'haftalik maqsad bajarilgan');
  // To'liq haftalar: 23.11 (0), 30.11 (0), 7.12 (0); 14.12 hafta hali tugamagan
  assert.equal(rate30(tpw, w, '2026-12-20'), 0);
  assert.equal(rate30(tpw, w, '2026-12-21'), 1 / 4);
});

test('Odatlar: boshlanishdan oldingi loglar haftalik hisobni buzmaydi', async () => {
  const { summarize } = await import('../api/_lib/habits.js');
  const h = { frequency_type: 'daily', started_on: '2026-12-20' };
  const s = summarize(h, { '2026-12-18': { status: 'done' }, '2026-12-19': { status: 'done' } }, '2026-12-20');
  assert.deepEqual(s.week, { done: 0, target: 1 });
});

test('Maqsad sur\'ati: muddat va progress bo\'lmasa holat yo\'q', async () => {
  const { pace } = await import('../api/_lib/analytics.js');
  assert.deepEqual(pace({ progress: null, target_date: '2027-12-31' }, '2026-12-20'), { expected: null, pace: null });
  assert.deepEqual(pace({ progress: 0.5, target_date: null }, '2026-12-20'), { expected: null, pace: null });
  const g = { progress: 0.2, start_date: '2026-01-01', target_date: '2026-12-31' };
  assert.equal(pace(g, '2026-12-20').pace, 'behind');
  assert.equal(pace({ ...g, progress: 0.9 }, '2026-12-20').pace, 'on_track');
  assert.equal(pace({ ...g, progress: 0.9 }, '2027-01-05').pace, 'overdue');
  assert.equal(pace({ ...g, progress: 1 }, '2027-01-05').pace, 'done');
  assert.equal(pace({ progress: 0.1, created_at: new Date('2026-12-01T10:00:00Z'), target_date: '2027-12-01' }, '2026-12-20').pace, 'on_track');
});

test("tez yozish: teg, vaqt va kun ajratiladi", async () => {
  const { parseQuick } = await import('../src/quick.js');
  const spaces = [{ id: 1, key: 'synonym', name: 'Synonym Agency' }, { id: 3, key: 'daraja', name: 'Daraja Mock' }];
  const p = parseQuick('Sarvar akaga yozish #synonym 10 daq ertaga', spaces);
  assert.equal(p.title, 'Sarvar akaga yozish');
  assert.equal(p.space.id, 1);
  assert.equal(p.estimate_min, 10);
  assert.equal(p.when, 'tomorrow');
  const q = parseQuick('Banner yasash #Daraja 1,5 soat', spaces);
  assert.equal(q.space.id, 3);
  assert.equal(q.estimate_min, 90);
  assert.equal(parseQuick('Narx #yoq', spaces).title, 'Narx #yoq');
});
