// Bildirishnomalar jurnali (v2.0, bo'lim 13): "yuborildi" va "yetkazildi" farqlanadi.
// sent      — so'rov Telegram'ga jo'natildi, javob kutilmoqda
// accepted  — Telegram qabul qildi (message_id bor). Bu qurilmaga yetganini kafolatlamaydi.
// confirmed — foydalanuvchi xabar kelganini ilovada tasdiqladi (haqiqiy yetkazilish)
// failed    — Telegram rad etdi yoki tarmoq xatosi; skipped — kerak bo'lmagani uchun yuborilmadi
import { query } from './db.js';
import { sendToOwner } from './telegram.js';

export async function logSkip(job, day, detail) {
  await query("INSERT INTO lifeos.notification_log (job, day, status, detail) VALUES ($1, $2, 'skipped', $3)", [job, day, detail]);
}

/** Xabarni yuboradi va natijani jurnalga yozadi. Xato bo'lsa ham jurnalda qoladi. */
export async function deliver(job, day, [text, buttonText, path]) {
  const [row] = await query(
    "INSERT INTO lifeos.notification_log (job, day, status, detail) VALUES ($1, $2, 'sent', $3) RETURNING id",
    [job, day, text.replace(/<[^>]+>/g, '').slice(0, 500)],
  );
  try {
    const r = await sendToOwner(text, buttonText, path);
    if (r?.ok) {
      await query("UPDATE lifeos.notification_log SET status = 'accepted', telegram_message_id = $2, updated_at = now() WHERE id = $1", [row.id, r.result?.message_id ?? null]);
      return { id: row.id, ok: true };
    }
    await query("UPDATE lifeos.notification_log SET status = 'failed', error = $2, updated_at = now() WHERE id = $1", [row.id, r?.description || "Noma'lum javob"]);
    return { id: row.id, ok: false, error: r?.description };
  } catch (e) {
    await query("UPDATE lifeos.notification_log SET status = 'failed', error = $2, updated_at = now() WHERE id = $1", [row.id, String(e.message || e).slice(0, 500)]);
    return { id: row.id, ok: false, error: e.message };
  }
}

export async function recentNotifications(limit = 20) {
  return query(
    `SELECT id, job, day, status, detail, telegram_message_id, error, created_at, updated_at
     FROM lifeos.notification_log ORDER BY id DESC LIMIT $1`,
    [limit],
  );
}
