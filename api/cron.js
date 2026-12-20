import { handle, HttpError } from './_lib/auth.js';
import { sql, ensureSchema } from './_lib/db.js';
import { AREAS, today, addDays } from './_lib/game.js';
import { getState } from './_lib/state.js';
import { sendToOwner, esc } from './_lib/telegram.js';

const icon = (k) => AREAS.find((a) => a.key === k)?.icon || '•';

const jobs = {
  async morning() {
    const s = await getState();
    const habits = s.habits.map((h) => `${icon(h.area)} ${esc(h.title)}${h.streak ? ` 🔥${h.streak}` : ''}`);
    const quests = s.quests.slice(0, 5).map((q) => `${icon(q.area)} ${esc(q.title)} (+${q.xp} XP)`);
    let text = `☀️ <b>Xayrli tong!</b> Level ${s.player.level} · 🪙 ${s.player.coins}\n`;
    if (habits.length) text += `\n<b>Bugungi odatlar:</b>\n${habits.join('\n')}\n`;
    if (quests.length) text += `\n<b>Ochiq kvestlar:</b>\n${quests.join('\n')}\n`;
    if (!habits.length && !quests.length) text += "\nHali odat yoki kvest yo'q. Birinchisini qo'shing.";
    await sendToOwner(text);
  },
  async evening() {
    const s = await getState();
    const todayXp = s.daily.filter((d) => d.day === s.today).reduce((a, d) => a + d.xp, 0);
    const left = s.habits.filter((h) => !h.done);
    let text = `🌙 <b>Kun yakuni.</b> Bugun: +${todayXp} XP\n`;
    if (left.length) text += `\nQolgan odatlar:\n${left.map((h) => `${icon(h.area)} ${esc(h.title)}`).join('\n')}\n`;
    if (!s.checkin) text += `\n🧠 Check-in qiling: kayfiyat va bitta xulosa (+15 XP).`;
    await sendToOwner(text, s.checkin ? "🎮 O'yinni ochish" : '🧠 Check-in qilish');
  },
  async weekly() {
    await ensureSchema();
    const day = today();
    const from = addDays(day, -6), prevFrom = addDays(day, -13);
    const rows = await sql`SELECT area, SUM(xp)::int AS xp, (day >= ${from}) AS cur FROM logs
      WHERE day >= ${prevFrom} AND area IS NOT NULL GROUP BY area, cur`;
    const cur = {}, prev = {};
    for (const r of rows) (r.cur ? cur : prev)[r.area] = r.xp;
    const total = Object.values(cur).reduce((a, b) => a + b, 0);
    const prevTotal = Object.values(prev).reduce((a, b) => a + b, 0);
    const diff = prevTotal ? Math.round(((total - prevTotal) / prevTotal) * 100) : null;
    const lines = AREAS.map((a) => `${a.icon} ${a.name}: ${cur[a.key] || 0} XP`).join('\n');
    const weakest = [...AREAS].sort((a, b) => (cur[a.key] || 0) - (cur[b.key] || 0))[0];
    const [{ n: checkins }] = await sql`SELECT COUNT(*)::int AS n FROM checkins WHERE day >= ${from}`;
    let text = `📊 <b>Haftalik hisobot</b>\nJami: ${total} XP${diff === null ? '' : ` (${diff >= 0 ? '+' : ''}${diff}% o'tgan haftaga nisbatan)`}\nCheck-in: ${checkins}/7\n\n${lines}\n\n`;
    text += `⚠️ Eng zaif soha: <b>${weakest.icon} ${weakest.name}</b>. Keyingi haftaga shu sohada bitta kvest qo'ying.\n`;
    text += `📏 Metrikalarni yangilashni unutmang (Sohalar bo'limi).`;
    await sendToOwner(text);
  },
};

export default handle(async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    throw new HttpError(401, "Ruxsat yo'q");
  }
  const fn = jobs[req.query.job];
  if (!fn) throw new HttpError(400, "Noma'lum job");
  await fn();
  res.status(200).json({ ok: true });
});
