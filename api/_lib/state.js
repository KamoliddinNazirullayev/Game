import { sql, ensureSchema } from './db.js';
import { AREAS, levelInfo, today, addDays, streak } from './game.js';

export async function getState() {
  await ensureSchema();
  const day = today();
  const since = addDays(day, -400);
  const [areaXp, totals, habits, habitLogs, quests, doneQuests, rewards, checkin, daily, metrics] = await Promise.all([
    sql`SELECT area, SUM(xp)::int AS xp FROM logs WHERE area IS NOT NULL GROUP BY area`,
    sql`SELECT COALESCE(SUM(xp),0)::int AS xp, COALESCE(SUM(coins),0)::int AS coins FROM logs`,
    sql`SELECT id, area, title, xp FROM habits WHERE active ORDER BY area, id`,
    sql`SELECT ref_id, to_char(day,'YYYY-MM-DD') AS day FROM logs WHERE kind='habit' AND day >= ${since}`,
    sql`SELECT id, area, title, xp FROM quests WHERE done_day IS NULL ORDER BY xp DESC, id`,
    sql`SELECT id, area, title, xp, to_char(done_day,'YYYY-MM-DD') AS day FROM quests WHERE done_day >= ${addDays(day, -7)} ORDER BY done_day DESC, id DESC`,
    sql`SELECT id, title, cost FROM rewards WHERE active ORDER BY cost`,
    sql`SELECT mood, note FROM checkins WHERE day = ${day}`,
    sql`SELECT to_char(day,'YYYY-MM-DD') AS day, area, SUM(xp)::int AS xp FROM logs WHERE day >= ${addDays(day, -90)} AND xp > 0 GROUP BY day, area`,
    sql`SELECT id, area, name, value::float AS value, to_char(day,'YYYY-MM-DD') AS day FROM metrics ORDER BY day DESC, id DESC LIMIT 200`,
  ]);

  const byHabit = {};
  for (const l of habitLogs) (byHabit[l.ref_id] ||= []).push(l.day);
  const xpMap = Object.fromEntries(areaXp.map((r) => [r.area, r.xp]));

  return {
    today: day,
    player: { ...levelInfo(totals[0].xp, 3), coins: totals[0].coins },
    areas: AREAS.map((a) => ({ ...a, ...levelInfo(xpMap[a.key] || 0) })),
    habits: habits.map((h) => ({
      ...h,
      done: (byHabit[h.id] || []).includes(day),
      streak: streak(byHabit[h.id] || [], day),
    })),
    quests,
    doneQuests,
    rewards,
    checkin: checkin[0] || null,
    daily,
    metrics,
  };
}
