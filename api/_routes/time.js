import { HttpError, text, int, isoDate, oneOf } from '../_lib/http.js';
import { query } from '../_lib/db.js';
import { today } from '../_lib/time.js';
import { getSettings } from './settings.js';

// Ishlangan vaqt (Activity). Taymer holati settings.active_timer da: {task_id, started_at}. Bir vaqtda bitta taymer.
const KINDS = ['focus', 'learning', 'workout', 'other'];
const MAX_TIMER_MIN = 12 * 60; // unutib qoldirilgan taymer kunlik statistikani buzmasin

async function activeTimer() {
  const [row] = await query("SELECT value FROM lifeos.settings WHERE key = 'active_timer'");
  const t = row?.value;
  if (!t?.task_id) return null;
  const [task] = await query('SELECT id, title, area_id FROM lifeos.tasks WHERE id = $1', [t.task_id]);
  return task ? { ...t, task_title: task.title, area_id: task.area_id } : null;
}

async function stopTimer(tz) {
  const t = await activeTimer();
  if (!t) return { entry: null };
  await query("DELETE FROM lifeos.settings WHERE key = 'active_timer'");
  const started = new Date(t.started_at);
  const ended = new Date();
  const raw = Math.round((ended - started) / 60000);
  const capped = raw > MAX_TIMER_MIN;
  const minutes = Math.min(raw, MAX_TIMER_MIN);
  if (minutes < 1) return { entry: null, discarded: true };
  const [entry] = await query(
    `INSERT INTO lifeos.time_entries (task_id, area_id, kind, started_at, ended_at, minutes, day, note)
     VALUES ($1, $2, 'focus', $3, $4, $5, $6, $7) RETURNING id, task_id, minutes, day`,
    [t.task_id, t.area_id, started.toISOString(), ended.toISOString(), minutes, today(tz, started),
      capped ? `Taymer ${raw} daqiqa yoniq qolgan, ${MAX_TIMER_MIN} daqiqa deb yozildi` : null],
  );
  return { entry, capped };
}

export async function dayTotals(day) {
  const [row] = await query(
    `SELECT COALESCE(SUM(minutes), 0)::int AS total,
       COALESCE(SUM(minutes) FILTER (WHERE kind = 'focus'), 0)::int AS focus
     FROM lifeos.time_entries WHERE day = $1`,
    [day],
  );
  return row;
}

export default async function time(req, res, [part, sub]) {
  const settings = await getSettings();
  const tz = settings.timezone;

  if (part === 'timer') {
    if (req.method === 'GET') return res.status(200).json({ timer: await activeTimer() });
    if (req.method === 'POST') {
      const taskId = int(req.body?.task_id, 1, 1e9);
      const [task] = await query(
        "SELECT id, status FROM lifeos.tasks WHERE id = $1 AND archived_at IS NULL AND status NOT IN ('done','cancelled')",
        [taskId],
      );
      if (!task) throw new HttpError(400, 'Ochiq vazifa topilmadi');
      const stopped = await stopTimer(tz);
      await query(
        `INSERT INTO lifeos.settings (key, value) VALUES ('active_timer', $1::jsonb)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
        [JSON.stringify({ task_id: taskId, started_at: new Date().toISOString() })],
      );
      await query("UPDATE lifeos.tasks SET status = 'in_progress', updated_at = now() WHERE id = $1", [taskId]);
      return res.status(200).json({ timer: await activeTimer(), stopped: stopped.entry });
    }
    if (req.method === 'DELETE') {
      const r = await stopTimer(tz);
      return res.status(200).json({ timer: null, ...r });
    }
    throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
  }

  if (!part) {
    if (req.method === 'GET') {
      const day = isoDate(req.query.day, { required: false }) || today(tz);
      const entries = await query(
        `SELECT e.id, e.task_id, t.title AS task_title, e.area_id, a.name AS area_name, e.kind, e.minutes, e.day, e.note, e.started_at, e.ended_at
         FROM lifeos.time_entries e
         LEFT JOIN lifeos.tasks t ON t.id = e.task_id
         LEFT JOIN lifeos.life_areas a ON a.id = e.area_id
         WHERE e.day = $1 ORDER BY e.id DESC`,
        [day],
      );
      return res.status(200).json({ day, entries, totals: await dayTotals(day), timer: await activeTimer() });
    }
    if (req.method === 'POST') {
      const b = req.body || {};
      const minutes = int(b.minutes, 1, 24 * 60);
      const day = isoDate(b.day, { required: false }) || today(tz);
      if (day > today(tz)) throw new HttpError(400, "Kelajakdagi kun uchun vaqt yozib bo'lmaydi");
      let taskId = null;
      let areaId = b.area_id ? int(b.area_id, 1, 1e9) : null;
      if (b.task_id) {
        taskId = int(b.task_id, 1, 1e9);
        const [t] = await query('SELECT id, area_id FROM lifeos.tasks WHERE id = $1 AND archived_at IS NULL', [taskId]);
        if (!t) throw new HttpError(400, 'Vazifa topilmadi');
        areaId = areaId || t.area_id;
      }
      const [entry] = await query(
        `INSERT INTO lifeos.time_entries (task_id, area_id, kind, minutes, day, note) VALUES ($1,$2,$3,$4,$5,$6)
         RETURNING id, task_id, area_id, kind, minutes, day, note`,
        [taskId, areaId, oneOf(b.kind, KINDS, 'focus'), minutes, day, text(b.note, { max: 500, required: false })],
      );
      return res.status(201).json({ entry, totals: await dayTotals(day) });
    }
    throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
  }

  if (sub) throw new HttpError(404, 'Topilmadi');
  if (req.method === 'DELETE') {
    // Vaqt yozuvi faoliyat jurnali: xato yozuvni o'chirish mumkin (metrika tarixidan farqli)
    const rows = await query('DELETE FROM lifeos.time_entries WHERE id = $1 RETURNING day', [int(part, 1, 1e15)]);
    if (!rows.length) throw new HttpError(404, 'Yozuv topilmadi');
    return res.status(200).json({ ok: true, totals: await dayTotals(rows[0].day) });
  }
  throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
}
