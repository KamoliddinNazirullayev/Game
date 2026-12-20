import { HttpError, text, int, isoDate } from '../_lib/http.js';
import { query, transaction } from '../_lib/db.js';
import { today, addDays } from '../_lib/time.js';
import { getSettings } from './settings.js';
import { TASK_SELECT } from './tasks.js';
import { dayTotals } from './time.js';

// Kunlik reja (Planning). Reja vazifalarning o'zini o'zgartirmaydi, faqat "bugun nima qilaman" degan tanlovni saqlaydi.
// Bitta istisno: rejaga qo'shilgan vazifaning muddati bo'lmasa yoki keyinroq bo'lsa, muddati shu kun bo'ladi,
// aks holda u Vazifalar > Bugun ro'yxatida ko'rinmay qoladi.

const OPEN = `t.status IN ('inbox','planned','in_progress')`;

async function ensurePlan(day) {
  await query('INSERT INTO lifeos.daily_plans (day) VALUES ($1) ON CONFLICT (day) DO NOTHING', [day]);
}

async function planItems(day) {
  return query(
    `SELECT * FROM (${TASK_SELECT}) t
     JOIN (SELECT task_id, is_mit, position, outcome FROM lifeos.daily_plan_items WHERE day = $1) i ON i.task_id = t.id
     ORDER BY i.is_mit DESC, i.position, t.priority, t.id`,
    [day],
  );
}

/** Rejaga qo'shish uchun takliflar: muddati o'tgan/bugungi, bajarilayotgan va kechagi rejadan qolganlar. */
async function candidates(day) {
  const rows = await query(
    `SELECT t.*, (t.id IN (SELECT task_id FROM lifeos.daily_plan_items WHERE day = $2)) AS carried
     FROM (${TASK_SELECT} AND ${OPEN}) t
     WHERE t.id NOT IN (SELECT task_id FROM lifeos.daily_plan_items WHERE day = $1)
       AND (t.status = 'in_progress' OR t.due_date <= $1 OR t.id IN (SELECT task_id FROM lifeos.daily_plan_items WHERE day = $2))
     ORDER BY t.priority, t.due_date NULLS LAST, t.id LIMIT 50`,
    [day, addDays(day, -1)],
  );
  return rows;
}

export async function getPlan(day) {
  const settings = await getSettings();
  const [plan] = await query('SELECT day, intention, planned_at, status FROM lifeos.daily_plans WHERE day = $1', [day]);
  const items = await planItems(day);
  const open = items.filter((t) => t.status !== 'done' && t.status !== 'cancelled');
  const capacity = Number(settings.daily_capacity_min) || 360;
  // Sig'im: rejadagi ochiq vazifalarning qolgan bahosi (baho - jami ishlangan vaqt, kamida 0)
  const remaining = open.reduce((s, t) => s + Math.max((t.estimate_min || 0) - (t.spent_min || 0), 0), 0);
  const planned = items.reduce((s, t) => s + (t.estimate_min || 0), 0);
  return {
    day,
    plan: plan || null,
    items,
    candidates: await candidates(day),
    totals: await dayTotals(day),
    capacity: {
      capacity_min: capacity,
      planned_min: planned,
      remaining_min: remaining,
      unestimated: open.filter((t) => !t.estimate_min).length,
      over: planned > capacity,
    },
    max_mit: Number(settings.max_mit) || 3,
  };
}

async function readDay(req, current) {
  const raw = req.body?.day ?? req.query.day;
  const day = isoDate(raw, { required: false }) || current;
  // Ertangi kunni oldindan rejalash mumkin, undan uzog'i esa Vazifalar > Kelgusi orqali
  if (day > addDays(current, 1)) throw new HttpError(400, 'Faqat bugun yoki ertaga uchun reja tuziladi');
  return day;
}

export default async function plan(req, res, [part, idPart]) {
  const settings = await getSettings();
  const current = today(settings.timezone);
  const day = await readDay(req, current);
  const body = req.body || {};

  if (!part) {
    if (req.method === 'GET') return res.status(200).json(await getPlan(day));
    if (req.method === 'PUT') {
      const intention = text(body.intention, { max: 300, required: false });
      await query(
        `INSERT INTO lifeos.daily_plans (day, intention, planned_at) VALUES ($1, $2, now())
         ON CONFLICT (day) DO UPDATE SET intention = EXCLUDED.intention, planned_at = COALESCE(lifeos.daily_plans.planned_at, now())`,
        [day, intention],
      );
      return res.status(200).json(await getPlan(day));
    }
    throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
  }

  if (part !== 'items') throw new HttpError(404, 'Topilmadi');
  const maxMit = Number(settings.max_mit) || 3;

  async function checkMit(exceptTaskId) {
    const [{ n }] = await query(
      'SELECT COUNT(*)::int AS n FROM lifeos.daily_plan_items WHERE day = $1 AND is_mit AND task_id <> $2',
      [day, exceptTaskId],
    );
    if (n >= maxMit) throw new HttpError(400, `Asosiy ishlar ko'pi bilan ${maxMit} ta. Avval bittasini oddiy ishga o'tkazing.`);
  }

  if (!idPart) {
    if (req.method !== 'POST') throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
    const taskId = int(body.task_id, 1, 1e9);
    const [task] = await query(`SELECT t.id, t.status, t.due_date FROM lifeos.tasks t WHERE t.id = $1 AND t.archived_at IS NULL AND ${OPEN}`, [taskId]);
    if (!task) throw new HttpError(400, 'Ochiq vazifa topilmadi');
    const isMit = Boolean(body.is_mit);
    if (isMit) await checkMit(taskId);
    await ensurePlan(day);
    const [{ pos }] = await query('SELECT COALESCE(MAX(position), -1)::int + 1 AS pos FROM lifeos.daily_plan_items WHERE day = $1', [day]);
    await transaction([
      [`INSERT INTO lifeos.daily_plan_items (day, task_id, is_mit, position) VALUES ($1, $2, $3, $4)
        ON CONFLICT (day, task_id) DO UPDATE SET is_mit = EXCLUDED.is_mit`, [day, taskId, isMit, pos]],
      [`UPDATE lifeos.tasks SET
          due_date = CASE WHEN due_date IS NULL OR due_date > $2 THEN $2::date ELSE due_date END,
          status = CASE WHEN status = 'inbox' THEN 'planned' ELSE status END,
          updated_at = now()
        WHERE id = $1`, [taskId, day]],
    ]);
    return res.status(201).json(await getPlan(day));
  }

  const taskId = int(idPart, 1, 1e9);
  const [item] = await query('SELECT task_id, is_mit FROM lifeos.daily_plan_items WHERE day = $1 AND task_id = $2', [day, taskId]);
  if (!item) throw new HttpError(404, 'Bu vazifa rejada yo\u2018q');
  if (req.method === 'PATCH') {
    if ('is_mit' in body) {
      if (body.is_mit) await checkMit(taskId);
      await query('UPDATE lifeos.daily_plan_items SET is_mit = $3 WHERE day = $1 AND task_id = $2', [day, taskId, Boolean(body.is_mit)]);
    }
    if ('position' in body) {
      await query('UPDATE lifeos.daily_plan_items SET position = $3 WHERE day = $1 AND task_id = $2', [day, taskId, int(body.position, 0, 1000)]);
    }
    return res.status(200).json(await getPlan(day));
  }
  if (req.method === 'DELETE') {
    // Faqat rejadan olinadi; vazifa o'zi o'zgarmaydi
    await query('DELETE FROM lifeos.daily_plan_items WHERE day = $1 AND task_id = $2', [day, taskId]);
    return res.status(200).json(await getPlan(day));
  }
  throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
}
