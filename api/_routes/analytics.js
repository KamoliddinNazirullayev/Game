import { HttpError, int } from '../_lib/http.js';
import { today } from '../_lib/time.js';
import { analytics } from '../_lib/analytics.js';
import { getSettings } from './settings.js';
import { dayStats } from './reviews.js';

export default async function analyticsRoute(req, res, [part]) {
  if (part) throw new HttpError(404, 'Topilmadi');
  if (req.method !== 'GET') throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
  const settings = await getSettings();
  const day = today(settings.timezone);
  const weeks = req.query.weeks ? int(req.query.weeks, 4, 26) : 8;
  const [data, todayStats] = await Promise.all([analytics(day, settings.timezone, weeks), dayStats(day)]);
  res.status(200).json({ ...data, today_stats: todayStats });
}
