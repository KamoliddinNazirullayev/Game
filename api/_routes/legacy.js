import { HttpError } from '../_lib/http.js';
import { query, transaction } from '../_lib/db.js';

// Eski "Hayot o'yini" (public.*) ma'lumotlarini Life OS'ga ko'chirish.
// Ko'chiriladi: odatlar va ularning tarixi, metrikalar, kayfiyat check-in'lari, kvestlar (vazifa sifatida).
// Ko'chirilmaydi: XP, tangalar, mukofotlar. Eski jadvallar o'zgartirilmaydi.
// Qayta ishga tushirish xavfsiz: har yozuvda legacy_ref bor, takrorlar o'tkazib yuboriladi.

const AREA_MAP = `(VALUES ('ish','business'),('moliya','finance'),('sport','health'),('oqish','learning'),
  ('hayot','personal'),('fikrlash','mindset'),('muhit','environment')) AS m(old, new)`;
const TZ = 'Asia/Tashkent';

async function legacyTables() {
  const [row] = await query(`SELECT
    to_regclass('public.habits') IS NOT NULL AS habits,
    to_regclass('public.logs') IS NOT NULL AS logs,
    to_regclass('public.metrics') IS NOT NULL AS metrics,
    to_regclass('public.checkins') IS NOT NULL AS checkins,
    to_regclass('public.quests') IS NOT NULL AS quests`);
  return row;
}

export async function legacyStatus() {
  const t = await legacyTables();
  const count = async (ok, sql) => (ok ? (await query(sql))[0].n : 0);
  const counts = {
    habits: await count(t.habits, 'SELECT COUNT(*)::int AS n FROM public.habits'),
    habit_logs: await count(t.habits && t.logs, "SELECT COUNT(*)::int AS n FROM public.logs WHERE kind = 'habit'"),
    metric_values: await count(t.metrics, 'SELECT COUNT(*)::int AS n FROM public.metrics'),
    checkins: await count(t.checkins, 'SELECT COUNT(*)::int AS n FROM public.checkins'),
    quests: await count(t.quests, 'SELECT COUNT(*)::int AS n FROM public.quests'),
  };
  const [imported] = await query("SELECT value FROM lifeos.settings WHERE key = 'legacy_imported_at'");
  return {
    available: Object.values(counts).some((n) => n > 0),
    counts,
    imported_at: imported?.value ?? null,
  };
}

export async function importLegacy() {
  const t = await legacyTables();
  const steps = [];

  if (t.habits) {
    steps.push([`INSERT INTO lifeos.habits (area_id, name, frequency_type, started_on, legacy_ref, archived_at, created_at)
      SELECT a.id, h.title, 'daily', (h.created_at AT TIME ZONE '${TZ}')::date, 'habit:' || h.id,
        CASE WHEN h.active THEN NULL ELSE now() END, h.created_at
      FROM public.habits h JOIN ${AREA_MAP} ON m.old = h.area JOIN lifeos.life_areas a ON a.key = m.new
      ON CONFLICT (legacy_ref) DO NOTHING`]);
    if (t.logs) {
      steps.push([`INSERT INTO lifeos.habit_logs (habit_id, day, status, logged_at)
        SELECT h.id, l.day, 'done', l.created_at
        FROM public.logs l JOIN lifeos.habits h ON h.legacy_ref = 'habit:' || l.ref_id
        WHERE l.kind = 'habit'
        ON CONFLICT DO NOTHING`]);
      // Eski loglar odat yaratilishidan oldin bo'lishi mumkin: boshlanish sanasi birinchi logdan kech bo'lmasin
      steps.push([`UPDATE lifeos.habits h SET started_on = sub.first_day
        FROM (SELECT habit_id, MIN(day) AS first_day FROM lifeos.habit_logs GROUP BY habit_id) sub
        WHERE sub.habit_id = h.id AND h.legacy_ref IS NOT NULL AND sub.first_day < h.started_on`]);
    }
  }

  if (t.metrics) {
    // Eski tizimda birlik saqlanmagan: unit bo'sh qoladi, foydalanuvchi o'zi to'ldiradi (qoida 8).
    steps.push([`INSERT INTO lifeos.metrics (area_id, name, legacy_ref, created_at)
      SELECT a.id, x.name, 'metric:' || x.area || ':' || x.name, x.first_at
      FROM (SELECT area, name, MIN(created_at) AS first_at FROM public.metrics GROUP BY area, name) x
      JOIN ${AREA_MAP} ON m.old = x.area JOIN lifeos.life_areas a ON a.key = m.new
      ON CONFLICT (legacy_ref) DO NOTHING`]);
    steps.push([`INSERT INTO lifeos.metric_values (metric_id, measured_on, value, source, legacy_ref, created_at)
      SELECT lm.id, o.day, o.value, 'import', 'metric_value:' || o.id, o.created_at
      FROM public.metrics o JOIN lifeos.metrics lm ON lm.legacy_ref = 'metric:' || o.area || ':' || o.name
      ON CONFLICT (legacy_ref) DO NOTHING`]);
  }

  if (t.checkins) {
    // Eski kayfiyat 1-5 shkalada edi; yangi 1-10 shkalaga o'girilmaydi, alohida maydonda saqlanadi.
    steps.push([`INSERT INTO lifeos.reviews (type, period_start, period_end, answers, summary, completed_at, created_at)
      SELECT 'daily', c.day, c.day, jsonb_build_object('legacy_mood_1_5', c.mood, 'source', 'hayot-oyini'),
        NULLIF(c.note, ''), c.created_at, c.created_at
      FROM public.checkins c
      ON CONFLICT (type, period_start) DO NOTHING`]);
  }

  if (t.quests) {
    steps.push([`INSERT INTO lifeos.tasks (area_id, title, status, completed_at, legacy_ref, created_at, updated_at)
      SELECT a.id, q.title,
        CASE WHEN q.done_day IS NULL THEN 'inbox' ELSE 'done' END,
        CASE WHEN q.done_day IS NULL THEN NULL ELSE (q.done_day + time '12:00') AT TIME ZONE '${TZ}' END,
        'quest:' || q.id, q.created_at, now()
      FROM public.quests q JOIN ${AREA_MAP} ON m.old = q.area JOIN lifeos.life_areas a ON a.key = m.new
      ON CONFLICT (legacy_ref) DO NOTHING`]);
  }

  steps.push([`INSERT INTO lifeos.settings (key, value) VALUES ('legacy_imported_at', to_jsonb(now()))
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`]);
  await transaction(steps);
  return legacyStatus();
}

export default async function legacy(req, res) {
  if (req.method === 'GET') return res.status(200).json(await legacyStatus());
  if (req.method === 'POST') return res.status(200).json(await importLegacy());
  throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
}
