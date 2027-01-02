import { HttpError } from '../_lib/http.js';
import { query } from '../_lib/db.js';
import { esc } from '../_lib/telegram.js';
import { deliver, logSkip } from '../_lib/notify.js';
import { today, addDays } from '../_lib/time.js';
import { getSettings } from './settings.js';
import { dayStats } from './reviews.js';
import { weekStats } from '../_lib/weekly.js';
import { weekStart } from '../_lib/habits.js';
import { notClosed } from '../_lib/closed.js';

// Vercel cron (UTC): 03:00 = 08:00 Toshkent (ertalab), 16:00 = 21:00 (kechqurun), yakshanba 15:00 = 20:00 (haftalik).
// Xabar faktlarga asoslanadi; reja tuzilgan yoki review yakunlangan bo'lsa, ortiqcha eslatma yuborilmaydi.

async function morning(day) {
  const [plan] = await query('SELECT planned_at FROM lifeos.daily_plans WHERE day = $1', [day]);
  if (plan?.planned_at) return null;
  const [{ due, overdue }] = await query(
    `SELECT COUNT(*) FILTER (WHERE due_date = $1)::int AS due, COUNT(*) FILTER (WHERE due_date < $1)::int AS overdue
     FROM lifeos.tasks t WHERE ${notClosed('t.space_id')} AND archived_at IS NULL AND status IN ('inbox','planned','in_progress')`,
    [day],
  );
  const dueTitles = await query(
    `SELECT title FROM lifeos.tasks t WHERE ${notClosed('t.space_id')} AND archived_at IS NULL AND status IN ('inbox','planned','in_progress') AND due_date = $1
     ORDER BY priority, id LIMIT 3`,
    [day],
  );
  // 7 kun ichidagi muddatlar: fokus maqsadlar va faol loyihalar
  const soon = await query(
    `SELECT title, target_date AS d FROM lifeos.goals g WHERE ${notClosed('g.space_id')} AND archived_at IS NULL AND is_focus AND target_date BETWEEN $1 AND $2
     UNION ALL
     SELECT title, target_date AS d FROM lifeos.projects WHERE archived_at IS NULL AND status IN ('planned','active') AND target_date BETWEEN $1 AND $2
     ORDER BY d LIMIT 3`,
    [day, addDays(day, 7)],
  );
  const lines = [];
  if (due) lines.push(`Bugun muddati: ${due}${dueTitles.length ? ` (${dueTitles.map((t) => esc(t.title)).join('; ')})` : ''}`);
  if (overdue) lines.push(`Muddati o'tgan: ${overdue} — har biri uchun qaror kerak`);
  if (soon.length) lines.push(`Yaqin muddatlar: ${soon.map((x) => `${esc(x.title)} — ${x.d}`).join('; ')}`);
  return [
    `<b>Ertalabki reja.</b> Bugungi asosiy natija va 1–3 ta asosiy ishni belgilang.${lines.length ? `\n${lines.join('\n')}` : ''}`,
    'Kunni rejalash',
    '#/today',
  ];
}

async function evening(day) {
  const [review] = await query("SELECT completed_at FROM lifeos.reviews WHERE type = 'daily' AND period_start = $1", [day]);
  if (review?.completed_at) return null;
  const s = await dayStats(day);
  const facts = [
    s.planned && `reja ${s.done}/${s.planned}`,
    s.habits_due && `odatlar ${s.habits_done}/${s.habits_due}`,
    s.focus_min && `fokus ${Math.floor(s.focus_min / 60)} soat ${s.focus_min % 60} daq`,
  ].filter(Boolean);
  return [
    `<b>Kun yakuni.</b> Nima bajarildi, nima qoldi va nega? Energiya va kayfiyatni qayd qiling.${facts.length ? `\nBugun: ${facts.join(', ')}.` : ''}`,
    'Kunni yakunlash',
    '#/review/daily',
  ];
}

async function weeklyJob(day) {
  const start = weekStart(day);
  const [review] = await query("SELECT completed_at FROM lifeos.reviews WHERE type = 'weekly' AND period_start = $1", [start]);
  if (review?.completed_at) return null;
  const s = await weekStats(day, (await getSettings()).timezone);
  const facts = [
    s.totals.tasks_done && `bajarilgan vazifalar: ${s.totals.tasks_done}`,
    s.totals.focus_min && `fokus: ${Math.round(s.totals.focus_min / 6) / 10} soat`,
    s.neglected.length && `e'tiborsiz: ${s.neglected.join(', ')}`,
  ].filter(Boolean);
  return [
    `<b>Haftalik review.</b> Hafta natijalari va keyingi hafta ustuvorliklari.${facts.length ? `\nBu hafta: ${facts.join('; ')}.` : ''}`,
    'Review ochish',
    '#/review/weekly',
  ];
}

const JOBS = { morning, evening, weekly: weeklyJob };

export default async function cron(req, res) {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    throw new HttpError(401, "Ruxsat yo'q");
  }
  const job = req.query.job;
  if (!Object.hasOwn(JOBS, job)) throw new HttpError(400, "Noma'lum job");
  const settings = await getSettings();
  if (settings.reminders_enabled !== true) {
    await logSkip(job, today(settings.timezone), 'reminders_disabled');
    return res.status(200).json({ ok: true, skipped: 'reminders_disabled' });
  }
  const day = today(settings.timezone);
  const msg = await JOBS[job](day);
  if (!msg) {
    await logSkip(job, day, 'already_done');
    return res.status(200).json({ ok: true, skipped: 'already_done' });
  }
  const r = await deliver(job, day, msg);
  res.status(200).json({ ok: true, sent: r.ok, ...(r.ok ? {} : { error: r.error }) });
}
