import { HttpError, text, int, num, isoDate, oneOf } from '../_lib/http.js';
import { query } from '../_lib/db.js';
import { today, addDays } from '../_lib/time.js';
import { summarize } from '../_lib/habits.js';
import { getSettings } from './settings.js';

const FREQ = ['daily', 'weekdays', 'times_per_week'];
const LOG_STATUS = ['done', 'skipped'];
const LIST_WINDOW = 35; // kun: 30 kunlik izchillik + 4 to'liq hafta uchun yetarli

const HABIT_SELECT = `
  SELECT h.id, h.name, h.notes, h.frequency_type, h.weekdays::int[] AS weekdays, h.times_per_week, h.target_value, h.unit,
    h.started_on, h.archived_at, h.created_at, h.area_id, a.key AS area_key, a.name AS area_name
  FROM lifeos.habits h JOIN lifeos.life_areas a ON a.id = h.area_id`;

function normalize(h) {
  return { ...h, weekdays: h.weekdays ? h.weekdays.map(Number).sort() : null };
}

async function logsFor(ids, from) {
  if (!ids.length) return {};
  const rows = await query(
    'SELECT habit_id, day, status, value, note FROM lifeos.habit_logs WHERE habit_id = ANY($1::int[]) AND day >= $2 ORDER BY day',
    [ids, from],
  );
  const out = {};
  for (const r of rows) (out[r.habit_id] ||= {})[r.day] = { status: r.status, value: r.value, note: r.note };
  return out;
}

async function getHabit(id) {
  const [h] = await query(`${HABIT_SELECT} WHERE h.id = $1`, [id]);
  if (!h) throw new HttpError(404, 'Odat topilmadi');
  return normalize(h);
}

async function withSummary(habit, day) {
  const logs = (await logsFor([habit.id], addDays(day, -LIST_WINDOW)))[habit.id] || {};
  return { ...habit, ...summarize(habit, logs, day) };
}

async function readFields(body, current, day) {
  const has = (k) => !current || k in body;
  const f = {};
  if (has('name')) f.name = text(body.name, { max: 120 });
  if (has('notes')) f.notes = text(body.notes, { max: 1000, required: false });
  if (has('area_id')) {
    f.area_id = int(body.area_id, 1, 1e9);
    const [a] = await query('SELECT id FROM lifeos.life_areas WHERE id = $1 AND archived_at IS NULL', [f.area_id]);
    if (!a) throw new HttpError(400, "Yo'nalish topilmadi");
  }
  if (has('frequency_type')) f.frequency_type = oneOf(body.frequency_type ?? 'daily', FREQ);
  const freq = f.frequency_type || current?.frequency_type;
  // Chastotaga bog'liq maydonlar har doim chastota bilan birga tekshiriladi
  if (has('frequency_type') || 'weekdays' in body || 'times_per_week' in body) {
    f.weekdays = null;
    f.times_per_week = null;
    if (freq === 'weekdays') {
      const list = Array.isArray(body.weekdays) ? body.weekdays : current?.weekdays;
      const days = [...new Set((list || []).map((d) => int(d, 1, 7)))].sort();
      if (!days.length) throw new HttpError(400, 'Kamida bitta hafta kunini tanlang');
      f.weekdays = days;
    }
    if (freq === 'times_per_week') f.times_per_week = int(body.times_per_week ?? current?.times_per_week, 1, 7);
  }
  if (has('target_value')) f.target_value = body.target_value === null || body.target_value === '' || body.target_value === undefined ? null : num(body.target_value, { min: 0 });
  if (has('unit')) f.unit = text(body.unit, { max: 30, required: false });
  if (has('started_on')) {
    f.started_on = isoDate(body.started_on, { required: false }) || day;
    if (f.started_on > day) throw new HttpError(400, "Boshlanish sanasi kelajakda bo'lmasin");
  }
  return f;
}

export default async function habits(req, res, [idPart, sub]) {
  const settings = await getSettings();
  const day = today(settings.timezone);

  if (!idPart) {
    if (req.method === 'GET') {
      const params = [];
      let where = req.query.archived === '1' ? ' WHERE h.archived_at IS NOT NULL' : ' WHERE h.archived_at IS NULL';
      if (req.query.area_id) {
        params.push(int(req.query.area_id, 1, 1e9));
        where += ` AND h.area_id = $${params.length}`;
      }
      const rows = (await query(`${HABIT_SELECT}${where} ORDER BY a.sort_order, h.id`, params)).map(normalize);
      const logs = await logsFor(rows.map((h) => h.id), addDays(day, -LIST_WINDOW));
      return res.status(200).json({ habits: rows.map((h) => ({ ...h, ...summarize(h, logs[h.id] || {}, day) })), today: day });
    }
    if (req.method === 'POST') {
      const f = await readFields(req.body || {}, null, day);
      const [row] = await query(
        `INSERT INTO lifeos.habits (area_id, name, notes, frequency_type, weekdays, times_per_week, target_value, unit, started_on)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [f.area_id, f.name, f.notes, f.frequency_type, f.weekdays, f.times_per_week, f.target_value, f.unit, f.started_on],
      );
      return res.status(201).json({ habit: await withSummary(await getHabit(row.id), day) });
    }
    throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
  }

  const id = int(idPart, 1, 1e9);

  if (sub === 'log') {
    const habit = await getHabit(id);
    if (habit.archived_at) throw new HttpError(400, 'Arxivdagi odat belgilanmaydi');
    const body = req.body || {};
    const logDay = isoDate(body.day ?? req.query.day, { required: false }) || day;
    if (logDay > day) throw new HttpError(400, 'Kelajakdagi kunni belgilab bo\u2018lmaydi');
    if (req.method === 'POST') {
      const status = oneOf(body.status ?? 'done', LOG_STATUS);
      const value = body.value === undefined || body.value === null || body.value === '' ? null : num(body.value, { min: 0 });
      const note = text(body.note, { max: 500, required: false });
      await query(
        `INSERT INTO lifeos.habit_logs (habit_id, day, status, value, note) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (habit_id, day) DO UPDATE SET status = EXCLUDED.status, value = EXCLUDED.value, note = EXCLUDED.note, logged_at = now()`,
        [id, logDay, status, value, note],
      );
    } else if (req.method === 'DELETE') {
      await query('DELETE FROM lifeos.habit_logs WHERE habit_id = $1 AND day = $2', [id, logDay]);
    } else {
      throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
    }
    return res.status(200).json({ habit: await withSummary(habit, day) });
  }
  if (sub) throw new HttpError(404, 'Topilmadi');

  if (req.method === 'GET') {
    const habit = await getHabit(id);
    const logs = await query(
      'SELECT day, status, value, note FROM lifeos.habit_logs WHERE habit_id = $1 AND day >= $2 ORDER BY day DESC',
      [id, addDays(day, -119)],
    );
    return res.status(200).json({ habit: await withSummary(habit, day), logs, today: day });
  }
  if (req.method === 'PATCH') {
    const current = await getHabit(id);
    const body = req.body || {};
    if ('archived' in body && !body.archived) {
      await query('UPDATE lifeos.habits SET archived_at = NULL WHERE id = $1', [id]);
    }
    const f = await readFields(body, current, day);
    const keys = Object.keys(f);
    if (keys.length) {
      await query(`UPDATE lifeos.habits SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`, [id, ...keys.map((k) => f[k])]);
    }
    return res.status(200).json({ habit: await withSummary(await getHabit(id), day) });
  }
  if (req.method === 'DELETE') {
    await getHabit(id);
    // O'chirilmaydi: tarix saqlanadi, odat arxivga o'tadi
    await query('UPDATE lifeos.habits SET archived_at = COALESCE(archived_at, now()) WHERE id = $1', [id]);
    return res.status(200).json({ ok: true });
  }
  throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
}
