import { HttpError, text, int, isoDate, oneOf } from '../_lib/http.js';
import { query, transaction } from '../_lib/db.js';
import { today, addDays } from '../_lib/time.js';
import { isScheduled } from '../_lib/habits.js';
import { getSettings } from './settings.js';
import { TASK_SELECT } from './tasks.js';
import { dayTotals } from './time.js';
import { weekStats } from '../_lib/weekly.js';
import { weekStart } from '../_lib/habits.js';

// Kechki review (Review). Activity (nima qilindi) va natija (qanday o'tdi) alohida saqlanadi.
// Snapshot: review yakunlangan paytdagi kun statistikasi, keyin tahlil uchun o'zgarmaydi.
const OUTCOMES = ['done', 'partly', 'not_done', 'moved'];
// Bajarilmagan ish sababi: tanlovdan (tahlil uchun), matn ixtiyoriy
export const REASONS = ['time', 'distraction', 'energy', 'unclear', 'urgent', 'not_needed'];

async function template(type) {
  const [t] = await query('SELECT questions FROM lifeos.review_templates WHERE type = $1', [type]);
  return t?.questions || [];
}

async function dayItems(day) {
  return query(
    `SELECT t.*, i.is_mit, i.outcome, i.reason, i.reason_code FROM (${TASK_SELECT}) t
     JOIN lifeos.daily_plan_items i ON i.task_id = t.id AND i.day = $1
     ORDER BY i.is_mit DESC, i.position, t.id`,
    [day],
  );
}

/** Kun statistikasi: reja, asosiy ishlar, fokus vaqti, odatlar. */
export async function dayStats(day) {
  const items = await dayItems(day);
  const doneOf = (list) => list.filter((t) => t.outcome === 'done' || (!t.outcome && t.status === 'done')).length;
  const mits = items.filter((t) => t.is_mit);
  const habits = await query(
    `SELECT h.id, h.frequency_type, h.weekdays::int[] AS weekdays, h.started_on, l.status
     FROM lifeos.habits h LEFT JOIN lifeos.habit_logs l ON l.habit_id = h.id AND l.day = $1
     WHERE h.archived_at IS NULL OR h.archived_at::date > $1`,
    [day],
  );
  // Haftada N marta odatlar faqat shu kuni belgilangan bo'lsa hisoblanadi
  const relevant = habits.filter((h) => (h.frequency_type === 'times_per_week' ? Boolean(h.status) : isScheduled({ ...h, weekdays: h.weekdays?.map(Number) }, day)));
  const totals = await dayTotals(day);
  return {
    planned: items.length,
    done: doneOf(items),
    mit: mits.length,
    mit_done: doneOf(mits),
    focus_min: totals.focus,
    total_min: totals.total,
    habits_due: relevant.filter((h) => h.status !== 'skipped').length,
    habits_done: relevant.filter((h) => h.status === 'done').length,
  };
}

async function getDaily(day) {
  const [review] = await query(
    `SELECT id, period_start AS day, answers, energy, mood, summary, snapshot, completed_at FROM lifeos.reviews
     WHERE type = 'daily' AND period_start = $1`,
    [day],
  );
  const [plan] = await query('SELECT intention, planned_at, status, minimum_result FROM lifeos.daily_plans WHERE day = $1', [day]);
  const [{ interruptions }] = await query('SELECT COUNT(*)::int AS interruptions FROM lifeos.interruptions WHERE day = $1', [day]);
  return { day, review: review || null, plan: plan || null, questions: await template('daily'), items: await dayItems(day), stats: { ...(await dayStats(day)), interruptions } };
}

function readScale(v) {
  return v === null || v === undefined || v === '' ? null : int(v, 1, 10);
}

export default async function reviews(req, res, [type, extra]) {
  const settings = await getSettings();
  const current = today(settings.timezone);

  if (!type) {
    if (req.method !== 'GET') throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
    const t = oneOf(req.query.type || 'daily', ['daily', 'weekly', 'monthly']);
    const limit = req.query.limit ? int(req.query.limit, 1, 200) : 30;
    const rows = await query(
      `SELECT id, type, period_start, period_end, energy, mood, summary, snapshot, completed_at, answers
       FROM lifeos.reviews WHERE type = $1 ORDER BY period_start DESC LIMIT ${limit}`,
      [t],
    );
    return res.status(200).json({ reviews: rows });
  }

  if (type === 'weekly' && !extra) return weekly(req, res, current, settings.timezone);
  if (type !== 'daily' || extra) throw new HttpError(404, 'Topilmadi');
  const day = isoDate(req.body?.day ?? req.query.day, { required: false }) || current;
  if (day > current) throw new HttpError(400, "Kelajakdagi kun uchun review yozilmaydi");

  if (req.method === 'GET') return res.status(200).json(await getDaily(day));
  if (req.method !== 'PUT') throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");

  const body = req.body || {};
  const questions = await template('daily');
  const answers = {};
  for (const q of questions) {
    if (body.answers && q.key in body.answers) answers[q.key] = text(body.answers[q.key], { max: 4000, required: false });
  }
  const energy = readScale(body.energy);
  const mood = readScale(body.mood);
  const complete = Boolean(body.complete);

  const steps = [];
  const items = await dayItems(day);
  const inPlan = new Map(items.map((t) => [t.id, t]));
  for (const o of Array.isArray(body.outcomes) ? body.outcomes : []) {
    const taskId = int(o.task_id, 1, 1e9);
    const task = inPlan.get(taskId);
    if (!task) throw new HttpError(400, 'Vazifa bu kun rejasida yo\u2018q');
    const outcome = o.outcome === null || o.outcome === '' ? null : oneOf(o.outcome, OUTCOMES);
    const reason = text(o.reason, { max: 500, required: false });
    const reasonCode = !o.reason_code || outcome === 'done' ? null : oneOf(o.reason_code, REASONS);
    steps.push(['UPDATE lifeos.daily_plan_items SET outcome = $3, reason = $4, reason_code = $5 WHERE day = $1 AND task_id = $2', [day, taskId, outcome, reason, reasonCode]]);
    // "Ertaga": ochiq vazifaning muddati keyingi kunga suriladi
    if (outcome === 'moved' && task.status !== 'done' && task.status !== 'cancelled') {
      // Faqat muddat haqiqatan surilsa ko'chirish sanaladi (qoralama qayta saqlansa, takror sanalmaydi)
      steps.push([`UPDATE lifeos.tasks SET due_date = $2,
          postponed_count = postponed_count + CASE WHEN due_date IS NOT NULL AND due_date < $2 THEN 1 ELSE 0 END,
          last_postponed_at = CASE WHEN due_date IS NOT NULL AND due_date < $2 THEN now() ELSE last_postponed_at END,
          updated_at = now() WHERE id = $1`, [taskId, addDays(day, 1)]]);
    }
    // "Bajarildi": vazifa ham yopiladi, aks holda ertaga yana ochiq bo'lib chiqadi
    if (outcome === 'done' && task.status !== 'done') {
      steps.push(["UPDATE lifeos.tasks SET status = 'done', completed_at = COALESCE(completed_at, now()), updated_at = now() WHERE id = $1", [taskId]]);
    }
  }
  if (steps.length) await transaction(steps);

  const summary = answers.summary ?? null;
  const snapshot = complete ? await dayStats(day) : null;
  await query(
    `INSERT INTO lifeos.reviews (type, period_start, period_end, answers, energy, mood, summary, snapshot, completed_at)
     VALUES ('daily', $1, $1, $2::jsonb, $3, $4, $5, $6::jsonb, CASE WHEN $7 THEN now() END)
     ON CONFLICT (type, period_start) DO UPDATE SET
       answers = lifeos.reviews.answers || EXCLUDED.answers, energy = EXCLUDED.energy, mood = EXCLUDED.mood, summary = EXCLUDED.summary,
       snapshot = COALESCE(EXCLUDED.snapshot, lifeos.reviews.snapshot),
       completed_at = COALESCE(lifeos.reviews.completed_at, EXCLUDED.completed_at)`,
    [day, JSON.stringify(answers), energy, mood, summary, snapshot && JSON.stringify(snapshot), complete],
  );
  if (complete) {
    await query(
      `INSERT INTO lifeos.daily_plans (day, status) VALUES ($1, 'reviewed') ON CONFLICT (day) DO UPDATE SET status = 'reviewed'`,
      [day],
    );
  }
  return res.status(200).json(await getDaily(day));
}

async function getWeekly(start, tz) {
  const [review] = await query(
    `SELECT id, period_start, period_end, answers, summary, snapshot, completed_at FROM lifeos.reviews
     WHERE type = 'weekly' AND period_start = $1`,
    [start],
  );
  return { week: start, review: review || null, questions: await template('weekly'), stats: await weekStats(start, tz) };
}

/** Haftalik review: hafta dushanbadan boshlanadi; joriy yoki o'tgan haftalar uchun. */
async function weekly(req, res, current, tz) {
  const raw = isoDate(req.body?.week ?? req.query.week, { required: false }) || current;
  const start = weekStart(raw);
  if (start > weekStart(current)) throw new HttpError(400, 'Kelajakdagi hafta uchun review yozilmaydi');
  if (req.method === 'GET') return res.status(200).json(await getWeekly(start, tz));
  if (req.method !== 'PUT') throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");

  const body = req.body || {};
  const answers = {};
  for (const q of await template('weekly')) {
    if (body.answers && q.key in body.answers) answers[q.key] = text(body.answers[q.key], { max: 4000, required: false });
  }
  const complete = Boolean(body.complete);
  const snapshot = complete ? await weekStats(start, tz) : null;
  await query(
    `INSERT INTO lifeos.reviews (type, period_start, period_end, answers, summary, snapshot, completed_at)
     VALUES ('weekly', $1, $2, $3::jsonb, $4, $5::jsonb, CASE WHEN $6 THEN now() END)
     ON CONFLICT (type, period_start) DO UPDATE SET
       answers = lifeos.reviews.answers || EXCLUDED.answers, summary = EXCLUDED.summary,
       snapshot = COALESCE(EXCLUDED.snapshot, lifeos.reviews.snapshot),
       completed_at = COALESCE(lifeos.reviews.completed_at, EXCLUDED.completed_at)`,
    [start, addDays(start, 6), JSON.stringify(answers), answers.results ?? null, snapshot && JSON.stringify(snapshot), complete],
  );
  return res.status(200).json(await getWeekly(start, tz));
}
