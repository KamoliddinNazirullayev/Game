import { HttpError, int, isoDate, oneOf } from '../_lib/http.js';
import { query } from '../_lib/db.js';
import { today, addDays } from '../_lib/time.js';
import { getSettings } from './settings.js';

// Namoz: faqat besh farz vaqt. Qarz = boshlang'ich qarz + o'qilmagan deb belgilangan − o'qilgan qazo.
// Belgilanmagan kun o'zidan qarzga aylanmaydi: u "belgilanmagan" bo'lib turadi.
export const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
const STATUS = ['prayed', 'missed'];
const UNMARKED_WINDOW = 30;

const daysBetween = (a, b) => Math.max(0, Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5));

function addYears(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y + n, m - 1, d));
  return t.toISOString().slice(0, 10);
}

async function prayerSpace() {
  const [s] = await query("SELECT id, settings FROM lifeos.spaces WHERE kind = 'prayer' AND archived_at IS NULL ORDER BY id LIMIT 1");
  return s || null;
}

/** Sozlamadan: qaysi vaqtlar, kuzatish boshlangan sana va boshlang'ich qarz (hisoblangan yoki qo'lda yozilgan). */
export function prayerSetup(settings = {}, day) {
  const list = PRAYERS;
  const trackFrom = /^\d{4}-\d{2}-\d{2}$/.test(settings.track_from || '') ? settings.track_from : null;
  const birth = /^\d{4}-\d{2}-\d{2}$/.test(settings.birth || '') ? settings.birth : null;
  const startAge = Number(settings.start_age) > 0 ? Number(settings.start_age) : 12;
  const from = birth ? addYears(birth, startAge) : null;
  const computed = from && trackFrom ? daysBetween(from, trackFrom) : null;
  const base = {};
  for (const p of list) {
    const manual = settings[`base_${p}`];
    base[p] = typeof manual === 'number' && manual >= 0 ? manual : computed;
  }
  return { list, trackFrom, birth, startAge, from, computed, base, ready: !!trackFrom && list.every((p) => base[p] !== null), day };
}

export async function prayerState(day) {
  const space = await prayerSpace();
  if (!space) return null;
  const st = prayerSetup(space.settings || {}, day);
  const since = st.trackFrom || day;
  const missedRows = await query(
    "SELECT prayer, COUNT(*)::int AS n FROM lifeos.prayer_log WHERE status = 'missed' AND day >= $1 GROUP BY prayer", [since]);
  const madeRows = await query('SELECT prayer, SUM(n)::int AS n FROM lifeos.prayer_qaza GROUP BY prayer');
  const recent = await query(
    "SELECT to_char(day, 'YYYY-MM-DD') AS day, prayer, status FROM lifeos.prayer_log WHERE day >= $1 AND day <= $2",
    [addDays(day, -UNMARKED_WINDOW), day]);
  const missed = Object.fromEntries(missedRows.map((r) => [r.prayer, r.n]));
  const made = Object.fromEntries(madeRows.map((r) => [r.prayer, r.n]));
  const log = {};
  for (const r of recent) (log[r.day] ||= {})[r.prayer] = r.status;

  const rows = st.list.map((p) => {
    const base = st.base[p] || 0;
    const total = base + (missed[p] || 0);
    return { prayer: p, base, missed: missed[p] || 0, made: made[p] || 0, left: Math.max(0, total - (made[p] || 0)), total };
  });
  // Belgilanmagan o'tgan kunlar (kuzatish boshlangandan, oxirgi 30 kun)
  const unmarked = [];
  if (st.trackFrom) {
    const start = st.trackFrom > addDays(day, -UNMARKED_WINDOW) ? st.trackFrom : addDays(day, -UNMARKED_WINDOW);
    for (let d = addDays(day, -1); d >= start; d = addDays(d, -1)) {
      const open = st.list.filter((p) => !log[d]?.[p]);
      if (open.length) unmarked.push({ day: d, open });
    }
  }
  // Sur'at: oxirgi 14 kunda o'qilgan qazolar
  const [{ n: last14 }] = await query('SELECT COALESCE(SUM(n), 0)::int AS n FROM lifeos.prayer_qaza WHERE day > $1', [addDays(day, -14)]);
  const left = rows.reduce((a, r) => a + r.left, 0);
  const madeTotal = rows.reduce((a, r) => a + r.made, 0);
  const perDay = last14 / 14;
  const pace = madeTotal >= 5 && perDay > 0 ? { per_day: Math.round(perDay * 10) / 10, finish: addDays(day, Math.ceil(left / perDay)) } : null;
  return {
    space_id: space.id, settings: space.settings || {}, setup: st, today: day,
    rows, left, made: madeTotal, total: rows.reduce((a, r) => a + r.total, 0),
    log, today_log: log[day] || {}, unmarked, pace,
  };
}

export default async function prayer(req, res, [action]) {
  const settings = await getSettings();
  const day = today(settings.timezone);
  const body = req.body || {};
  if (!action && req.method === 'GET') {
    const s = await prayerState(day);
    if (!s) throw new HttpError(404, "Namoz bo'limi topilmadi");
    return res.status(200).json(s);
  }
  if (req.method !== 'POST' && req.method !== 'DELETE') throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
  if (action === 'log') {
    // Bitta vaqt: o'qildi / o'qilmadi / belgisiz (null)
    const d = isoDate(body.day, { required: false }) || day;
    if (d > day) throw new HttpError(400, "Kelajak kunni belgilab bo'lmaydi");
    const p = oneOf(body.prayer, PRAYERS);
    if (body.status === null || body.status === '') await query('DELETE FROM lifeos.prayer_log WHERE day = $1 AND prayer = $2', [d, p]);
    else {
      const st = oneOf(body.status, STATUS);
      await query(
        `INSERT INTO lifeos.prayer_log (day, prayer, status) VALUES ($1, $2, $3)
         ON CONFLICT (day, prayer) DO UPDATE SET status = EXCLUDED.status, updated_at = now()`, [d, p, st]);
    }
    return res.status(200).json(await prayerState(day));
  }
  if (action === 'day') {
    // O'tgan kunning belgilanmagan vaqtlarini bir bosishda yopish
    const d = isoDate(body.day);
    if (d >= day) throw new HttpError(400, "Faqat o'tgan kun");
    const st = oneOf(body.status, STATUS);
    const s = await prayerState(day);
    for (const p of s.setup.list) {
      await query('INSERT INTO lifeos.prayer_log (day, prayer, status) VALUES ($1, $2, $3) ON CONFLICT (day, prayer) DO NOTHING', [d, p, st]);
    }
    return res.status(200).json(await prayerState(day));
  }
  if (action === 'qaza') {
    const p = oneOf(body.prayer ?? req.query.prayer, PRAYERS);
    if (req.method === 'DELETE') {
      // Bekor qilish: shu vaqtning oxirgi qazosi
      await query('DELETE FROM lifeos.prayer_qaza WHERE id = (SELECT id FROM lifeos.prayer_qaza WHERE prayer = $1 ORDER BY id DESC LIMIT 1)', [p]);
    } else {
      await query('INSERT INTO lifeos.prayer_qaza (prayer, n, day) VALUES ($1, $2, $3)', [p, body.n ? int(body.n, 1, 1000) : 1, day]);
    }
    return res.status(200).json(await prayerState(day));
  }
  throw new HttpError(404, 'Topilmadi');
}
