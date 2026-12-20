import { HttpError } from '../_lib/http.js';
import { query } from '../_lib/db.js';
import { sendToOwner } from '../_lib/telegram.js';
import { today } from '../_lib/time.js';
import { getSettings } from './settings.js';
import { dayStats } from './reviews.js';
import { weekStats } from '../_lib/weekly.js';
import { weekStart } from '../_lib/habits.js';

// Vercel cron (UTC): 03:00 = 08:00 Toshkent (ertalab), 16:00 = 21:00 (kechqurun), yakshanba 15:00 = 20:00 (haftalik).
// Xabar faktlarga asoslanadi; reja tuzilgan yoki review yakunlangan bo'lsa, ortiqcha eslatma yuborilmaydi.

async function morning(day) {
  const [plan] = await query('SELECT planned_at FROM lifeos.daily_plans WHERE day = $1', [day]);
  if (plan?.planned_at) return null;
  const [{ due, overdue }] = await query(
    `SELECT COUNT(*) FILTER (WHERE due_date = $1)::int AS due, COUNT(*) FILTER (WHERE due_date < $1)::int AS overdue
     FROM lifeos.tasks WHERE archived_at IS NULL AND status IN ('inbox','planned','in_progress')`,
    [day],
  );
  const facts = [due && `bugun muddati kelgan: ${due}`, overdue && `muddati o'tgan: ${overdue}`].filter(Boolean);
  return [
    `<b>Ertalabki reja.</b> Bugungi niyat va 1–3 ta asosiy ishni belgilang.${facts.length ? `\nVazifalar: ${facts.join(', ')}.` : ''}`,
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
  if (settings.reminders_enabled !== true) return res.status(200).json({ ok: true, skipped: 'reminders_disabled' });
  const msg = await JOBS[job](today(settings.timezone));
  if (!msg) return res.status(200).json({ ok: true, skipped: 'already_done' });
  await sendToOwner(...msg);
  res.status(200).json({ ok: true, sent: true });
}
