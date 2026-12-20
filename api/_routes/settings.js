import { HttpError, int } from '../_lib/http.js';
import { query } from '../_lib/db.js';

export async function getSettings() {
  const rows = await query('SELECT key, value FROM lifeos.settings');
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

// Foydalanuvchi o'zgartira oladigan sozlamalar va ularning chegaralari
const EDITABLE = {
  daily_capacity_min: (v) => int(v, 30, 16 * 60),
  small_capacity_min: (v) => int(v, 0, 8 * 60),
  max_mit: (v) => int(v, 1, 5),
  reminders_enabled: (v) => {
    if (typeof v !== 'boolean') throw new HttpError(400, "Qiymat true yoki false bo'lishi kerak");
    return v;
  },
};

export default async function settings(req, res) {
  if (req.method === 'GET') return res.status(200).json({ settings: await getSettings() });
  if (req.method === 'PATCH') {
    const body = req.body || {};
    const keys = Object.keys(body).filter((k) => k in EDITABLE);
    if (!keys.length) throw new HttpError(400, "O'zgartiriladigan sozlama berilmagan");
    for (const k of keys) {
      const value = EDITABLE[k](body[k]);
      await query(
        `INSERT INTO lifeos.settings (key, value) VALUES ($1, $2::jsonb)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
        [k, JSON.stringify(value)],
      );
    }
    return res.status(200).json({ settings: await getSettings() });
  }
  throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
}
