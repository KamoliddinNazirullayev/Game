import { TEST_DB, fakeReq, fakeRes } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const skip = !TEST_DB && 'TEST_DATABASE_URL berilmagan';
const { query, closeDb } = await import('../api/_lib/db.js');
const { ensureSchema, MIGRATIONS } = await import('../api/_lib/migrations.js');
const { importLegacy, legacyStatus } = await import('../api/_routes/legacy.js');
const { signSession, SESSION_COOKIE } = await import('../api/_lib/auth.js');
const handler = (await import('../api/index.js')).default;

// Eski "Hayot o'yini" sxemasi (o'sha paytdagi db.js'dan)
const OLD_SCHEMA = [
  `CREATE TABLE habits (id SERIAL PRIMARY KEY, area TEXT NOT NULL, title TEXT NOT NULL, xp INT NOT NULL DEFAULT 10, active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
  `CREATE TABLE quests (id SERIAL PRIMARY KEY, area TEXT NOT NULL, title TEXT NOT NULL, xp INT NOT NULL, done_day DATE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
  `CREATE TABLE rewards (id SERIAL PRIMARY KEY, title TEXT NOT NULL, cost INT NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
  `CREATE TABLE logs (id SERIAL PRIMARY KEY, kind TEXT NOT NULL, ref_id INT, area TEXT, xp INT NOT NULL DEFAULT 0, coins INT NOT NULL DEFAULT 0, day DATE NOT NULL, note TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
  `CREATE TABLE checkins (day DATE PRIMARY KEY, mood INT, note TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
  `CREATE TABLE metrics (id SERIAL PRIMARY KEY, area TEXT NOT NULL, name TEXT NOT NULL, value NUMERIC NOT NULL, day DATE NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
];

const cookie = () => ({ cookie: `${SESSION_COOKIE}=${encodeURIComponent(signSession(Date.now() + 60000))}` });
async function call(path, opts) {
  const res = fakeRes();
  await handler(fakeReq(path, opts), res);
  return res;
}

test('DB', { skip }, async (t) => {
  await query('DROP SCHEMA IF EXISTS lifeos CASCADE');
  for (const tbl of ['habits', 'quests', 'rewards', 'logs', 'checkins', 'metrics']) await query(`DROP TABLE IF EXISTS public.${tbl} CASCADE`);

  await t.test('migratsiya: toza bazada va qayta ishga tushirilganda', async () => {
    await ensureSchema();
    const { MIGRATIONS: again } = await import('../api/_lib/migrations.js?again');
    // Takroriy qo'llash (boshqa server nusxasi kabi) xato bermasligi kerak
    const { transaction } = await import('../api/_lib/db.js');
    await transaction(again[0].statements.map((s) => [s]));
    const [{ n }] = await query('SELECT COUNT(*)::int AS n FROM lifeos.life_areas');
    assert.equal(n, 7);
    const versions = await query('SELECT version FROM lifeos.schema_migrations');
    assert.deepEqual(versions.map((r) => r.version), MIGRATIONS.map((m) => m.version));
    const [{ g }] = await query('SELECT COUNT(*)::int AS g FROM lifeos.goals');
    assert.equal(g, 0, 'tasdiqlanmagan maqsadlar yaratilmaydi');
  });

  await t.test('AdPulce va Master-Class arxivda keladi va qayta ochiladi', async () => {
    const h = cookie();
    const keys = async (query) => (await call('spaces', { headers: h, query })).body.spaces.map((s) => s.key);
    for (const key of ['adpulce', 'masterclass']) {
      assert.ok(!(await keys()).includes(key));
      assert.ok((await keys({ archived: '1' })).includes(key));
      assert.equal((await call(`spaces/${key}`, { method: 'PATCH', headers: h, body: { archived: false } })).statusCode, 200);
      assert.ok((await keys()).includes(key));
    }
  });

  await t.test('eski ma\'lumot yo\'q bo\'lsa', async () => {
    const s = await legacyStatus();
    assert.equal(s.available, false);
  });

  await t.test('eski ma\'lumotni ko\'chirish va takrorlamaslik', async () => {
    for (const s of OLD_SCHEMA) await query(s);
    await query(`INSERT INTO habits (area, title, xp, active) VALUES ('sport','Mashq',20,true), ('oqish','Kitob',10,false)`);
    await query(`INSERT INTO logs (kind, ref_id, area, xp, coins, day) VALUES ('habit',1,'sport',20,20,'2026-12-18'), ('habit',1,'sport',20,20,'2026-12-19'), ('habit',2,'oqish',10,10,'2026-12-19'), ('quest',1,'ish',50,50,'2026-12-19'), ('reward',1,NULL,0,-30,'2026-12-19')`);
    await query(`INSERT INTO quests (area, title, xp, done_day) VALUES ('ish','Mijozga taklif',50,'2026-12-19'), ('moliya','Budjet tuzish',25,NULL)`);
    await query(`INSERT INTO checkins (day, mood, note) VALUES ('2026-12-19', 4, 'Yaxshi kun')`);
    await query(`INSERT INTO metrics (area, name, value, day) VALUES ('sport','Vazn',70,'2026-12-01'), ('sport','Vazn',70.5,'2026-12-15'), ('moliya','Daromad',1000,'2026-12-01')`);

    const before = await legacyStatus();
    assert.deepEqual(before.counts, { habits: 2, habit_logs: 3, metric_values: 3, checkins: 1, quests: 2 });

    const after = await importLegacy();
    assert.ok(after.imported_at);
    const counts = async () => (await query(`SELECT
      (SELECT COUNT(*)::int FROM lifeos.habits) AS habits,
      (SELECT COUNT(*)::int FROM lifeos.habits WHERE archived_at IS NOT NULL) AS archived,
      (SELECT COUNT(*)::int FROM lifeos.habit_logs) AS logs,
      (SELECT COUNT(*)::int FROM lifeos.metrics) AS metrics,
      (SELECT COUNT(*)::int FROM lifeos.metric_values) AS vals,
      (SELECT COUNT(*)::int FROM lifeos.reviews) AS reviews,
      (SELECT COUNT(*)::int FROM lifeos.tasks WHERE status = 'done') AS done,
      (SELECT COUNT(*)::int FROM lifeos.tasks WHERE status = 'inbox') AS inbox`))[0];
    const first = await counts();
    assert.deepEqual(first, { habits: 2, archived: 1, logs: 3, metrics: 2, vals: 3, reviews: 1, done: 1, inbox: 1 });

    const [h] = await query(`SELECT a.key, h.started_on FROM lifeos.habits h JOIN lifeos.life_areas a ON a.id = h.area_id WHERE h.name = 'Mashq'`);
    assert.equal(h.started_on, '2026-12-18', 'eski odat birinchi logdan boshlanadi');
    assert.equal(h.key, 'health');
    const [m] = await query(`SELECT unit FROM lifeos.metrics WHERE name = 'Vazn'`);
    assert.equal(m.unit, null, "birlik taxmin qilinmaydi");
    const [r] = await query(`SELECT mood, answers, summary FROM lifeos.reviews`);
    assert.equal(r.mood, null);
    assert.equal(r.answers.legacy_mood_1_5, 4);
    assert.equal(r.summary, 'Yaxshi kun');
    const [v] = await query(`SELECT value, measured_on FROM lifeos.metric_values ORDER BY measured_on DESC, value DESC LIMIT 1`);
    assert.deepEqual(v, { value: 70.5, measured_on: '2026-12-15' });

    await importLegacy();
    assert.deepEqual(await counts(), first, 'qayta ko\'chirish takror yaratmaydi');
    const [{ n }] = await query('SELECT COUNT(*)::int AS n FROM public.habits');
    assert.equal(n, 2, 'eski jadval o\'zgarmaydi');
  });

  await t.test('API: kirishsiz 401, cookie bilan ishlaydi', async () => {
    assert.equal((await call('areas')).statusCode, 401);
    const s = await call('session');
    assert.equal(s.statusCode, 401);
    assert.equal(s.body.browserLogin, true);
    const res = await call('areas', { headers: cookie() });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.areas.length, 7);
    assert.equal(res.body.areas.find((a) => a.key === 'health').habits, 1);
    assert.equal(res.body.areas.find((a) => a.key === 'learning').habits, 0, 'arxivlangan odat sanalmaydi');
    assert.equal((await call('nimadir', { headers: cookie() })).statusCode, 404);
  });

  await t.test('API: login, noto\'g\'ri parol va cheklov', async () => {
    const bad = await call('session', { method: 'POST', body: { password: 'xato' } });
    assert.equal(bad.statusCode, 401);
    const ok = await call('session', { method: 'POST', body: { password: 'correct horse battery' } });
    assert.equal(ok.statusCode, 200);
    assert.match(ok.headers['set-cookie'], /lifeos_session=\d+\.[0-9a-f]+; Path=\/; HttpOnly; Secure; SameSite=Lax/);
    await query("INSERT INTO lifeos.login_attempts (ok) SELECT false FROM generate_series(1, 10)");
    const locked = await call('session', { method: 'POST', body: { password: 'correct horse battery' } });
    assert.equal(locked.statusCode, 429);
    await query('DELETE FROM lifeos.login_attempts');
  });

  await t.test('API: eksport JSON va CSV', async () => {
    const json = await call('export', { headers: cookie(), query: { format: 'json' } });
    assert.equal(json.statusCode, 200);
    const data = JSON.parse(json.body);
    assert.equal(data.tables.life_areas.length, 7);
    assert.equal(data.tables.habit_logs.length, 3);
    assert.ok(!('login_attempts' in data.tables));
    const csv = await call('export', { headers: cookie(), query: { format: 'csv', table: 'habits' } });
    assert.match(csv.body.split('\r\n')[0], /^\uFEFFid,area_id,name,/);
    const evil = await call('export', { headers: cookie(), query: { format: 'csv', table: 'login_attempts' } });
    assert.equal(evil.statusCode, 400);
  });

  await t.test('Metrikalar: yaratish, qiymat, bekor qilish, arxiv', async () => {
    const h = cookie();
    const { body: { area } } = await call('areas/finance', { headers: h });
    const noUnit = await call('metrics', { method: 'POST', headers: h, body: { area_id: area.id, name: 'Qarz' } });
    assert.equal(noUnit.statusCode, 400);
    const created = await call('metrics', { method: 'POST', headers: h, body: { area_id: area.id, name: 'Jami qarz', unit: 'UZS', value_type: 'money', direction: 'down', frequency: 'monthly' } });
    assert.equal(created.statusCode, 201);
    const id = created.body.metric.id;
    assert.equal(created.body.metric.target_value, null, 'maqsad avtomatik qo\'yilmaydi');
    const dup = await call('metrics', { method: 'POST', headers: h, body: { area_id: area.id, name: 'jami QARZ', unit: 'UZS' } });
    assert.equal(dup.statusCode, 409);

    await call(`metrics/${id}/values`, { method: 'POST', headers: h, body: { value: 5400000, measured_on: '2026-12-01' } });
    const second = await call(`metrics/${id}/values`, { method: 'POST', headers: h, body: { value: 5200000, measured_on: '2026-12-15', note: 'TBC to\'lovi' } });
    assert.equal(second.body.metric.current_value, 5200000);
    assert.equal(second.body.metric.previous_value, 5400000);
    assert.deepEqual(second.body.metric.recent, [5400000, 5200000]);
    const future = await call(`metrics/${id}/values`, { method: 'POST', headers: h, body: { value: 1, measured_on: '2099-01-01' } });
    assert.equal(future.statusCode, 400);
    const badDate = await call(`metrics/${id}/values`, { method: 'POST', headers: h, body: { value: 1, measured_on: '2026-02-30' } });
    assert.equal(badDate.statusCode, 400);

    const detail = await call(`metrics/${id}`, { headers: h });
    const latest = detail.body.values[0];
    assert.equal(latest.note, 'TBC to\'lovi');
    const voided = await call(`metrics/${id}/values/${latest.id}`, { method: 'DELETE', headers: h });
    assert.equal(voided.body.metric.current_value, 5400000, 'bekor qilingan qiymat joriy hisoblanmaydi');
    const after = await call(`metrics/${id}`, { headers: h });
    assert.equal(after.body.values.length, 2, 'tarix o\'chmaydi');
    assert.ok(after.body.values[0].voided_at);

    const patched = await call(`metrics/${id}`, { method: 'PATCH', headers: h, body: { target_value: 0 } });
    assert.equal(patched.body.metric.target_value, 0);

    const scale = await call('metrics', { method: 'POST', headers: h, body: { area_id: area.id, name: 'Moliyaviy qoniqish', unit: 'baho', value_type: 'scale' } });
    const over = await call(`metrics/${scale.body.metric.id}/values`, { method: 'POST', headers: h, body: { value: 11 } });
    assert.equal(over.statusCode, 400);
    const ok = await call(`metrics/${scale.body.metric.id}/values`, { method: 'POST', headers: h, body: { value: 3 } });
    assert.equal(ok.statusCode, 201);

    const areaDetail = await call('areas/finance', { headers: h });
    assert.deepEqual(areaDetail.body.metrics.map((m) => m.name).sort(), ['Daromad', 'Jami qarz', 'Moliyaviy qoniqish']);

    await call(`metrics/${id}`, { method: 'DELETE', headers: h });
    const list = await call('metrics', { headers: h });
    assert.ok(!list.body.metrics.some((m) => m.id === id), 'arxivlangan metrika ro\'yxatda yo\'q');
    const [{ n }] = await query('SELECT COUNT(*)::int AS n FROM lifeos.metric_values WHERE metric_id = $1', [id]);
    assert.equal(n, 2, 'arxivlanganda ham qiymatlar saqlanadi');
  });

  await t.test('Yo\'nalish qo\'shish va tahrirlash', async () => {
    const h = cookie();
    const created = await call('areas', { method: 'POST', headers: h, body: { name: 'Din' } });
    assert.equal(created.statusCode, 201);
    const key = created.body.area.key;
    const patched = await call(`areas/${key}`, { method: 'PATCH', headers: h, body: { description: 'Ruhiy rivojlanish' } });
    assert.equal(patched.body.area.description, 'Ruhiy rivojlanish');
    const all = await call('areas', { headers: h });
    assert.equal(all.body.areas.at(-1).name, 'Din');
    const p = await call('areas/personal', { method: 'PATCH', headers: h, body: { audited: true } });
    assert.equal(p.body.area.audited, true);
  });

  await t.test('Maqsadlar: takliflar, metrika progressi, ierarxiya, loyihalar', async () => {
    const h = cookie();
    const sugg = await call('goals/suggestions', { headers: h });
    assert.equal(sugg.body.suggestions.length, 12);
    assert.equal(sugg.body.suggestions.filter((s) => s.focus).length, 3, 'fokus takliflari');
    const [{ g0 }] = await query('SELECT COUNT(*)::int AS g0 FROM lifeos.goals');
    assert.equal(g0, 0, 'takliflar o\'zi maqsad yaratmaydi');

    const areasRes = await call('areas', { headers: h });
    const biz = areasRes.body.areas.find((a) => a.key === 'business');
    const fin = areasRes.body.areas.find((a) => a.key === 'finance');

    // Metrika: daromad 1000 -> 2000; maqsad 10000, boshlang'ich avtomatik 1000
    const m = await call('metrics', { method: 'POST', headers: h, body: { area_id: biz.id, name: 'Oylik sof daromad', unit: 'USD', value_type: 'money' } });
    const mid = m.body.metric.id;
    await call(`metrics/${mid}/values`, { method: 'POST', headers: h, body: { value: 1000, measured_on: '2026-12-01' } });
    const g = await call('goals', { method: 'POST', headers: h, body: { area_id: biz.id, title: 'Oylik sof daromad $10,000+', metric_id: mid, target_value: 10000, target_date: '2027-12-31', suggestion_key: 'income-10k' } });
    assert.equal(g.statusCode, 201);
    assert.equal(g.body.goal.baseline_value, 1000);
    assert.equal(g.body.goal.current_value, 1000);
    assert.equal(g.body.goal.progress, 0);
    assert.equal(g.body.goal.status, 'active');
    assert.ok(g.body.goal.confirmed_at);
    await call(`metrics/${mid}/values`, { method: 'POST', headers: h, body: { value: 2800, measured_on: '2026-12-10' } });
    const gid = g.body.goal.id;
    const detail = await call(`goals/${gid}`, { headers: h });
    assert.equal(detail.body.goal.current_value, 2800);
    assert.equal(detail.body.goal.progress, 0.2, '(2800-1000)/(10000-1000)');
    assert.equal(detail.body.goal.unit, 'USD');
    const after = await call('goals/suggestions', { headers: h });
    assert.ok(!after.body.suggestions.some((x) => x.key === 'income-10k'), 'tasdiqlangan taklif ro\'yxatdan chiqadi');

    // Qarzni kamaytirish: qo'lda qiymat, pasayuvchi maqsad
    const debt = await call('goals', { method: 'POST', headers: h, body: { area_id: fin.id, title: 'Qarzni yopish', target_value: 0, baseline_value: 5400000, current_value: 4050000, unit: 'UZS' } });
    assert.equal(debt.body.goal.progress, 0.25);
    const noNum = await call('goals', { method: 'POST', headers: h, body: { area_id: fin.id, title: 'Favqulodda zaxira' } });
    assert.equal(noNum.body.goal.progress, null, 'raqamsiz maqsadda progress taxmin qilinmaydi');

    // Ierarxiya: bitta daraja
    const child = await call('goals', { method: 'POST', headers: h, body: { area_id: biz.id, title: '15 ta faol mijoz', parent_id: gid, target_value: 15, current_value: 4, unit: 'mijoz' } });
    assert.equal(child.body.goal.parent_title, 'Oylik sof daromad $10,000+');
    const grand = await call('goals', { method: 'POST', headers: h, body: { area_id: biz.id, title: 'Nevara', parent_id: child.body.goal.id } });
    assert.equal(grand.statusCode, 400);
    const self = await call(`goals/${gid}`, { method: 'PATCH', headers: h, body: { parent_id: gid } });
    assert.equal(self.statusCode, 400);
    const badDates = await call('goals', { method: 'POST', headers: h, body: { area_id: biz.id, title: 'X', start_date: '2027-02-01', target_date: '2027-01-01' } });
    assert.equal(badDates.statusCode, 400);
    const blocked = await call(`goals/${gid}`, { method: 'DELETE', headers: h });
    assert.equal(blocked.statusCode, 409, 'bolasi bor maqsad arxivlanmaydi');

    // Holat: erishildi -> completed_at, qaytarilsa tozalanadi
    const ach = await call(`goals/${debt.body.goal.id}`, { method: 'PATCH', headers: h, body: { status: 'achieved' } });
    assert.ok(ach.body.goal.completed_at);
    const back = await call(`goals/${debt.body.goal.id}`, { method: 'PATCH', headers: h, body: { status: 'active' } });
    assert.equal(back.body.goal.completed_at, null);

    // Loyiha maqsad yo'nalishini oladi
    const p = await call('projects', { method: 'POST', headers: h, body: { title: 'Client Acquisition tizimi', goal_id: gid } });
    assert.equal(p.statusCode, 201);
    assert.equal(p.body.project.area_key, 'business');
    const noArea = await call('projects', { method: 'POST', headers: h, body: { title: 'Yo\'nalishsiz' } });
    assert.equal(noArea.statusCode, 400);
    const done = await call(`projects/${p.body.project.id}`, { method: 'PATCH', headers: h, body: { status: 'done' } });
    assert.ok(done.body.project.completed_at);
    const withProj = await call(`goals/${gid}`, { headers: h });
    assert.equal(withProj.body.projects.length, 1);
    assert.equal(withProj.body.children.length, 1);

    const dismissed = await call('goals/suggestions/financial-freedom', { method: 'POST', headers: h });
    assert.ok(!dismissed.body.suggestions.some((x) => x.key === 'financial-freedom'));
    const open = await call('goals?status=open', { headers: h });
    assert.equal(open.body.goals.length, 4);
    const area = await call('areas/business', { headers: h });
    assert.equal(area.body.goals.length, 2);
  });

  await t.test('Vazifalar: inbox, bugun, meros, qidiruv, holat', async () => {
    const h = cookie();
    const { today } = await import('../api/_lib/time.js');
    const { addDays } = await import('../api/_lib/time.js');
    const day = today('Asia/Tashkent');
    const inbox = await call('tasks', { method: 'POST', headers: h, body: { title: 'Daraja Mock GTM rejasi' } });
    assert.equal(inbox.statusCode, 201);
    assert.equal(inbox.body.task.status, 'inbox');
    const todayTask = await call('tasks', { method: 'POST', headers: h, body: { title: 'Mijozga taklif yuborish', due_date: day, priority: 1 } });
    assert.equal(todayTask.body.task.status, 'planned');
    const overdue = await call('tasks', { method: 'POST', headers: h, body: { title: 'Hisobot', due_date: addDays(day, -2) } });
    const later = await call('tasks', { method: 'POST', headers: h, body: { title: 'Jamoa uchrashuvi', due_date: addDays(day, 3) } });

    const [proj] = await query("SELECT id, area_id, goal_id FROM lifeos.projects WHERE title = 'Client Acquisition tizimi'");
    const inherited = await call('tasks', { method: 'POST', headers: h, body: { title: 'Lead manbalari ro\'yxati', project_id: proj.id } });
    assert.equal(inherited.body.task.area_id, proj.area_id, 'loyihadan yo\'nalish');
    assert.equal(inherited.body.task.goal_id, proj.goal_id, 'loyihadan maqsad');

    const v = async (view, extra = {}) => (await call('tasks', { headers: h, query: { view, ...extra } })).body.tasks.map((x) => x.title);
    assert.deepEqual((await v('inbox')).sort(), ["Daraja Mock GTM rejasi", "Lead manbalari ro'yxati", 'Budjet tuzish'].sort());
    assert.deepEqual(await v('today'), ['Mijozga taklif yuborish', 'Hisobot'], 'ustuvorlik bo\'yicha, muddati o\'tgani ham bugunda');
    assert.deepEqual(await v('upcoming'), ['Jamoa uchrashuvi']);
    assert.deepEqual(await v('open', { q: 'taklif' }), ['Mijozga taklif yuborish']);
    assert.deepEqual(await v('open', { goal_id: proj.goal_id }), ["Lead manbalari ro'yxati"]);

    const moved = await call(`tasks/${inbox.body.task.id}`, { method: 'PATCH', headers: h, body: { due_date: day } });
    assert.equal(moved.body.task.status, 'planned', 'inbox vazifaga muddat qo\'yilsa rejaga o\'tadi');
    const done = await call(`tasks/${overdue.body.task.id}`, { method: 'PATCH', headers: h, body: { status: 'done' } });
    assert.ok(done.body.task.completed_at);
    assert.ok((await v('done')).includes('Hisobot'));
    const reopened = await call(`tasks/${overdue.body.task.id}`, { method: 'PATCH', headers: h, body: { status: 'planned' } });
    assert.equal(reopened.body.task.completed_at, null);
    const bad = await call('tasks', { method: 'POST', headers: h, body: { title: '' } });
    assert.equal(bad.statusCode, 400);
    await call(`tasks/${later.body.task.id}`, { method: 'DELETE', headers: h });
    assert.deepEqual(await v('upcoming'), [], 'arxivlangan vazifa ko\'rinmaydi');
  });

  await t.test('Vaqt: taymer, qo\'lda yozuv, kunlik jami', async () => {
    const h = cookie();
    const [task] = await query("SELECT id FROM lifeos.tasks WHERE title = 'Mijozga taklif yuborish'");
    const [other] = await query("SELECT id FROM lifeos.tasks WHERE title = 'Daraja Mock GTM rejasi'");
    const start = await call('time/timer', { method: 'POST', headers: h, body: { task_id: task.id } });
    assert.equal(start.body.timer.task_id, task.id);
    const [st] = await query('SELECT status FROM lifeos.tasks WHERE id = $1', [task.id]);
    assert.equal(st.status, 'in_progress');
    // Taymer 25 daqiqa oldin boshlangandek
    await query(`UPDATE lifeos.settings SET value = jsonb_set(value, '{started_at}', to_jsonb((now() - interval '25 minutes')::text)) WHERE key = 'active_timer'`);
    const sw = await call('time/timer', { method: 'POST', headers: h, body: { task_id: other.id } });
    assert.equal(sw.body.stopped.minutes, 25, 'boshqa vazifaga o\'tganda oldingisi saqlanadi');
    const stop = await call('time/timer', { method: 'DELETE', headers: h });
    assert.equal(stop.body.entry, null, '1 daqiqadan kam yozilmaydi');
    assert.equal((await call('time/timer', { headers: h })).body.timer, null);

    // Unutilgan taymer 12 soat bilan cheklanadi
    await call('time/timer', { method: 'POST', headers: h, body: { task_id: task.id } });
    await query(`UPDATE lifeos.settings SET value = jsonb_set(value, '{started_at}', to_jsonb((now() - interval '20 hours')::text)) WHERE key = 'active_timer'`);
    const capped = await call('time/timer', { method: 'DELETE', headers: h });
    assert.equal(capped.body.entry.minutes, 720);
    assert.equal(capped.body.capped, true);

    const manual = await call('time', { method: 'POST', headers: h, body: { task_id: task.id, minutes: 40 } });
    assert.equal(manual.statusCode, 201);
    const future = await call('time', { method: 'POST', headers: h, body: { minutes: 10, day: '2099-01-01' } });
    assert.equal(future.statusCode, 400);
    const detail = await call(`tasks/${task.id}`, { headers: h });
    assert.equal(detail.body.task.spent_min, 25 + 40 + 720);
    const del = await call(`time/${capped.body.entry.id}`, { method: 'DELETE', headers: h });
    assert.equal(del.statusCode, 200);
    const day = await call('time', { headers: h });
    assert.equal(day.body.totals.total, 65);
  });

  await t.test('Odatlar: yaratish, belgilash, arxivlash', async () => {
    const h = cookie();
    const [area] = await query("SELECT id FROM lifeos.life_areas WHERE key = 'health'");
    const bad = await call('habits', { method: 'POST', headers: h, body: { name: 'Yugurish', area_id: area.id, frequency_type: 'weekdays', weekdays: [] } });
    assert.equal(bad.statusCode, 400);
    const r = await call('habits', { method: 'POST', headers: h, body: { name: 'Yugurish', area_id: area.id, frequency_type: 'weekdays', weekdays: [5, 1, 3, 3] } });
    assert.equal(r.statusCode, 201);
    const hb = r.body.habit;
    assert.deepEqual(hb.weekdays, [1, 3, 5]);
    assert.equal(hb.rate_30, null);
    const tpw = await call('habits', { method: 'POST', headers: h, body: { name: 'Kitob', area_id: area.id, frequency_type: 'times_per_week', times_per_week: 3, target_value: 20, unit: 'sahifa' } });
    assert.equal(tpw.body.habit.times_per_week, 3);
    assert.equal(tpw.body.habit.due_today, true);

    const logged = await call(`habits/${tpw.body.habit.id}/log`, { method: 'POST', headers: h, body: { value: 25 } });
    assert.equal(logged.body.habit.today_status, 'done');
    assert.equal(logged.body.habit.today_value, 25);
    assert.equal(logged.body.habit.week.done, 1);
    const skip = await call(`habits/${tpw.body.habit.id}/log`, { method: 'POST', headers: h, body: { status: 'skipped' } });
    assert.equal(skip.body.habit.today_status, 'skipped', 'qayta belgilash yangilaydi, ikkinchi yozuv qo\'shmaydi');
    const [{ n }] = await query('SELECT COUNT(*)::int AS n FROM lifeos.habit_logs WHERE habit_id = $1', [tpw.body.habit.id]);
    assert.equal(n, 1);
    const future = await call(`habits/${tpw.body.habit.id}/log`, { method: 'POST', headers: h, body: { day: '2099-01-01' } });
    assert.equal(future.statusCode, 400);
    const undo = await call(`habits/${tpw.body.habit.id}/log`, { method: 'DELETE', headers: h });
    assert.equal(undo.body.habit.today_status, null);

    const patched = await call(`habits/${hb.id}`, { method: 'PATCH', headers: h, body: { frequency_type: 'daily' } });
    assert.equal(patched.body.habit.weekdays, null);
    const list = await call(`habits?area_id=${area.id}`, { headers: h });
    assert.ok(list.body.habits.some((x) => x.name === 'Kitob'));
    await call(`habits/${hb.id}`, { method: 'DELETE', headers: h });
    const after = await call(`habits?area_id=${area.id}`, { headers: h });
    assert.ok(!after.body.habits.some((x) => x.id === hb.id), 'arxivlangan odat ro\'yxatda yo\'q');
    const [{ still }] = await query('SELECT COUNT(*)::int AS still FROM lifeos.habits WHERE id = $1', [hb.id]);
    assert.equal(still, 1, 'odat o\'chirilmaydi');
    const archived = await call('habits?archived=1', { headers: h });
    assert.ok(archived.body.habits.some((x) => x.id === hb.id));
  });

  await t.test('Kunlik reja: niyat, asosiy ishlar, sig\'im', async () => {
    const h = cookie();
    const { today: todayFn, addDays } = await import('../api/_lib/time.js');
    const day = todayFn('Asia/Tashkent');
    const mk = async (title, extra = {}) => (await call('tasks', { method: 'POST', headers: h, body: { title, ...extra } })).body.task;
    const a = await mk('Reja A', { estimate_min: 120 });
    const b = await mk('Reja B', { estimate_min: 200 });
    const c = await mk('Reja C', { estimate_min: 90, due_date: addDays(day, 5) });
    const d = await mk('Reja D');
    const e = await mk('Reja E', { due_date: addDays(day, -2) });

    const empty = await call('plan', { headers: h });
    assert.equal(empty.statusCode, 200);
    assert.equal(empty.body.plan, null);
    assert.ok(empty.body.candidates.some((t) => t.id === e.id), 'muddati o\'tgan vazifa taklif qilinadi');
    assert.ok(!empty.body.candidates.some((t) => t.id === a.id), 'inbox vazifa avtomatik taklif qilinmaydi');

    const put = await call('plan', { method: 'PUT', headers: h, body: { intention: 'Asosiy: savdo' } });
    assert.equal(put.body.plan.intention, 'Asosiy: savdo');
    assert.ok(put.body.plan.planned_at);

    for (const t of [a, b, c]) {
      const r = await call('plan/items', { method: 'POST', headers: h, body: { task_id: t.id, is_mit: true } });
      assert.equal(r.statusCode, 201);
    }
    const fourth = await call('plan/items', { method: 'POST', headers: h, body: { task_id: d.id, is_mit: true } });
    assert.equal(fourth.statusCode, 400, '3 tadan ortiq asosiy ish bo\'lmaydi');
    const added = await call('plan/items', { method: 'POST', headers: h, body: { task_id: d.id } });
    assert.equal(added.body.items.length, 4);
    assert.equal(added.body.items.filter((t) => t.is_mit).length, 3);

    const [moved] = await query('SELECT status, due_date FROM lifeos.tasks WHERE id = $1', [c.id]);
    assert.equal(moved.due_date, day, 'kelgusi vazifa rejaga olinsa bugunga o\'tadi');
    const [fromInbox] = await query('SELECT status FROM lifeos.tasks WHERE id = $1', [a.id]);
    assert.equal(fromInbox.status, 'planned');

    assert.equal(added.body.capacity.planned_min, 410);
    assert.equal(added.body.capacity.over, true, '410 > 240 daqiqa sig\'im');
    assert.equal(added.body.capacity.unestimated, 1);
    const cap = await call('settings', { method: 'PATCH', headers: h, body: { daily_capacity_min: 480, timezone: 'UTC' } });
    assert.equal(cap.body.settings.daily_capacity_min, 480);
    assert.equal(cap.body.settings.timezone, 'Asia/Tashkent', 'ruxsat etilmagan sozlama o\'zgarmaydi');
    assert.equal((await call('plan', { headers: h })).body.capacity.over, false);

    const unmit = await call(`plan/items/${b.id}`, { method: 'PATCH', headers: h, body: { is_mit: false } });
    assert.equal(unmit.body.items.filter((t) => t.is_mit).length, 2);
    const del = await call(`plan/items/${d.id}`, { method: 'DELETE', headers: h });
    assert.equal(del.body.items.length, 3);
    const [still] = await query('SELECT archived_at FROM lifeos.tasks WHERE id = $1', [d.id]);
    assert.equal(still.archived_at, null, 'rejadan olish vazifani o\'chirmaydi');

    const far = await call('plan', { headers: h, query: { day: addDays(day, 3) } });
    assert.equal(far.statusCode, 400);
    const tomorrow = await call('plan', { headers: h, query: { day: addDays(day, 1) } });
    assert.equal(tomorrow.statusCode, 200);
    await call('settings', { method: 'PATCH', headers: h, body: { daily_capacity_min: 240 } });
  });

  await t.test('Kechki review: natijalar, ko\'chirish, snapshot', async () => {
    const h = cookie();
    const { today: todayFn, addDays } = await import('../api/_lib/time.js');
    const day = todayFn('Asia/Tashkent');
    const plan = (await call('plan', { headers: h })).body;
    const [a, b, c] = plan.items;
    const g = await call('reviews/daily', { headers: h });
    assert.equal(g.statusCode, 200);
    assert.equal(g.body.review, null);
    assert.equal(g.body.questions[0].key, 'summary');
    assert.equal(g.body.stats.planned, 3);

    const bad = await call('reviews/daily', { method: 'PUT', headers: h, body: { energy: 11 } });
    assert.equal(bad.statusCode, 400);
    const future = await call('reviews/daily', { method: 'PUT', headers: h, body: { day: addDays(day, 1) } });
    assert.equal(future.statusCode, 400);

    const draft = await call('reviews/daily', { method: 'PUT', headers: h, body: {
      energy: 7, mood: 6, answers: { summary: 'Yaxshi kun', hack: 'x' },
      outcomes: [{ task_id: a.id, outcome: 'done' }, { task_id: b.id, outcome: 'moved', reason: 'Vaqt yetmadi' }, { task_id: c.id, outcome: 'not_done', reason: 'Kutilmagan uchrashuv' }],
    } });
    assert.equal(draft.statusCode, 200);
    assert.equal(draft.body.review.completed_at, null, 'qoralama yakunlanmaydi');
    assert.deepEqual(draft.body.review.answers, { summary: 'Yaxshi kun' }, 'shablonda yo\'q savol saqlanmaydi');
    const [ta] = await query('SELECT status FROM lifeos.tasks WHERE id = $1', [a.id]);
    assert.equal(ta.status, 'done');
    const [tb] = await query('SELECT due_date FROM lifeos.tasks WHERE id = $1', [b.id]);
    assert.equal(tb.due_date, addDays(day, 1), '"Ertaga" muddatni suradi');
    const outside = await call('reviews/daily', { method: 'PUT', headers: h, body: { outcomes: [{ task_id: 999999, outcome: 'done' }] } });
    assert.equal(outside.statusCode, 400);

    const done = await call('reviews/daily', { method: 'PUT', headers: h, body: { energy: 7, mood: 6, answers: { summary: 'Yaxshi kun' }, complete: true } });
    assert.ok(done.body.review.completed_at);
    assert.equal(done.body.review.snapshot.planned, 3);
    assert.equal(done.body.review.snapshot.done, 1);
    assert.equal(done.body.plan.status, 'reviewed');
    const list = await call('reviews?type=daily', { headers: h });
    assert.ok(list.body.reviews.some((r) => r.period_start === day && r.energy === 7));
  });

  await t.test('Haftalik review: statistika, e\'tiborsiz yo\'nalishlar, yakunlash', async () => {
    const h = cookie();
    const { today: todayFn, addDays } = await import('../api/_lib/time.js');
    const { weekStart } = await import('../api/_lib/habits.js');
    const day = todayFn('Asia/Tashkent');
    const start = weekStart(day);
    // Sana chegarasiga bog'liq bo'lmasin: shu hafta sog'liq odati bajarilgan
    const [hab] = await query("SELECT h.id FROM lifeos.habits h JOIN lifeos.life_areas a ON a.id = h.area_id WHERE a.key = 'health' AND h.archived_at IS NULL ORDER BY h.id LIMIT 1");
    assert.equal((await call(`habits/${hab.id}/log`, { method: 'POST', headers: h, body: {} })).statusCode, 200);
    const g = await call('reviews/weekly', { headers: h });
    assert.equal(g.statusCode, 200);
    assert.equal(g.body.week, start);
    assert.equal(g.body.stats.days.length, 7);
    assert.equal(g.body.questions.length, 3);
    const s = g.body.stats;
    assert.ok(s.totals.tasks_done >= 1);
    assert.ok(s.totals.daily_reviews >= 1);
    assert.equal(s.totals.avg_energy, 7);
    const health = s.areas.find((a) => a.key === 'health');
    assert.equal(health.neglected, false, 'odat/vaqt bor yo\'nalish e\'tiborsiz emas');
    const env = s.areas.find((a) => a.key === 'environment');
    assert.equal(env.neglected, true);
    assert.ok(s.neglected.includes(env.name));
    assert.ok(Array.isArray(s.goals));

    const byMid = await call('reviews/weekly', { headers: h, query: { week: addDays(start, 3) } });
    assert.equal(byMid.body.week, start, 'haftaning istalgan kuni dushanbaga keltiriladi');
    assert.equal((await call('reviews/weekly', { headers: h, query: { week: addDays(start, 7) } })).statusCode, 400);

    const draft = await call('reviews/weekly', { method: 'PUT', headers: h, body: { answers: { results: '2 ta mijoz', neglected: 'Moliya', extra: 'x' } } });
    assert.equal(draft.body.review.completed_at, null);
    assert.deepEqual(draft.body.review.answers, { results: '2 ta mijoz', neglected: 'Moliya' });
    const list = await call('reviews?type=weekly', { headers: h });
    assert.equal(list.body.reviews[0].summary, '2 ta mijoz');
  });

  await t.test('Analitika: haftalik trend, yo\'nalishlar, maqsadlar', async () => {
    const h = cookie();
    const r = await call('analytics', { headers: h });
    assert.equal(r.statusCode, 200);
    assert.equal(r.body.weeks.length, 8);
    const last = r.body.weeks.at(-1);
    assert.ok(last.tasks_done >= 1);
    assert.equal(last.focus_min, 65);
    assert.equal(last.avg_energy, 7);
    assert.ok(last.plan_rate > 0 && last.plan_rate <= 1);
    assert.equal(r.body.weeks[0].plan_rate, null, 'reja bo\'lmagan haftada foiz yo\'q');
    const health = r.body.areas.find((a) => a.key === 'health');
    assert.equal(typeof health.days_since, 'number');
    assert.equal(r.body.areas.find((a) => a.key === 'environment').last_activity, null);
    assert.ok(r.body.goals.every((g) => 'pace' in g));
    assert.ok(r.body.today_stats);
    assert.equal((await call('analytics', { headers: h, query: { weeks: 2 } })).statusCode, 400);
    assert.equal((await call('analytics', { headers: h, query: { weeks: 12 } })).body.weeks.length, 12);
  });

  await t.test('Cron: yoqilgan eslatmalar faktlarga asoslanadi va takrorlanmaydi', async () => {
    assert.equal((await call('cron', { query: { job: 'morning' } })).statusCode, 401);
    const auth = { authorization: 'Bearer cronsecret123' };
    const sent = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, opts) => { sent.push(JSON.parse(opts.body)); return { json: async () => ({ ok: true }) }; };
    try {
      // Bugungi reja tuzilgan, review yakunlangan: ikkala eslatma ham kerak emas
      assert.equal((await call('cron', { query: { job: 'morning' }, headers: auth })).body.skipped, 'already_done');
      assert.equal((await call('cron', { query: { job: 'evening' }, headers: auth })).body.skipped, 'already_done');
      assert.equal((await call('cron', { query: { job: 'toString' }, headers: auth })).statusCode, 400);
      await query("UPDATE lifeos.reviews SET completed_at = NULL WHERE type = 'daily'");
      const ev = await call('cron', { query: { job: 'evening' }, headers: auth });
      assert.equal(ev.body.sent, true);
      assert.match(sent[0].text, /reja 1\/3/);
      assert.match(sent[0].reply_markup.inline_keyboard[0][0].web_app.url, /#\/review\/daily$/);
      const wk = await call('cron', { query: { job: 'weekly' }, headers: auth });
      assert.equal(wk.body.sent, true);
      assert.match(sent[1].text, /e'tiborsiz: [^.]*Muhit/);
      await call('reviews/weekly', { method: 'PUT', headers: cookie(), body: { complete: true } });
      assert.equal((await call('cron', { query: { job: 'weekly' }, headers: auth })).body.skipped, 'already_done');

      const off = await call('settings', { method: 'PATCH', headers: cookie(), body: { reminders_enabled: false } });
      assert.equal(off.body.settings.reminders_enabled, false);
      assert.equal((await call('cron', { query: { job: 'evening' }, headers: auth })).body.skipped, 'reminders_disabled');
      assert.equal(sent.length, 2);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  await t.test('v2.0: maqsad darajalari, faol fokus va tekshiruv', async () => {
    const h = cookie();
    const [{ level }] = await query("SELECT level FROM lifeos.goals WHERE title = '15 ta faol mijoz'");
    assert.equal(level, 'milestone', 'ota-maqsadli maqsad bosqich hisoblanadi');
    const settings = (await call('settings', { headers: h })).body.settings;
    assert.equal(settings.daily_capacity_min, 240);
    assert.equal(settings.small_capacity_min, 120);

    const areasRes = await call('areas', { headers: h });
    const biz = areasRes.body.areas.find((a) => a.key === 'business');
    const raw = await call('goals', { method: 'POST', headers: h, body: { area_id: biz.id, title: 'Mijoz jalb qilish tizimi', suggestion_key: 'focus-acquisition' } });
    assert.equal(raw.body.goal.level, 'long_term');
    assert.equal(raw.body.goal.readiness.ready, false);
    assert.deepEqual(raw.body.goal.readiness.missing, ['measure', 'baseline', 'target', 'deadline', 'next_step']);
    assert.equal(raw.body.goal.progress, null, 'to\u2018liq bo\u2018lmagan maqsadda progress yo\u2018q');
    const gid = raw.body.goal.id;
    const notReady = await call(`goals/${gid}/focus`, { method: 'POST', headers: h });
    assert.equal(notReady.statusCode, 400);
    assert.deepEqual(notReady.body.missing, raw.body.goal.readiness.missing);

    const upd = await call(`goals/${gid}`, { method: 'PATCH', headers: h, body: { measure: 'Oyiga yangi mijozlar', baseline_value: 0, target_value: 3, unit: 'mijoz', review_date: '2027-03-31' } });
    assert.deepEqual(upd.body.goal.readiness.missing, ['next_step']);
    await call('tasks', { method: 'POST', headers: h, body: { title: '20 ta lead ro\u2018yxati', goal_id: gid } });
    const ok = await call(`goals/${gid}/focus`, { method: 'POST', headers: h });
    assert.equal(ok.statusCode, 200);
    assert.equal(ok.body.goal.is_focus, true);
    assert.equal(ok.body.goal.readiness.ready, true);

    // 3 tadan ortiq fokus yo'q
    const mk = async (title) => {
      const g = await call('goals', { method: 'POST', headers: h, body: { area_id: biz.id, title, measure: 'x', baseline_value: 0, target_value: 1, target_date: '2027-06-30' } });
      await call('tasks', { method: 'POST', headers: h, body: { title: `${title} qadam`, goal_id: g.body.goal.id } });
      return g.body.goal.id;
    };
    const a = await mk('Fokus A'), b = await mk('Fokus B'), c = await mk('Fokus C');
    assert.equal((await call(`goals/${a}/focus`, { method: 'POST', headers: h })).statusCode, 200);
    assert.equal((await call(`goals/${b}/focus`, { method: 'POST', headers: h })).statusCode, 200);
    assert.equal((await call(`goals/${c}/focus`, { method: 'POST', headers: h })).statusCode, 409);
    const focus = await call('goals?status=focus', { headers: h });
    assert.deepEqual(focus.body.goals.map((g) => g.title), ['Mijoz jalb qilish tizimi', 'Fokus A', 'Fokus B']);
    await call(`goals/${a}/focus`, { method: 'DELETE', headers: h });
    await call(`goals/${b}`, { method: 'PATCH', headers: h, body: { status: 'dropped' } });
    assert.equal((await call('goals?status=focus', { headers: h })).body.goals.length, 1, 'voz kechilgan maqsad fokusdan chiqadi');
    const sugg = await call('goals/suggestions', { headers: h });
    assert.ok(!sugg.body.suggestions.some((s) => s.key === 'focus-acquisition'));
    for (const id of [a, b, c]) await query('UPDATE lifeos.goals SET archived_at = now() WHERE id = $1', [id]);
    await query("UPDATE lifeos.tasks SET archived_at = now() WHERE title LIKE 'Fokus % qadam'");
  });

  await t.test('v2.0: audit raqamlari faqat tasdiqlansa metrikaga aylanadi', async () => {
    const h = cookie();
    const list = await call('metrics/suggestions', { headers: h });
    assert.equal(list.statusCode, 200);
    assert.ok(list.body.suggestions.some((s) => s.key === 'tbc-loan'));
    const before = (await call('metrics', { headers: h })).body.metrics.length;
    const future = await call('metrics/suggestions/tbc-loan', { method: 'POST', headers: h, body: { accept: true, value: 4800000, measured_on: '2099-01-01' } });
    assert.equal(future.statusCode, 400);
    const acc = await call('metrics/suggestions/tbc-loan', { method: 'POST', headers: h, body: { accept: true, value: 4800000 } });
    assert.equal(acc.body.metric.current_value, 4800000, 'foydalanuvchi tuzatgan qiymat');
    assert.equal(acc.body.metric.direction, 'down');
    const [v] = await query('SELECT source FROM lifeos.metric_values WHERE metric_id = $1', [acc.body.metric.id]);
    assert.equal(v.source, 'audit');
    assert.ok(!acc.body.suggestions.some((s) => s.key === 'tbc-loan'));
    const no = await call('metrics/suggestions/rent', { method: 'POST', headers: h, body: { accept: false } });
    assert.equal(no.body.metric, null);
    assert.ok(!no.body.suggestions.some((s) => s.key === 'rent'));
    assert.equal((await call('metrics', { headers: h })).body.metrics.length, before + 1);
    assert.equal((await call('metrics/suggestions/nope', { method: 'POST', headers: h, body: {} })).statusCode, 404);
  });

  await t.test('v2.0: loyiha natijasi, keyingi qadam va to\u2018xtab qolgan loyihalar', async () => {
    const h = cookie();
    const [goal] = await query("SELECT id FROM lifeos.goals WHERE title = 'Mijoz jalb qilish tizimi'");
    const p = await call('projects', { method: 'POST', headers: h, body: { title: 'Outbound tizimi', goal_id: goal.id, outcome: '50 ta prospektli baza va 1 ta yangi mijoz', priority: 1, review_date: '2027-01-15' } });
    assert.equal(p.statusCode, 201);
    const pr = p.body.project;
    assert.equal(pr.outcome, '50 ta prospektli baza va 1 ta yangi mijoz');
    assert.equal(pr.priority, 1);
    assert.equal(pr.review_date, '2027-01-15');
    assert.equal(pr.stalled, true, 'keyingi qadamsiz faol loyiha to\u2018xtab qolgan');
    assert.equal(pr.next_task_id, null);
    assert.ok((await call('projects?status=stalled', { headers: h })).body.projects.some((x) => x.id === pr.id));

    const low = await call('tasks', { method: 'POST', headers: h, body: { title: 'CRM ustunlarini tuzish', project_id: pr.id, priority: 3 } });
    assert.equal(low.body.task.kind, 'outcome');
    const high = await call('tasks', { method: 'POST', headers: h, body: { title: 'Segmentlar ro\u2018yxati', project_id: pr.id, priority: 1 } });
    let cur = (await call(`projects/${pr.id}`, { headers: h })).body.project;
    assert.equal(cur.stalled, false);
    assert.equal(cur.next_task_title, 'Segmentlar ro\u2018yxati');
    assert.equal(cur.open_tasks, 2);
    await call(`tasks/${low.body.task.id}`, { method: 'PATCH', headers: h, body: { status: 'in_progress' } });
    cur = (await call(`projects/${pr.id}`, { headers: h })).body.project;
    assert.equal(cur.next_task_title, 'CRM ustunlarini tuzish', 'boshlangan vazifa birinchi');
    await call(`tasks/${low.body.task.id}`, { method: 'PATCH', headers: h, body: { status: 'done' } });
    await call(`tasks/${high.body.task.id}`, { method: 'PATCH', headers: h, body: { status: 'done' } });
    assert.equal((await call(`projects/${pr.id}`, { headers: h })).body.project.stalled, true);
    const hold = await call(`projects/${pr.id}`, { method: 'PATCH', headers: h, body: { status: 'on_hold' } });
    assert.equal(hold.body.project.stalled, false, 'ataylab to\u2018xtatilgan loyiha ogohlantirilmaydi');

    const gd = await call(`goals/${goal.id}`, { headers: h });
    assert.ok(gd.body.projects.some((x) => x.id === pr.id && 'next_task_title' in x));

    const m = await call('tasks', { method: 'POST', headers: h, body: { title: 'Hisob-faktura yuborish', kind: 'maintenance' } });
    assert.equal(m.body.task.kind, 'maintenance');
    assert.equal((await call('tasks', { method: 'POST', headers: h, body: { title: 'X', kind: 'boshqa' } })).statusCode, 400);
    const k = await call(`tasks/${m.body.task.id}`, { method: 'PATCH', headers: h, body: { kind: 'outcome' } });
    assert.equal(k.body.task.kind, 'outcome');
    assert.equal((await call('projects', { method: 'POST', headers: h, body: { title: 'Y', goal_id: goal.id, priority: 7 } })).statusCode, 400);
  });

  await t.test('v2.0: kechikkan vazifa avtomatik ko\u2018chmaydi, ko\u2018chirishlar sanaladi', async () => {
    const h = cookie();
    const { today: todayFn, addDays } = await import('../api/_lib/time.js');
    const day = todayFn('Asia/Tashkent');
    const t1 = (await call('tasks', { method: 'POST', headers: h, body: { title: 'Taklifnoma yuborish', due_date: addDays(day, -3) } })).body.task;
    assert.equal(t1.postponed_count, 0);
    const over = await call('tasks', { headers: h, query: { view: 'overdue' } });
    assert.ok(over.body.tasks.some((x) => x.id === t1.id));
    const [{ due }] = await query('SELECT due_date AS due FROM lifeos.tasks WHERE id = $1', [t1.id]);
    assert.equal(due, addDays(day, -3), 'muddati o\u2018tgan vazifa o\u2018z-o\u2018zidan surilmaydi');

    // 1) boshqa kun, 2) inbox, 3) yana boshqa kun: har biri sanaladi
    let r = await call(`tasks/${t1.id}`, { method: 'PATCH', headers: h, body: { due_date: addDays(day, 1) } });
    assert.equal(r.body.task.postponed_count, 1);
    assert.ok(r.body.task.last_postponed_at);
    r = await call(`tasks/${t1.id}`, { method: 'PATCH', headers: h, body: { due_date: null, status: 'inbox' } });
    assert.equal(r.body.task.postponed_count, 2);
    r = await call(`tasks/${t1.id}`, { method: 'PATCH', headers: h, body: { due_date: day } });
    assert.equal(r.body.task.postponed_count, 2, 'inboxdan rejaga olish ko\u2018chirish emas');
    r = await call(`tasks/${t1.id}`, { method: 'PATCH', headers: h, body: { due_date: addDays(day, -1) } });
    assert.equal(r.body.task.postponed_count, 2, 'oldinga surish ko\u2018chirish emas');
    r = await call(`tasks/${t1.id}`, { method: 'PATCH', headers: h, body: { due_date: addDays(day, 2) } });
    assert.equal(r.body.task.postponed_count, 3);
    const att = await call('tasks', { headers: h, query: { view: 'attention' } });
    assert.deepEqual(att.body.tasks.map((x) => x.id), [t1.id]);

    // Bekor qilish ko'chirish emas va e'tibor ro'yxatidan chiqadi
    r = await call(`tasks/${t1.id}`, { method: 'PATCH', headers: h, body: { status: 'cancelled', due_date: null } });
    assert.equal(r.body.task.postponed_count, 3);
    assert.equal((await call('tasks', { headers: h, query: { view: 'attention' } })).body.tasks.length, 0);
  });

  await t.test('v2.0: Bugun — tavsiya qoidalari, sig\u2018im, holat va chalg\u2018ishlar', async () => {
    const h = cookie();
    const { today: todayFn, addDays } = await import('../api/_lib/time.js');
    const day = todayFn('Asia/Tashkent');
    // Toza holat: ochiq vazifalar yo'q, fokus yo'q, bugungi reja bo'sh
    await query("UPDATE lifeos.tasks SET status = 'cancelled' WHERE status IN ('inbox','planned','in_progress')");
    await query('UPDATE lifeos.goals SET is_focus = false, focus_order = NULL');
    await query('DELETE FROM lifeos.daily_plan_items WHERE day = $1', [day]);
    await query('DELETE FROM lifeos.daily_plans WHERE day = $1', [day]);
    await query('DELETE FROM lifeos.time_entries WHERE day = $1', [day]);
    const rec = async () => (await call('plan', { headers: h })).body.recommendation;

    let r = await rec();
    assert.equal(r.task, null, 'ma\u2018lumot yo\u2018q: tavsiya o\u2018ylab topilmaydi');
    assert.ok(r.missing.includes('Faol fokus maqsad tanlanmagan'));
    assert.equal((await call('plan', { headers: h })).body.status.key, 'not_planned');

    const areas = (await call('areas', { headers: h })).body.areas;
    const biz = areas.find((a) => a.key === 'business');
    const g = (await call('goals', { method: 'POST', headers: h, body: { area_id: biz.id, title: 'Fokus T', measure: 'x', baseline_value: 0, target_value: 1, target_date: '2027-06-30' } })).body.goal;
    const pr = (await call('projects', { method: 'POST', headers: h, body: { title: 'Loyiha T', goal_id: g.id } })).body.project;
    const step = (await call('tasks', { method: 'POST', headers: h, body: { title: 'Fokus qadami', project_id: pr.id } })).body.task;
    assert.equal((await call(`goals/${g.id}/focus`, { method: 'POST', headers: h })).statusCode, 200);
    r = await rec();
    assert.equal(r.rule, 'focus_project');
    assert.equal(r.task.id, step.id);
    assert.ok(r.reason);

    const due = (await call('tasks', { method: 'POST', headers: h, body: { title: 'Bugungi muddat', due_date: day, priority: 2 } })).body.task;
    assert.equal((await rec()).task.id, due.id);
    const over = (await call('tasks', { method: 'POST', headers: h, body: { title: 'Kechikkan muhim', due_date: addDays(day, -1), priority: 1 } })).body.task;
    assert.equal((await rec()).rule, 'overdue_high');
    assert.equal((await rec()).task.id, over.id);

    const maint = (await call('tasks', { method: 'POST', headers: h, body: { title: 'Hisob-kitob', kind: 'maintenance', estimate_min: 200 } })).body.task;
    const main = (await call('tasks', { method: 'POST', headers: h, body: { title: 'Taklif tayyorlash', estimate_min: 120 } })).body.task;
    await call('plan/items', { method: 'POST', headers: h, body: { task_id: maint.id, is_mit: true } });
    let plan = (await call('plan/items', { method: 'POST', headers: h, body: { task_id: main.id, is_mit: true } })).body;
    assert.equal(plan.recommendation.rule, 'mit');
    assert.equal(plan.recommendation.task.id, main.id, 'natija beradigan ish birinchi');
    assert.equal(plan.capacity.main_min, 320);
    assert.equal(plan.capacity.over_main, true, '320 > 240');
    assert.equal(plan.capacity.small_capacity_min, 120);
    const small = (await call('tasks', { method: 'POST', headers: h, body: { title: 'Kichik ish', estimate_min: 150 } })).body.task;
    plan = (await call('plan/items', { method: 'POST', headers: h, body: { task_id: small.id } })).body;
    assert.equal(plan.capacity.small_min, 150);
    assert.equal(plan.capacity.over_small, true);
    assert.equal(plan.items.find((x) => x.id === main.id).goal_is_focus, null);

    await call('plan', { method: 'PUT', headers: h, body: { intention: 'Taklif' } });
    assert.equal((await call('plan', { headers: h })).body.status.key, 'planned');
    await call(`tasks/${maint.id}`, { method: 'PATCH', headers: h, body: { status: 'in_progress' } });
    plan = (await call('plan', { headers: h })).body;
    assert.equal(plan.recommendation.rule, 'in_progress');
    assert.equal(plan.recommendation.task.id, maint.id);
    assert.equal(plan.status.key, 'in_progress');

    const int1 = await call('plan/interruptions', { method: 'POST', headers: h, body: { note: 'Telefon', minutes: 15 } });
    assert.equal(int1.statusCode, 201);
    assert.equal(int1.body.status.interruptions, 1);
    assert.equal(int1.body.interruptions[0].note, 'Telefon');
    const tomorrow = await call('plan/interruptions', { method: 'POST', headers: h, body: { day: addDays(day, 1) } });
    assert.equal(tomorrow.statusCode, 400);
    const del = await call(`plan/interruptions/${int1.body.interruptions[0].id}`, { method: 'DELETE', headers: h });
    assert.equal(del.body.interruptions.length, 0);
    assert.equal((await call('plan', { headers: h, query: { day: addDays(day, 1) } })).body.recommendation, null, 'ertangi reja uchun tavsiya yo\u2018q');
  });

  await t.test('v2.0: ertalabki reja, kechki 5 savol va Telegram jurnali', async () => {
    const h = cookie();
    const { today: todayFn } = await import('../api/_lib/time.js');
    const day = todayFn('Asia/Tashkent');
    const put = await call('plan', { method: 'PUT', headers: h, body: { intention: 'Taklif yuborish', mit_time: '09:30', obstacle: 'Telefon', minimum_result: '1 ta taklif' } });
    assert.equal(put.body.plan.mit_time, '09:30');
    assert.equal(put.body.plan.minimum_result, '1 ta taklif');
    assert.equal((await call('plan', { method: 'PUT', headers: h, body: { intention: 'X', mit_time: '25:00' } })).statusCode, 400);
    const keep = await call('plan', { method: 'PUT', headers: h, body: { intention: 'Taklif yuborish' } });
    assert.equal(keep.body.plan.obstacle, 'Telefon', 'yuborilmagan ixtiyoriy javob o\u2018chmaydi');

    const rv = await call('reviews/daily', { headers: h });
    assert.deepEqual(rv.body.questions.map((q) => q.key), ['summary', 'tomorrow']);
    assert.equal(typeof rv.body.stats.interruptions, 'number');
    const item = rv.body.items.find((x) => x.status !== 'done');
    const bad = await call('reviews/daily', { method: 'PUT', headers: h, body: { outcomes: [{ task_id: item.id, outcome: 'not_done', reason_code: 'lazy' }] } });
    assert.equal(bad.statusCode, 400);
    const ok = await call('reviews/daily', { method: 'PUT', headers: h, body: { answers: { tomorrow: 'Shartnoma' }, outcomes: [{ task_id: item.id, outcome: 'not_done', reason_code: 'distraction' }] } });
    assert.equal(ok.body.items.find((x) => x.id === item.id).reason_code, 'distraction');
    assert.equal(ok.body.review.answers.tomorrow, 'Shartnoma');

    // Telegram jurnali: cron va sinov xabari
    const auth = { authorization: 'Bearer cronsecret123' };
    const sent = [];
    const realFetch = globalThis.fetch;
    let reply = { ok: true, result: { message_id: 777 } };
    globalThis.fetch = async (url, opts) => { sent.push(JSON.parse(opts.body)); return { json: async () => reply }; };
    try {
      await call('settings', { method: 'PATCH', headers: h, body: { reminders_enabled: true } });
      await query('UPDATE lifeos.daily_plans SET planned_at = NULL WHERE day = $1', [day]);
      const dueT = await call('tasks', { method: 'POST', headers: h, body: { title: 'Mercury <hisobot>', due_date: day, priority: 1 } });
      const m = await call('cron', { query: { job: 'morning' }, headers: auth });
      assert.equal(m.body.sent, true);
      assert.match(sent.at(-1).text, /Bugun muddati: \d+ \(.*Mercury &lt;hisobot&gt;/);
      let log = (await call('settings/notifications', { headers: h })).body.log;
      assert.equal(log[0].job, 'morning');
      assert.equal(log[0].status, 'accepted');
      assert.equal(log[0].telegram_message_id, 777);

      const test = await call('settings/notifications/test', { method: 'POST', headers: h });
      assert.equal(test.body.result.ok, true);
      const conf = await call(`settings/notifications/${test.body.result.id}/confirm`, { method: 'POST', headers: h });
      assert.equal(conf.body.log[0].status, 'confirmed');

      reply = { ok: false, description: 'Forbidden: bot was blocked by the user' };
      const fail = await call('settings/notifications/test', { method: 'POST', headers: h });
      assert.equal(fail.body.result.ok, false);
      log = fail.body.log;
      assert.equal(log[0].status, 'failed');
      assert.match(log[0].error, /blocked/);
      assert.equal((await call(`settings/notifications/${log[0].id}/confirm`, { method: 'POST', headers: h })).statusCode, 400, 'xato xabar tasdiqlanmaydi');

      await call('plan', { method: 'PUT', headers: h, body: { intention: 'Taklif yuborish' } });
      await call('cron', { query: { job: 'morning' }, headers: auth });
      log = (await call('settings/notifications', { headers: h })).body.log;
      assert.equal(log[0].status, 'skipped');
      await call(`tasks/${dueT.body.task.id}`, { method: 'DELETE', headers: h });
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  await t.test("bo'limlar: o'tkazma foydaga kirmaydi, vazifa bo'limga tushadi", async () => {
    const h = cookie();
    const { spaces, totals } = (await call('spaces', { headers: h })).body;
    assert.equal(spaces.length, 11, "Oila olib tashlandi, Namoz qo'shildi");
    assert.ok(totals);
    const fin = spaces.find((s) => s.kind === 'finance');
    const prod = spaces.find((s) => s.key === 'daraja');
    assert.equal((await call('money/transfer', { method: 'POST', headers: h, body: { from_space_id: fin.id, to_space_id: prod.id, amount: 100 } })).statusCode, 201);
    await call('money', { method: 'POST', headers: h, body: { space_id: prod.id, kind: 'income', amount: 1440, qty: 12 } });
    await call('money', { method: 'POST', headers: h, body: { space_id: prod.id, kind: 'expense', amount: 600, category: 'Reklama' } });
    const m = (await call('money', { headers: h, query: { space_id: String(prod.id) } })).body;
    assert.equal(m.summary.profit, 840, 'transfer tushum emas');
    assert.equal(m.summary.sales, 12);
    assert.equal(m.balance, 940);
    const f = (await call('money', { headers: h, query: { space_id: String(fin.id) } })).body;
    assert.equal(f.balance, -100);
    // Bekor qilish o'tkazmaning ikkala tomonini olib tashlaydi
    const tr = f.entries.find((e) => e.kind === 'transfer_out');
    await call(`money/${tr.id}`, { method: 'DELETE', headers: h });
    assert.equal((await call('money', { headers: h, query: { space_id: String(fin.id) } })).body.balance, 0);
    assert.equal((await call('money', { headers: h, query: { space_id: String(prod.id) } })).body.balance, 840);

    const task = (await call('tasks', { method: 'POST', headers: h, body: { title: 'Custdev', space_id: prod.id } })).body.task;
    assert.equal(task.space_key, 'daraja');
    const list = (await call('tasks', { headers: h, query: { space_id: String(prod.id) } })).body.tasks;
    assert.ok(list.some((x) => x.id === task.id));
    const ov = (await call('overview', { headers: h })).body;
    assert.ok(ov.attention.some((a) => a.space === 'daraja'), 'reklama ulushi 40% dan oshdi');
    assert.equal(ov.runway, null, "oylik xarajat yo'q: prognoz yo'q");
    assert.ok(Array.isArray(ov.expected));
    // Maqsad va oylik xarajat Finance sozlamasida; qoldiq 0 bo'lsa pul tugagan deb ogohlantiradi
    await call(`spaces/${fin.id}`, { method: 'PATCH', headers: h, body: { settings: { profit_target: 5000, monthly_spend: 500 } } });
    const ov2 = (await call('overview', { headers: h })).body;
    assert.equal(ov2.target, 5000);
    assert.equal(ov2.spend, 500);
    assert.equal(ov2.runway, 0);
    assert.ok(ov2.attention.some((a) => a.text === 'Shaxsiy qoldiq tugagan'));
    assert.ok(ov2.projects.every((p) => typeof p.done_month === 'number' && typeof p.minutes_month === 'number'));
    const st = (await call('items', { headers: h, query: { space_id: String(spaces.find((s) => s.key === 'learning').id), kind: 'stage' } })).body.items;
    assert.equal(st.length, 6);
    // Tayyor bosqichlar yangi tartibda, har birida amaliy sinov
    assert.deepEqual(st.map((x) => x.title), ['Mijoz va offer', 'Voronka va unit-ekonomika', 'Meta Ads tuzilmasi', 'Kreativ strategiya va auksion', 'Analitika', 'Strategiya']);
    assert.ok(st.every((x) => x.body && x.body.length > 10));
    // Sinov topshirilganda isbot bilan yopiladi
    const closed = (await call(`items/${st[0].id}`, { method: 'PATCH', headers: h, body: { done: true, proof: '5 ta intervyu', url: 'https://example.com' } })).body.item;
    assert.ok(closed.done_at);
    assert.equal(closed.proof, '5 ta intervyu');
    // Kurs bosqichga biriktiriladi
    const course = (await call('items', { method: 'POST', headers: h, body: { space_id: st[0].space_id, kind: 'course', title: 'Kurs', parent_id: st[1].id } })).body.item;
    assert.equal(course.parent_id, st[1].id);
    await call(`items/${st[0].id}`, { method: 'PATCH', headers: h, body: { done: false } });
    await call(`items/${course.id}`, { method: 'DELETE', headers: h });
    // Xarita: har bosqichda 3 ta dars
    const ls = (await call('items', { headers: h, query: { space_id: String(st[0].space_id), kind: 'lesson' } })).body.items;
    assert.equal(ls.length, 18);
    assert.ok(st.every((x) => ls.filter((l) => l.parent_id === x.id).length === 3));
    await call(`tasks/${task.id}`, { method: 'DELETE', headers: h });
  });

  await t.test("agentlik: so'm va dollar, naqd va naqdsiz, oy uchun to'lov, loyiha vazifasi", async () => {
    const h = cookie();
    const spaces = (await call('spaces', { headers: h })).body.spaces;
    const syn = spaces.find((s) => s.key === 'synonym');
    const fin = spaces.find((s) => s.kind === 'finance');
    const c = (await call('clients', { method: 'POST', headers: h, body: { space_id: syn.id, name: 'Travels Park', monthly_fee: 6000000, currency: 'uzs', method: 'cash' } })).body.item;
    assert.equal(c.currency, 'uzs');
    // Kurs hech qayerdan olinmasa (manba yopiq, oldingi yozuv yo'q), taxminiy kurs bilan yozilmaydi
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => { throw new Error('tarmoq yopiq'); };
    try {
      assert.equal((await call('money', { method: 'POST', headers: h, body: { space_id: syn.id, kind: 'income', amount: 3000000, currency: 'uzs', client_id: c.id } })).statusCode, 503);
    } finally { globalThis.fetch = realFetch; }
    const ov0 = (await call('overview', { headers: h })).body;
    const month = ov0.month;
    const [y, m] = month.split('-').map(Number);
    const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
    await call('money', { method: 'POST', headers: h, body: { space_id: syn.id, kind: 'income', amount: 3000000, currency: 'uzs', method: 'cash', rate: 12500, client_id: c.id, period: month } });
    let cl = (await call(`clients/${c.id}`, { headers: h })).body.client;
    assert.equal(cl.paid_orig, 3000000);
    assert.equal(cl.left_orig, 3000000);
    assert.ok(['partial', 'late'].includes(cl.pay_status), cl.pay_status);
    await call('money', { method: 'POST', headers: h, body: { space_id: syn.id, kind: 'income', amount: 3000000, currency: 'uzs', method: 'cash', rate: 12500, client_id: c.id, period: month } });
    cl = (await call(`clients/${c.id}`, { headers: h })).body.client;
    assert.equal(cl.pay_status, 'paid');
    assert.equal(cl.fee_usd, 480);
    // Keyingi oy uchun oldindan to'lov
    await call('money', { method: 'POST', headers: h, body: { space_id: syn.id, kind: 'income', amount: 500, currency: 'usd', method: 'bank', client_id: c.id, period: next } });
    cl = (await call(`clients/${c.id}`, { headers: h })).body.client;
    assert.equal(cl.pay_status, 'paid_ahead');

    const mon = (await call('money', { headers: h, query: { space_id: String(syn.id) } })).body;
    const cash = Object.fromEntries(mon.cash.map((x) => [`${x.currency}-${x.method}`, x.balance]));
    assert.equal(cash['uzs-cash'], 6000000);
    assert.equal(cash['usd-bank'] >= 500, true);
    assert.equal(mon.rate, 12500);
    assert.ok(mon.by_client.some((x) => x.client_id === c.id && x.amount === 480), 'keyingi oy uchun to\'lov bu oy tushumiga kirmaydi');

    // So'mdagi o'tkazma: ikkala tomonda ham asl summa
    await call('money/transfer', { method: 'POST', headers: h, body: { from_space_id: fin.id, to_space_id: syn.id, amount: 1250000, currency: 'uzs', method: 'cash', rate: 12500 } });
    const fm = (await call('money', { headers: h, query: { space_id: String(fin.id) } })).body;
    assert.ok(fm.entries.some((e) => e.kind === 'transfer_out' && e.amount === 100 && e.amount_orig === 1250000 && e.currency === 'uzs'));

    const task = (await call('tasks', { method: 'POST', headers: h, body: { title: 'Kreativlar', client_id: c.id } })).body.task;
    assert.equal(task.space_id, syn.id);
    assert.equal(task.client_name, 'Travels Park');
    const list = (await call('tasks', { headers: h, query: { client_id: String(c.id) } })).body.tasks;
    assert.deepEqual(list.map((x) => x.id), [task.id]);
    const cl2 = (await call(`clients/${c.id}`, { headers: h })).body.client;
    assert.equal(cl2.open_tasks, 1);
    const ov = (await call('overview', { headers: h })).body;
    assert.ok(ov.projects.find((p) => p.key === 'synonym').kpi.includes('loyiha'));

    // Oldindan to'lov o'sha oy tushumiga kiradi (bu oy foydasi oshmaydi), kassaga esa darhol
    const synNow = (await call('money', { headers: h, query: { space_id: String(syn.id) } })).body;
    const synNext = (await call('money', { headers: h, query: { space_id: String(syn.id), month: next } })).body;
    assert.equal(synNow.by_client.find((x) => x.client_id === c.id).amount, 480);
    assert.equal(synNext.by_client.find((x) => x.client_id === c.id).amount, 500);
    // Loyihaga bog'langan xarajat: loyiha foydasi
    await call('money', { method: 'POST', headers: h, body: { space_id: syn.id, kind: 'expense', amount: 80, category: 'Reklama', client_id: c.id } });
    const after = (await call('money', { headers: h, query: { space_id: String(syn.id) } })).body;
    const row = after.by_client.find((x) => x.client_id === c.id);
    assert.equal(row.expense, 80);
    assert.equal(row.profit, 400);
    assert.equal((await call(`clients/${c.id}`, { headers: h })).body.client.pay_status, 'paid_ahead');
  });

  await t.test('master-class: epizod, roadmap va savollar epizodga bog\'langan', async () => {
    const h = cookie();
    const mc = (await call('spaces', { headers: h })).body.spaces.find((s) => s.key === 'masterclass');
    const ep = (await call('items', { method: 'POST', headers: h, body: { space_id: mc.id, kind: 'episode', title: 'Mehmon' } })).body.item;
    assert.equal(ep.stage, 'candidate');
    assert.equal((await call(`items/${ep.id}`, { method: 'PATCH', headers: h, body: { stage: 'nimadir' } })).statusCode, 400);
    assert.equal((await call(`items/${ep.id}`, { method: 'PATCH', headers: h, body: { stage: 'shot' } })).body.item.stage, 'shot');
    await call('items', { method: 'POST', headers: h, body: { space_id: mc.id, kind: 'roadmap', title: '1-qadam', parent_id: ep.id } });
    await call('items', { method: 'POST', headers: h, body: { space_id: mc.id, kind: 'question', title: 'Savol', parent_id: ep.id } });
    const r = (await call('items', { headers: h, query: { space_id: String(mc.id), kind: 'roadmap', parent_id: String(ep.id) } })).body.items;
    assert.deepEqual(r.map((x) => x.title), ['1-qadam']);
    const steps = (await call('items', { headers: h, query: { space_id: String(mc.id), kind: 'step' } })).body.items;
    assert.equal(steps.length, 5, "eski bosqichlar saqlanadi");
    const ov = (await call('overview', { headers: h })).body;
    assert.equal(ov.projects.find((p) => p.key === 'masterclass').kpi, '1 epizod · 0 chiqdi');
  });

  await t.test("so'm yozuvida kurs yuborilmasa: o'sha kundagi rasmiy kurs, manba ishlamasa oxirgi kurs", async () => {
    const h = cookie();
    const fin = (await call('spaces', { headers: h })).body.spaces.find((s) => s.kind === 'finance');
    const realFetch = globalThis.fetch;
    const urls = [];
    const add = async (day) => {
      const r = await call('money', { method: 'POST', headers: h, body: { space_id: fin.id, kind: 'income', amount: 2400000, currency: 'uzs', method: 'bank', category: 'Maosh', day } });
      assert.equal(r.statusCode, 201);
      const e = (await call('money', { headers: h, query: { space_id: String(fin.id), month: day.slice(0, 7) } })).body.entries.find((x) => x.id === r.body.id);
      await call(`money/${e.id}`, { method: 'DELETE', headers: h });
      return e;
    };
    try {
      globalThis.fetch = async (url) => { urls.push(String(url)); return { ok: true, json: async () => [{ Ccy: 'USD', Nominal: '1', Rate: '12000.00' }] }; };
      const a = await add('2020-01-15');
      assert.ok(urls[0].endsWith('/json/USD/2020-01-15/'));
      assert.deepEqual([a.rate, a.amount, a.amount_orig], [12000, 200, 2400000]);
      const last = (await call('spaces', { headers: h })).body.rate;
      globalThis.fetch = async () => { throw new Error('tarmoq yopiq'); };
      assert.equal((await add('2020-01-16')).rate, last);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  await t.test("finance: so'mda ko'rinish, qarz kirim/xarajatga kirmaydi, rejali to'lov, dividend foydadan tashqari", async () => {
    const h = cookie();
    const spaces = (await call('spaces', { headers: h })).body.spaces;
    const fin = spaces.find((s) => s.kind === 'finance');
    const syn = spaces.find((s) => s.key === 'synonym');
    const q = { space_id: String(fin.id) };
    const before = (await call('money', { headers: h, query: q })).body;
    await call('money', { method: 'POST', headers: h, body: { space_id: fin.id, kind: 'expense', amount: 50000, currency: 'uzs', method: 'cash', rate: 12500, category: 'Ovqat' } });
    // Qarz: 1 000 000 olindi (kassaga kirdi), 400 000 qaytarildi
    const debt = (await call('debts', { method: 'POST', headers: h, body: { space_id: fin.id, person: 'Bank', direction: 'owe', currency: 'uzs' } })).body.item;
    assert.equal((await call('money', { method: 'POST', headers: h, body: { space_id: fin.id, kind: 'debt_in', debt_id: debt.id, amount: 1000000, method: 'bank', rate: 12500 } })).statusCode, 201);
    await call('money', { method: 'POST', headers: h, body: { space_id: fin.id, kind: 'debt_out', debt_id: debt.id, amount: 400000, method: 'bank', rate: 12500 } });
    const ds = (await call('debts', { headers: h, query: q })).body.debts;
    const dd = ds.find((x) => x.id === debt.id);
    assert.equal(Number(dd.start_orig) + dd.moved, 600000);
    // Eski qarz: kassaga tegmaydi
    const old = (await call('debts', { method: 'POST', headers: h, body: { space_id: fin.id, person: 'Do\u2018st', direction: 'lent', currency: 'uzs', start_orig: 200000 } })).body.item;
    assert.equal(Number(old.start_orig), 200000);
    const after = (await call('money', { headers: h, query: q })).body;
    assert.equal(after.summary.income, before.summary.income, 'qarz kirim emas');
    assert.equal(Math.round(after.summary.expense - before.summary.expense), 4, 'faqat ovqat xarajati');
    assert.ok(after.uzs, "so'm ko'rinishi bor");
    assert.equal(Math.round(after.uzs.balance - before.uzs.balance), 1000000 - 400000 - 50000);
    assert.ok(after.uzs.by_category.find((c) => c.category === 'Ovqat').amount >= 50000);
    // Rejali to'lov: ro'yxatda, to'langach yo'qoladi
    const pl = (await call('planned', { method: 'POST', headers: h, body: { space_id: fin.id, title: "To'lov", amount_orig: 300000 } })).body.item;
    assert.equal((await call('planned', { headers: h, query: q })).body.planned.length, 1);
    await call(`planned/${pl.id}`, { method: 'PATCH', headers: h, body: { done: true } });
    assert.equal((await call('planned', { headers: h, query: q })).body.planned.length, 0);
    // Agentlik: dividend xarajat emas, foydani kamaytirmaydi
    const sq = { space_id: String(syn.id) };
    const a0 = (await call('money', { headers: h, query: sq })).body.summary;
    await call('money', { method: 'POST', headers: h, body: { space_id: syn.id, kind: 'expense', amount: 100, category: 'Dividend' } });
    await call('money', { method: 'POST', headers: h, body: { space_id: syn.id, kind: 'expense', amount: 30 } });
    const a1 = (await call('money', { headers: h, query: sq })).body.summary;
    assert.equal(a1.dividend - a0.dividend, 100);
    assert.equal(a1.expense - a0.expense, 30, 'turi yo\u2018q xarajat ham hisobga kiradi');
    assert.equal(a0.profit - a1.profit, 30);
    // Limitlar va turlar sozlamada saqlanadi; ro'yxat kursni ham qaytaradi
    const longTypes = Array.from({ length: 40 }, (_, i) => `Tur ${i}`).join(';');
    const sp = (await call(`spaces/${fin.id}`, { method: 'PATCH', headers: h, body: { settings: { exp_types: longTypes, limits: 'Tur 1:300000' } } })).body.space;
    assert.equal(sp.settings.exp_types, longTypes);
    assert.equal(sp.settings.limits, 'Tur 1:300000');
    assert.ok((await call('spaces', { headers: h })).body.rate > 0);
  });

  await t.test("finance: loyihalar puli bir joyda, o'tkazma va dividend foydaga kirmaydi, kutilayotgan to'lov valyutasi bilan", async () => {
    const h = cookie();
    const get = async () => (await call('money/projects', { headers: h })).body;
    const spaces = (await call('spaces', { headers: h })).body.spaces;
    const fin = spaces.find((s) => s.kind === 'finance');
    const ad = spaces.find((s) => s.key === 'adpulce');
    const before = await get();
    assert.ok(before.projects.length >= 4);
    assert.ok(before.projects.every((p) => ['agency', 'product', 'launch'].includes(p.kind)));
    const one = (r) => r.projects.find((p) => p.id === ad.id);
    const post = async (path, body) => { const r = await call(path, { method: 'POST', headers: h, body }); assert.equal(r.statusCode, 201); return r.body; };
    await post('money', { space_id: ad.id, kind: 'income', amount: 5000000, currency: 'uzs', rate: 12500 });
    await post('money', { space_id: ad.id, kind: 'expense', amount: 1000000, currency: 'uzs', rate: 12500, category: 'Reklama' });
    await post('money', { space_id: ad.id, kind: 'expense', amount: 500000, currency: 'uzs', rate: 12500, category: 'Dividend' });
    await post('money/transfer', { from_space_id: ad.id, to_space_id: fin.id, amount: 2000000, currency: 'uzs', rate: 12500 });
    await post('clients', { space_id: ad.id, name: 'Kutilgan', monthly_fee: 3000000, currency: 'uzs' });
    const a = one(before), b = one(await get());
    assert.equal(Math.round(b.uzs.profit - a.uzs.profit), 4000000);
    assert.equal(Math.round(b.uzs.balance - a.uzs.balance), 1500000);
    const wait = (p) => p.uzs.late.amount + p.uzs.due.amount;
    assert.equal(Math.round(wait(b) - wait(a)), 3000000);
    assert.equal(b.uzs.late.n + b.uzs.due.n - a.uzs.late.n - a.uzs.due.n, 1);
    // Agentlik sahifasidagi foyda bilan bir xil
    const page = (await call('money', { headers: h, query: { space_id: String(ad.id) } })).body;
    assert.ok(Math.abs(page.summary.profit - b.usd.profit) < 0.01);
    assert.ok(Math.abs(page.balance - b.usd.balance) < 0.01);
  });

  await t.test("yopilgan loyiha: kundalik ro'yxatlardan ketadi, tarixi va oy foydasi qoladi, qayta ochilsa qaytadi", async () => {
    const h = cookie();
    const get = async (path, query) => (await call(path, { headers: h, query })).body;
    const post = async (path, body) => { const r = await call(path, { method: 'POST', headers: h, body }); assert.equal(r.statusCode, 201); return r.body; };
    const ad = (await get('spaces')).spaces.find((s) => s.key === 'adpulce');
    const day = (await get('spaces')).today;
    const { task } = await post('tasks', { title: 'Yopiladigan ish', due_date: day, space_id: ad.id });
    const { goal } = await post('goals', { title: 'Yopiladigan maqsad', status: 'active', space_id: ad.id });
    await post('plan/items', { task_id: task.id });
    const snap = async () => {
      const [o, sp, tasks, today, plan, goals, money] = [await get('overview'), await get('spaces'), await get('tasks'), await get('tasks', { view: 'today' }), await get('plan'), await get('goals', { status: 'open' }), await get('money/projects')];
      const has = (l) => l.some((x) => x.id === task.id);
      return {
        profit: o.profit, total: sp.totals.open,
        seen: [has(tasks.tasks), has(today.tasks), has(plan.items), goals.goals.some((g) => g.id === goal.id), o.goals.some((g) => g.id === goal.id),
          o.expected.some((e) => e.space_key === 'adpulce'), money.projects.some((p) => p.id === ad.id)],
      };
    };
    const before = await snap();
    assert.deepEqual(before.seen, Array(7).fill(true));
    await call(`spaces/${ad.id}`, { method: 'PATCH', headers: h, body: { archived: true } });
    const after = await snap();
    assert.deepEqual(after.seen, Array(7).fill(false));
    assert.ok(after.total < before.total);
    assert.equal(after.profit, before.profit, 'oy foydasi tarixi o\'zgarmaydi');
    const own = { space_id: String(ad.id) };
    assert.ok((await get('tasks', own)).tasks.some((x) => x.id === task.id), 'o\'z sahifasida ko\'rinadi');
    assert.ok((await get('clients', own)).clients.length > 0);
    assert.ok((await get('money', own)).entries.length > 0);
    await call(`spaces/${ad.id}`, { method: 'PATCH', headers: h, body: { archived: false } });
    assert.deepEqual((await snap()).seen, before.seen);
  });

  await t.test("pul yozuvini tahrirlash: oddiy yozuv, o'tkazmaning ikkala tomoni, qarz qoldig'i", async () => {
    const h = cookie();
    const spaces = (await call('spaces', { headers: h })).body.spaces;
    const fin = spaces.find((s) => s.kind === 'finance');
    const ad = spaces.find((s) => s.key === 'adpulce');
    const post = async (path, body) => { const r = await call(path, { method: 'POST', headers: h, body }); assert.equal(r.statusCode, 201); return r.body; };
    const patch = (id, body) => call(`money/${id}`, { method: 'PATCH', headers: h, body });
    const row = async (id) => (await query('SELECT *, day::text AS day, amount::float AS usd, amount_orig::float AS orig, rate::float AS r FROM lifeos.money_entries WHERE id = $1', [id]))[0];

    const { id } = await post('money', { space_id: fin.id, kind: 'expense', amount: 125000, currency: 'uzs', rate: 12500, category: 'Ovqat', note: 'Tushlik' });
    assert.equal((await patch(id, { amount: 250000, category: 'Oila' })).statusCode, 200);
    let e = await row(id);
    assert.deepEqual([e.orig, e.usd, e.r, e.category, e.note, e.kind], [250000, 20, 12500, 'Oila', 'Tushlik', 'expense'], "yuborilmagan maydon va kurs o'zgarmaydi");
    await patch(id, { kind: 'income', category: 'Boshqa', currency: 'usd', amount: 10, method: 'cash', day: '2026-01-05', note: '' });
    e = await row(id);
    assert.deepEqual([e.kind, e.currency, e.usd, e.r, e.method, e.day, e.note], ['income', 'usd', 10, null, 'cash', '2026-01-05', null]);
    assert.equal((await patch(id, { amount: 0 })).statusCode, 400);
    assert.equal((await patch(id, { kind: 'transfer_in' })).statusCode, 400);

    await post('money/transfer', { from_space_id: ad.id, to_space_id: fin.id, amount: 1000000, currency: 'uzs', rate: 12500, note: 'ulush' });
    const [tin] = await query("SELECT id, peer_id FROM lifeos.money_entries WHERE kind = 'transfer_in' AND space_id = $1 ORDER BY id DESC LIMIT 1", [fin.id]);
    await patch(tin.id, { amount: 1500000, kind: 'expense', category: 'Ovqat', note: 'yanvar' });
    const [x, y] = [await row(tin.id), await row(tin.peer_id)];
    assert.deepEqual([x.kind, y.kind], ['transfer_in', 'transfer_out'], "o'tkazma turi o'zgarmaydi");
    for (const k of ['orig', 'usd', 'day', 'note', 'method', 'category']) assert.equal(x[k], y[k], k);
    assert.deepEqual([x.orig, x.note, x.category], [1500000, 'yanvar', "O'tkazma"]);

    const debt = (await post('debts', { space_id: fin.id, person: 'Tahrir', direction: 'owe', currency: 'uzs' })).item;
    const mv = await post('money', { space_id: fin.id, kind: 'debt_in', debt_id: debt.id, amount: 500000, rate: 12500 });
    await patch(mv.id, { amount: 700000, currency: 'usd' });
    assert.equal((await row(mv.id)).currency, 'uzs', 'qarz valyutasi saqlanadi');
    const d = (await call('debts', { headers: h, query: { space_id: String(fin.id) } })).body.debts.find((q) => q.id === debt.id);
    assert.equal(d.moved, 700000);

    await call(`money/${id}`, { method: 'DELETE', headers: h });
    assert.equal((await patch(id, { amount: 5 })).statusCode, 404, "o'chirilgan yozuv tahrirlanmaydi");
  });

  await t.test("ayirboshlash va timeline: hisoblar o'zgaradi, kirim/xarajat o'zgarmaydi, oy va hafta kesimi", async () => {
    const h = cookie();
    const fin = (await call('spaces', { headers: h })).body.spaces.find((s) => s.kind === 'finance');
    const q = { space_id: String(fin.id) };
    const get = async (query) => (await call('money', { headers: h, query: { ...q, ...query } })).body;
    const cash = (b, currency, method) => b.cash.find((c) => c.currency === currency && c.method === method)?.balance || 0;
    const post = (path, body) => call(path, { method: 'POST', headers: h, body: { space_id: fin.id, ...body } });
    const line = async (by) => (await call('money/timeline', { headers: h, query: { ...q, by } })).body.buckets;
    const card = { currency: 'uzs', method: 'bank' }, usdCash = { currency: 'usd', method: 'cash' };
    const day = '2025-03-31'; // dushanba: hafta 31-martdan 6-aprelgacha
    await post('money', { kind: 'income', amount: 20000000, ...card, rate: 12500, day });
    await post('money', { kind: 'expense', amount: 500000, ...card, rate: 12500, day: '2025-04-02', category: 'Ovqat' });
    const before = await get({ month: '2025-03' });
    const lineBefore = await line('month');

    const made = await post('money/exchange', { from: { ...card, amount: 12700000 }, to: { ...usdCash, amount: 1000 }, rate: 12500, day });
    assert.equal(made.statusCode, 201);
    let now = await get({ month: '2025-03' });
    assert.deepEqual(now.summary, before.summary, "kirim va xarajat o'zgarmaydi");
    assert.equal(cash(now, 'uzs', 'bank') - cash(before, 'uzs', 'bank'), -12700000);
    assert.equal(cash(now, 'usd', 'cash') - cash(before, 'usd', 'cash'), 1000);
    assert.ok(Math.abs(now.balance - before.balance - (1000 - 1016)) < 0.01, 'qoldiq faqat kurs farqiga kamayadi');
    assert.ok(Math.abs(now.uzs.balance - before.uzs.balance - (1000 * now.uzs.rate - 12700000)) < 1);
    assert.deepEqual(await line('month'), lineBefore);
    const e = now.entries.find((x) => x.id === made.body.id);
    assert.deepEqual([e.kind, e.peer_amount, e.peer_currency, e.peer_method], ['exchange_out', 1000, 'usd', 'cash']);

    // Ikkinchi tomondan tahrirlansa ham yo'nalish saqlanadi; bir xil hisob va ortiq summa rad etiladi
    const patch = (id, body) => call(`money/${id}`, { method: 'PATCH', headers: h, body });
    assert.equal((await patch(e.id + 1, { from: { ...card, amount: 1000000 }, to: { currency: 'uzs', method: 'cash', amount: 990000 } })).statusCode, 200);
    now = await get({ month: '2025-03' });
    assert.equal(cash(now, 'uzs', 'bank') - cash(before, 'uzs', 'bank'), -1000000);
    assert.equal(cash(now, 'uzs', 'cash') - cash(before, 'uzs', 'cash'), 990000);
    assert.equal(cash(now, 'usd', 'cash'), cash(before, 'usd', 'cash'));
    assert.equal((await patch(e.id, { from: { ...card, amount: 5 }, to: { ...card, amount: 5 } })).statusCode, 400);
    assert.equal((await post('money/exchange', { from: { ...card, amount: 5 }, to: { currency: 'uzs', method: 'cash', amount: 6 }, rate: 12500 })).statusCode, 400);
    await call(`money/${e.id}`, { method: 'DELETE', headers: h });
    assert.deepEqual((await get({ month: '2025-03' })).cash, before.cash, "o'chirilsa ikkala tomon qaytadi");

    // Oy kesimida ikki oyga bo'linadi, hafta kesimida bitta haftada
    const months = await line('month');
    assert.deepEqual(months.filter((b) => b.start.startsWith('2025')).map((b) => [b.start, b.uzs.in, b.uzs.out]), [['2025-03-01', 20000000, 0], ['2025-04-01', 0, 500000]]);
    const week = (await line('week')).find((b) => b.start === day);
    assert.deepEqual([week.uzs.in, week.uzs.out], [20000000, 500000]);
    const w = await get({ week: day });
    assert.deepEqual([w.uzs.income, w.uzs.expense, w.entries.length, w.uzs.by_category[0].amount], [20000000, 500000, 2, 500000]);
  });

  await t.test("kutilayotgan pul: qoldiqqa kirmaydi, kelganda bitta kirim bo'ladi", async () => {
    const h = cookie();
    const fin = (await call('spaces', { headers: h })).body.spaces.find((s) => s.kind === 'finance');
    const q = { space_id: String(fin.id) };
    const list = async (direction) => (await call('planned', { headers: h, query: { ...q, ...(direction && { direction }) } })).body.planned.map((p) => p.title);
    const bal = async () => (await call('money', { headers: h, query: q })).body.uzs.balance;
    const add = async (body) => (await call('planned', { method: 'POST', headers: h, body: { space_id: fin.id, currency: 'uzs', ...body } })).body.item;
    const before = await bal();
    const inn = await add({ title: 'Maosh kutilmoqda', amount_orig: 3000000, due_day: '2027-01-05', direction: 'in' });
    const out = await add({ title: 'Ijara', amount_orig: 1000000 });
    assert.equal(out.direction, 'out', "yo'nalishsiz yozuv to'lov hisoblanadi");
    assert.deepEqual(await list('in'), ['Maosh kutilmoqda']);
    assert.ok(!(await list()).includes('Maosh kutilmoqda'));
    assert.equal(await bal(), before, 'kutilayotgan pul qoldiqqa kirmaydi');
    const receive = (kind, planned_id, amount) => call('money', { method: 'POST', headers: h, body: { space_id: fin.id, kind, amount, currency: 'uzs', rate: 12500, planned_id } });
    assert.equal((await receive('expense', inn.id, 3000000)).statusCode, 409, "kutilgan pul xarajat bo'lib yopilmaydi");
    const two = await Promise.all([receive('income', inn.id, 3000000), receive('income', inn.id, 3000000)]);
    assert.deepEqual(two.map((r) => r.statusCode).sort(), [201, 409], 'ikki marta bosilsa ham bitta kirim');
    assert.equal(Math.round(await bal() - before), 3000000);
    assert.deepEqual(await list('in'), []);
    assert.equal((await receive('expense', out.id, 1000000)).statusCode, 201);
    assert.ok(!(await list()).includes('Ijara'));
  });

  await t.test("namoz: boshlang'ich qazo, o'qilmagan qo'shiladi, qazo ayiriladi, belgilanmagan kun qarz emas", async () => {
    const h = cookie();
    const sp = (await call('spaces', { headers: h })).body.spaces.find((s) => s.kind === 'prayer');
    assert.ok(sp, "Namoz bo'limi bor");
    let st = (await call('prayer', { headers: h })).body;
    assert.equal(st.setup.ready, false);
    assert.equal(st.setup.list.length, 5, 'faqat farz');
    const td = st.today;
    const [y, m, d] = td.split('-').map(Number);
    // 12 yoshga 10 kun oldin to'lgan, kuzatish 3 kun oldin boshlangan
    const minus = (n) => new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
    const trackFrom = minus(3);
    const [ty, tm, tdd] = minus(13).split('-').map(Number);
    const birth = `${ty - 12}-${String(tm).padStart(2, '0')}-${String(tdd).padStart(2, '0')}`;
    await call(`spaces/${sp.id}`, { method: 'PATCH', headers: h, body: { settings: { birth, start_age: 12, track_from: trackFrom } } });
    st = (await call('prayer', { headers: h })).body;
    assert.equal(st.setup.ready, true);
    assert.equal(st.setup.computed, 10);
    assert.equal(st.left, 50);
    assert.equal(st.unmarked.length, 3, "3 kun belgilanmagan, lekin qarzga qo'shilmagan");
    // Bugun bomdod o'qilmadi → +1; ikki kun oldingi kun hammasi o'qildi
    st = (await call('prayer/log', { method: 'POST', headers: h, body: { prayer: 'fajr', status: 'missed' } })).body;
    assert.equal(st.left, 51);
    st = (await call('prayer/day', { method: 'POST', headers: h, body: { day: minus(2), status: 'prayed' } })).body;
    assert.equal(st.unmarked.length, 2);
    assert.equal(st.left, 51);
    // Qazo o'qildi va bekor qilindi
    st = (await call('prayer/qaza', { method: 'POST', headers: h, body: { prayer: 'asr' } })).body;
    assert.equal(st.left, 50);
    assert.equal(st.made, 1);
    st = (await call('prayer/qaza', { method: 'DELETE', headers: h, query: { prayer: 'asr' } })).body;
    assert.equal(st.made, 0);
    // Qo'lda yozilgan son hisobni almashtiradi
    await call(`spaces/${sp.id}`, { method: 'PATCH', headers: h, body: { settings: { base_isha: 100 } } });
    st = (await call('prayer', { headers: h })).body;
    assert.equal(st.rows.find((r) => r.prayer === 'isha').left, 100);
    assert.equal((await call('prayer/log', { method: 'POST', headers: h, body: { prayer: 'witr', status: 'prayed' } })).statusCode, 400);
  });

  await closeDb();
});
