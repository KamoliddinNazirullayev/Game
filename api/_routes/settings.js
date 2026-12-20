import { HttpError, int } from '../_lib/http.js';
import { query } from '../_lib/db.js';
import { deliver, recentNotifications } from '../_lib/notify.js';
import { today } from '../_lib/time.js';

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

/** Telegram holati: so'nggi yozuvlar, sinov xabari va foydalanuvchi tasdig'i. */
async function notifications(req, res, [id, action]) {
  if (!id) {
    if (req.method !== 'GET') throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
    return res.status(200).json({ log: await recentNotifications(20), bot_configured: Boolean(process.env.BOT_TOKEN && process.env.OWNER_ID) });
  }
  if (id === 'test') {
    if (req.method !== 'POST') throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
    const s = await getSettings();
    const r = await deliver('test', today(s.timezone), ['<b>Sinov xabari.</b> Bu xabar kelgan bo\u2018lsa, ilovada "Keldi" tugmasini bosing.', 'Life OS', '#/settings']);
    return res.status(200).json({ result: r, log: await recentNotifications(20) });
  }
  const n = int(id, 1, 1e9);
  if (action !== 'confirm' || req.method !== 'POST') throw new HttpError(404, 'Topilmadi');
  // Faqat Telegram qabul qilgan xabarni foydalanuvchi "keldi" deb tasdiqlay oladi
  const [row] = await query("UPDATE lifeos.notification_log SET status = 'confirmed', updated_at = now() WHERE id = $1 AND status = 'accepted' RETURNING id", [n]);
  if (!row) throw new HttpError(400, 'Bu xabar tasdiqlanmaydi');
  return res.status(200).json({ log: await recentNotifications(20) });
}

export default async function settings(req, res, parts = []) {
  if (parts[0] === 'notifications') return notifications(req, res, parts.slice(1));
  if (parts[0]) throw new HttpError(404, 'Topilmadi');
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
