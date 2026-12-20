import { query } from './db.js';
import { addDays } from './time.js';
import { weekStart, isScheduled } from './habits.js';
import { listGoals } from '../_routes/goals.js';

const isoDay = (v) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);

/**
 * Asosiy analitika: so'nggi N hafta trendlari, yo'nalishlar bo'yicha vaqt va oxirgi faollik, maqsadlar sur'ati.
 * Faqat yozilgan ma'lumotdan hisoblanadi: yetishmagan qiymat null bo'lib qoladi, taxmin qilinmaydi.
 */
export async function analytics(day, tz, weeks = 8) {
  const current = weekStart(day);
  const starts = Array.from({ length: weeks }, (_, i) => addDays(current, -7 * (weeks - 1 - i)));
  const from = starts[0];
  const wk = (col) => `to_char(date_trunc('week', ${col})::date, 'YYYY-MM-DD')`;

  const [areas, tasks, time, plans, reviews, habitRows, logRows, lastActivity, areaTime] = await Promise.all([
    query('SELECT id, key, name FROM lifeos.life_areas WHERE archived_at IS NULL ORDER BY sort_order, id'),
    query(
      `SELECT ${wk('(completed_at AT TIME ZONE $3)::date')} AS week, COUNT(*)::int AS n FROM lifeos.tasks
       WHERE archived_at IS NULL AND status = 'done' AND (completed_at AT TIME ZONE $3)::date BETWEEN $1 AND $2 GROUP BY 1`,
      [from, day, tz],
    ),
    query(
      `SELECT ${wk('day')} AS week, COALESCE(SUM(minutes) FILTER (WHERE kind = 'focus'), 0)::int AS focus, SUM(minutes)::int AS total
       FROM lifeos.time_entries WHERE day BETWEEN $1 AND $2 GROUP BY 1`,
      [from, day],
    ),
    query(
      `SELECT ${wk('i.day')} AS week, COUNT(*)::int AS planned,
         COUNT(*) FILTER (WHERE i.outcome = 'done' OR (i.outcome IS NULL AND t.status = 'done'))::int AS done
       FROM lifeos.daily_plan_items i JOIN lifeos.tasks t ON t.id = i.task_id WHERE i.day BETWEEN $1 AND $2 GROUP BY 1`,
      [from, day],
    ),
    query(
      `SELECT ${wk('period_start')} AS week, AVG(energy)::float8 AS energy, AVG(mood)::float8 AS mood,
         COUNT(*) FILTER (WHERE completed_at IS NOT NULL)::int AS reviewed
       FROM lifeos.reviews WHERE type = 'daily' AND period_start BETWEEN $1 AND $2 GROUP BY 1`,
      [from, day],
    ),
    query(
      `SELECT id, frequency_type, weekdays::int[] AS weekdays, times_per_week, started_on, archived_at FROM lifeos.habits
       WHERE started_on <= $2 AND (archived_at IS NULL OR archived_at::date >= $1)`,
      [from, day],
    ),
    query('SELECT habit_id, day, status FROM lifeos.habit_logs WHERE day BETWEEN $1 AND $2', [from, day]),
    query(
      `SELECT area_id, MAX(d) AS last_day FROM (
         SELECT area_id, (completed_at AT TIME ZONE $1)::date AS d FROM lifeos.tasks WHERE status = 'done' AND archived_at IS NULL
         UNION ALL SELECT COALESCE(e.area_id, t.area_id), e.day FROM lifeos.time_entries e LEFT JOIN lifeos.tasks t ON t.id = e.task_id
         UNION ALL SELECT h.area_id, l.day FROM lifeos.habit_logs l JOIN lifeos.habits h ON h.id = l.habit_id WHERE l.status = 'done'
         UNION ALL SELECT m.area_id, v.measured_on FROM lifeos.metric_values v JOIN lifeos.metrics m ON m.id = v.metric_id WHERE v.voided_at IS NULL
       ) x WHERE area_id IS NOT NULL GROUP BY 1`,
      [tz],
    ),
    query(
      `SELECT COALESCE(e.area_id, t.area_id) AS area_id, SUM(e.minutes)::int AS min
       FROM lifeos.time_entries e LEFT JOIN lifeos.tasks t ON t.id = e.task_id WHERE e.day BETWEEN $1 AND $2 GROUP BY 1`,
      [addDays(day, -27), day],
    ),
  ]);

  const at = (rows, w) => rows.find((r) => r.week === w);
  const logs = {};
  for (const l of logRows) (logs[l.habit_id] ||= {})[l.day] = l.status;
  const habits = habitRows.map((h) => ({ ...h, weekdays: h.weekdays?.map(Number) || null }));

  const series = starts.map((w) => {
    const days = Array.from({ length: 7 }, (_, i) => addDays(w, i)).filter((d) => d <= day);
    let hDone = 0;
    let hTarget = 0;
    for (const h of habits) {
      const l = logs[h.id] || {};
      const live = days.filter((d) => d >= h.started_on && (!h.archived_at || d <= isoDay(h.archived_at)));
      if (!live.length) continue;
      if (h.frequency_type === 'times_per_week') {
        // Tugamagan haftada maqsad o'tgan kunlarga mutanosib
        const target = Math.ceil((h.times_per_week * live.length) / 7);
        hDone += Math.min(live.filter((d) => l[d] === 'done').length, target);
        hTarget += target;
      } else {
        const sched = live.filter((d) => isScheduled(h, d) && l[d] !== 'skipped');
        hDone += sched.filter((d) => l[d] === 'done').length;
        hTarget += sched.length;
      }
    }
    const p = at(plans, w);
    const r = at(reviews, w);
    const round1 = (x) => (x === null || x === undefined ? null : Math.round(x * 10) / 10);
    return {
      week: w,
      tasks_done: at(tasks, w)?.n || 0,
      focus_min: at(time, w)?.focus || 0,
      total_min: at(time, w)?.total || 0,
      plan_rate: p?.planned ? p.done / p.planned : null,
      habit_rate: hTarget ? hDone / hTarget : null,
      avg_energy: round1(r?.energy),
      avg_mood: round1(r?.mood),
      reviewed: r?.reviewed || 0,
    };
  });

  const totalAreaMin = areaTime.reduce((s, r) => s + (r.area_id ? r.min : 0), 0);
  const areaRows = areas.map((a) => {
    const last = lastActivity.find((r) => r.area_id === a.id)?.last_day || null;
    const min = areaTime.find((r) => r.area_id === a.id)?.min || 0;
    const daysSince = last ? Math.round((Date.parse(day) - Date.parse(last)) / 86400000) : null;
    return { id: a.id, key: a.key, name: a.name, last_activity: last, days_since: daysSince, minutes_28d: min, share_28d: totalAreaMin ? min / totalAreaMin : 0 };
  });

  const goals = (await listGoals({ status: 'open' })).map((g) => ({
    id: g.id, title: g.title, area_name: g.area_name, progress: g.progress, start_date: g.start_date, target_date: g.target_date,
    ...pace(g, day),
  }));

  return { today: day, weeks: series, areas: areaRows, goals };
}

/**
 * Maqsad sur'ati: vaqt bo'yicha kutilgan ulush (boshlanish..muddat) va haqiqiy progress solishtiriladi.
 * Progress yoki muddat bo'lmasa, holat aniqlanmaydi (null).
 */
export function pace(g, day) {
  if (g.progress === null || g.progress === undefined || !g.target_date) return { expected: null, pace: null };
  const start = g.start_date || isoDay(g.created_at) || day;
  const total = Date.parse(g.target_date) - Date.parse(start);
  if (!(total > 0)) return { expected: null, pace: null };
  const expected = Math.max(0, Math.min(1, (Date.parse(day) - Date.parse(start)) / total));
  if (g.progress >= 1) return { expected, pace: 'done' };
  if (day > g.target_date) return { expected, pace: 'overdue' };
  // 10 foiz punktdan ko'p orqada bo'lsa "orqada"
  return { expected, pace: g.progress + 0.1 < expected ? 'behind' : 'on_track' };
}
