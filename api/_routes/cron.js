import { HttpError } from '../_lib/http.js';
import { query } from '../_lib/db.js';
import { sendToOwner } from '../_lib/telegram.js';

// Eslatmalar kunlik reja va review ekranlari tayyor bo'lgach (6-bosqich) yoqiladi.
// Shu paytgacha `reminders_enabled` sozlamasi yo'q yoki false: cron hech narsa yubormaydi.
const MESSAGES = {
  morning: ['<b>Ertalabki reja.</b> Bugungi niyat va eng muhim vazifalarni belgilang.', 'Kunni rejalashtirish'],
  evening: ['<b>Kun yakuni.</b> Nima bajarildi, nima qoldi va nega? Energiya va kayfiyatni qayd qiling.', 'Kunni yakunlash'],
  weekly: ['<b>Haftalik review.</b> Hafta natijalari va keyingi hafta ustuvorliklari.', 'Review ochish'],
};

export default async function cron(req, res) {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    throw new HttpError(401, "Ruxsat yo'q");
  }
  const msg = MESSAGES[req.query.job];
  if (!msg) throw new HttpError(400, "Noma'lum job");
  const [row] = await query("SELECT value FROM lifeos.settings WHERE key = 'reminders_enabled'");
  if (row?.value !== true) return res.status(200).json({ ok: true, skipped: 'reminders_disabled' });
  await sendToOwner(...msg);
  res.status(200).json({ ok: true });
}
