import { checkAuth, handle, HttpError } from './_lib/auth.js';
import { sql, ensureSchema } from './_lib/db.js';
import { AREA_KEYS, QUEST_XP, CHECKIN_XP, today } from './_lib/game.js';
import { getState } from './_lib/state.js';

const text = (v, max = 200) => {
  const s = String(v ?? '').trim().slice(0, max);
  if (!s) throw new HttpError(400, "Matn bo'sh");
  return s;
};
const area = (v) => {
  if (!AREA_KEYS.includes(v)) throw new HttpError(400, "Soha noto'g'ri");
  return v;
};
const int = (v, min, max) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, "Son noto'g'ri");
  return n;
};

const actions = {
  async add_habit(b) {
    await sql`INSERT INTO habits (area, title, xp) VALUES (${area(b.area)}, ${text(b.title)}, ${int(b.xp ?? 10, 1, 100)})`;
  },
  async archive_habit(b) {
    await sql`UPDATE habits SET active = FALSE WHERE id = ${int(b.id, 1, 1e9)}`;
  },
  async toggle_habit(b, day) {
    const id = int(b.id, 1, 1e9);
    const del = await sql`DELETE FROM logs WHERE kind='habit' AND ref_id=${id} AND day=${day} RETURNING id`;
    if (del.length) return;
    const [h] = await sql`SELECT area, xp FROM habits WHERE id=${id} AND active`;
    if (!h) throw new HttpError(404, 'Odat topilmadi');
    await sql`INSERT INTO logs (kind, ref_id, area, xp, coins, day) VALUES ('habit', ${id}, ${h.area}, ${h.xp}, ${h.xp}, ${day})
              ON CONFLICT DO NOTHING`;
  },
  async add_quest(b) {
    const xp = QUEST_XP[int(b.difficulty ?? 1, 1, 4)];
    await sql`INSERT INTO quests (area, title, xp) VALUES (${area(b.area)}, ${text(b.title)}, ${xp})`;
  },
  async complete_quest(b, day) {
    const [q] = await sql`UPDATE quests SET done_day=${day} WHERE id=${int(b.id, 1, 1e9)} AND done_day IS NULL RETURNING id, area, xp`;
    if (!q) return;
    await sql`INSERT INTO logs (kind, ref_id, area, xp, coins, day) VALUES ('quest', ${q.id}, ${q.area}, ${q.xp}, ${q.xp}, ${day})`;
  },
  async delete_quest(b) {
    await sql`DELETE FROM quests WHERE id=${int(b.id, 1, 1e9)} AND done_day IS NULL`;
  },
  async add_reward(b) {
    await sql`INSERT INTO rewards (title, cost) VALUES (${text(b.title)}, ${int(b.cost, 1, 100000)})`;
  },
  async delete_reward(b) {
    await sql`UPDATE rewards SET active=FALSE WHERE id=${int(b.id, 1, 1e9)}`;
  },
  async redeem(b, day) {
    const [r] = await sql`SELECT id, title, cost FROM rewards WHERE id=${int(b.id, 1, 1e9)} AND active`;
    if (!r) throw new HttpError(404, 'Mukofot topilmadi');
    const [{ coins }] = await sql`SELECT COALESCE(SUM(coins),0)::int AS coins FROM logs`;
    if (coins < r.cost) throw new HttpError(400, 'Tanga yetarli emas');
    await sql`INSERT INTO logs (kind, ref_id, coins, day, note) VALUES ('reward', ${r.id}, ${-r.cost}, ${day}, ${r.title})`;
  },
  async checkin(b, day) {
    const mood = int(b.mood, 1, 5);
    const note = String(b.note ?? '').trim().slice(0, 2000);
    const [row] = await sql`INSERT INTO checkins (day, mood, note) VALUES (${day}, ${mood}, ${note})
      ON CONFLICT (day) DO UPDATE SET mood=EXCLUDED.mood, note=EXCLUDED.note RETURNING (xmax = 0) AS inserted`;
    if (row.inserted) {
      await sql`INSERT INTO logs (kind, area, xp, coins, day) VALUES ('checkin', 'fikrlash', ${CHECKIN_XP}, ${CHECKIN_XP}, ${day})`;
    }
  },
  async add_metric(b, day) {
    const value = Number(b.value);
    if (!Number.isFinite(value)) throw new HttpError(400, "Qiymat noto'g'ri");
    await sql`INSERT INTO metrics (area, name, value, day) VALUES (${area(b.area)}, ${text(b.name, 60)}, ${value}, ${day})`;
  },
};

export default handle(async (req, res) => {
  if (req.method !== 'POST') throw new HttpError(405, 'POST kerak');
  checkAuth(req);
  await ensureSchema();
  const body = req.body || {};
  const fn = actions[body.type];
  if (!fn) throw new HttpError(400, "Noma'lum amal");
  await fn(body, today());
  res.status(200).json(await getState());
});
