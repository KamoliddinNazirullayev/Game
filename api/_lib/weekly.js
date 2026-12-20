import { query } from './db.js';
import { addDays } from './time.js';
import { weekStart, isScheduled } from './habits.js';
import { listGoals } from '../_routes/goals.js';

/**
 * Haftalik statistika (dushanba..yakshanba). Faqat fakt: nima qilindi (Activity) va qanday natija bo'ldi (Outcome).
 * "E'tiborsiz yo'nalish": hafta davomida na bajarilgan vazifa, na vaqt, na odat, na metrika yozuvi bo'lgan yo'nalish.
 */
export async function weekStats(anyDay, tz) {
  const start = weekStart(anyDay);
  const end = addDays(start, 6);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));

  const [areas, doneTasks, minutes, habitRows, logRows, metricRows, plans, reviews] = await Promise.all([
    query('SELECT id, key, name FROM lifeos.life_areas WHERE archived_at IS NULL ORDER BY sort_order, id'),
    query(
      `SELECT area_id, (completed_at AT TIME ZONE $3)::date AS day, COUNT(*)::int AS n FROM lifeos.tasks
       WHERE archived_at IS NULL AND status = 'done' AND (completed_at AT TIME ZONE $3)::date BETWEEN $1 AND $2
       GROUP BY 1, 2`,
      [start, end, tz],
    ),
    query(
      `SELECT COALESCE(e.area_id, t.area_id) AS area_id, e.day, SUM(e.minutes)::int AS min,
         SUM(e.minutes) FILTER (WHERE e.kind = 'focus')::int AS focus
       FROM lifeos.time_entries e LEFT JOIN lifeos.tasks t ON t.id = e.task_id
       WHERE e.day BETWEEN $1 AND $2 GROUP BY 1, 2`,
      [start, end],
    ),
    query(
      `SELECT id, name, area_id, frequency_type, weekdays::int[] AS weekdays, times_per_week, started_on FROM lifeos.habits
       WHERE started_on <= $2 AND (archived_at IS NULL OR archived_at::date >= $1) ORDER BY id`,
      [start, end],
    ),
    query('SELECT habit_id, day, status FROM lifeos.habit_logs WHERE day BETWEEN $1 AND $2', [start, end]),
    query(
      `SELECT m.area_id, COUNT(*)::int AS n FROM lifeos.metric_values v JOIN lifeos.metrics m ON m.id = v.metric_id
       WHERE v.voided_at IS NULL AND v.measured_on BETWEEN $1 AND $2 GROUP BY 1`,
      [start, end],
    ),
    query(
      `SELECT i.day, COUNT(*)::int AS planned,
         COUNT(*) FILTER (WHERE i.outcome = 'done' OR (i.outcome IS NULL AND t.status = 'done'))::int AS done,
         COUNT(*) FILTER (WHERE i.is_mit)::int AS mit,
         COUNT(*) FILTER (WHERE i.is_mit AND (i.outcome = 'done' OR (i.outcome IS NULL AND t.status = 'done')))::int AS mit_done
       FROM lifeos.daily_plan_items i JOIN lifeos.tasks t ON t.id = i.task_id
       WHERE i.day BETWEEN $1 AND $2 GROUP BY 1`,
      [start, end],
    ),
    query(
      `SELECT period_start AS day, energy, mood, completed_at FROM lifeos.reviews
       WHERE type = 'daily' AND period_start BETWEEN $1 AND $2`,
      [start, end],
    ),
  ]);

  const byDay = (rows, key) => Object.fromEntries(rows.map((r) => [r.day, r[key] ?? r]));
  const sumBy = (rows, f) => rows.reduce((s, r) => s + (f(r) || 0), 0);
  const planByDay = byDay(plans, null);
  const reviewByDay = byDay(reviews, null);

  const logs = {};
  for (const l of logRows) (logs[l.habit_id] ||= {})[l.day] = l.status;
  const habits = habitRows.map((h) => {
    const hab = { ...h, weekdays: h.weekdays?.map(Number) || null };
    const l = logs[h.id] || {};
    const done = days.filter((d) => l[d] === 'done' && (hab.frequency_type === 'times_per_week' || isScheduled(hab, d))).length;
    const skipped = days.filter((d) => l[d] === 'skipped').length;
    const target = hab.frequency_type === 'times_per_week'
      ? hab.times_per_week
      : days.filter((d) => isScheduled(hab, d)).length - skipped;
    return { id: h.id, name: h.name, area_id: h.area_id, done, target: Math.max(target, 0), skipped, days: days.map((d) => l[d] || null) };
  });

  const area = areas.map((a) => {
    const tasksDone = sumBy(doneTasks.filter((r) => r.area_id === a.id), (r) => r.n);
    const min = sumBy(minutes.filter((r) => r.area_id === a.id), (r) => r.min);
    const habitDone = sumBy(habits.filter((h) => h.area_id === a.id), (h) => h.done);
    const metricValues = metricRows.find((r) => r.area_id === a.id)?.n || 0;
    return { id: a.id, key: a.key, name: a.name, tasks_done: tasksDone, minutes: min, habits_done: habitDone, metric_values: metricValues,
      neglected: !tasksDone && !min && !habitDone && !metricValues };
  });

  const scaled = reviews.filter((r) => r.energy || r.mood);
  const avg = (k) => {
    const v = reviews.map((r) => r[k]).filter((x) => x);
    return v.length ? Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10 : null;
  };
  const goals = (await listGoals({ status: 'open' })).map((g) => ({
    id: g.id, title: g.title, area_id: g.area_id, progress: g.progress, target_date: g.target_date, current_value: g.current_value, target_value: g.target_value,
  }));

  return {
    start,
    end,
    days: days.map((d) => ({
      day: d,
      planned: planByDay[d]?.planned || 0,
      done: planByDay[d]?.done || 0,
      mit: planByDay[d]?.mit || 0,
      mit_done: planByDay[d]?.mit_done || 0,
      tasks_done: sumBy(doneTasks.filter((r) => r.day === d), (r) => r.n),
      focus_min: sumBy(minutes.filter((r) => r.day === d), (r) => r.focus),
      energy: reviewByDay[d]?.energy ?? null,
      mood: reviewByDay[d]?.mood ?? null,
      reviewed: Boolean(reviewByDay[d]?.completed_at),
    })),
    totals: {
      tasks_done: sumBy(doneTasks, (r) => r.n),
      focus_min: sumBy(minutes, (r) => r.focus),
      total_min: sumBy(minutes, (r) => r.min),
      planned: sumBy(plans, (r) => r.planned),
      plan_done: sumBy(plans, (r) => r.done),
      mit: sumBy(plans, (r) => r.mit),
      mit_done: sumBy(plans, (r) => r.mit_done),
      habits_done: sumBy(habits, (h) => Math.min(h.done, h.target || h.done)),
      habits_target: sumBy(habits, (h) => h.target),
      daily_reviews: reviews.filter((r) => r.completed_at).length,
      avg_energy: avg('energy'),
      avg_mood: avg('mood'),
      scaled_days: scaled.length,
    },
    areas: area,
    neglected: area.filter((a) => a.neglected).map((a) => a.name),
    habits,
    goals,
  };
}
