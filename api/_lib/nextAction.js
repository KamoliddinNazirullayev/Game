// "Hozir nima qilish kerak?" — bitta tavsiya va uning sababi (v2.0, bo'lim 3).
// Qoidalar tartib bilan tekshiriladi; birinchisi mos kelgani tanlanadi. Ma'lumot yetmasa, buni ochiq aytadi.
import { query } from './db.js';
import { TASK_SELECT as ALL_TASKS } from '../_routes/tasks.js';
import { notClosed } from './closed.js';

const TASK_SELECT = `${ALL_TASKS} AND ${notClosed('t.space_id')}`;

const OPEN = `t.status IN ('inbox','planned','in_progress')`;

export const RULES = {
  in_progress: 'Boshlangan ishni tugatish: kontekstni almashtirish vaqtni yeydi.',
  mit: "Bugungi asosiy ishlardan birinchisi hali bajarilmagan.",
  overdue_high: "Muddati o'tgan va ustuvorligi yuqori.",
  due_today: 'Muddati bugun.',
  focus_project: "Faol fokus maqsadiga olib boradigan loyihaning keyingi qadami.",
};

/**
 * @param day   bugungi sana (YYYY-MM-DD)
 * @param items bugungi reja elementlari (getPlan'dagi planItems)
 * @param hour  foydalanuvchi vaqt zonasidagi soat (0-23)
 */
export async function recommend(day, items, hour) {
  const pick = (task, rule) => ({
    task: { id: task.id, title: task.title, goal_title: task.goal_title, project_title: task.project_title, estimate_min: task.estimate_min, kind: task.kind },
    rule,
    reason: RULES[rule],
    // Profil: ertalab eng samarali vaqt. Natija beradigan ishni ertalabga qo'yish tavsiya qilinadi.
    note: hour < 12 && task.kind !== 'maintenance' ? 'Ertalab — eng samarali vaqtingiz: chuqur ishni hozir qiling.' : null,
  });

  const [running] = await query(`${TASK_SELECT} AND t.status = 'in_progress' ORDER BY t.updated_at DESC LIMIT 1`);
  if (running) return pick(running, 'in_progress');

  const openMits = items.filter((t) => t.is_mit && ['inbox', 'planned', 'in_progress'].includes(t.status));
  // Natija beradigan ish qo'llab-quvvatlovchi ishdan oldin
  openMits.sort((a, b) => (a.kind === 'maintenance') - (b.kind === 'maintenance') || a.position - b.position);
  if (openMits.length) return pick(openMits[0], 'mit');

  const [overdue] = await query(`${TASK_SELECT} AND ${OPEN} AND t.priority = 1 AND t.due_date < $1 ORDER BY t.due_date, t.id LIMIT 1`, [day]);
  if (overdue) return pick(overdue, 'overdue_high');

  const [dueToday] = await query(`${TASK_SELECT} AND ${OPEN} AND t.due_date = $1 ORDER BY t.priority, (t.kind = 'maintenance'), t.id LIMIT 1`, [day]);
  if (dueToday) return pick(dueToday, 'due_today');

  const [focusNext] = await query(
    `${TASK_SELECT} AND ${OPEN} AND p.id IS NOT NULL AND p.status IN ('planned','active')
       AND EXISTS (SELECT 1 FROM lifeos.goals fg WHERE fg.id = p.goal_id AND fg.is_focus AND fg.archived_at IS NULL)
     ORDER BY (SELECT focus_order FROM lifeos.goals fg WHERE fg.id = p.goal_id), p.priority, (t.status = 'in_progress') DESC, t.priority, t.due_date NULLS LAST, t.id
     LIMIT 1`,
  );
  if (focusNext) return pick(focusNext, 'focus_project');

  const [{ focus }] = await query(`SELECT COUNT(*)::int AS focus FROM lifeos.goals g WHERE is_focus AND archived_at IS NULL AND ${notClosed('g.space_id')}`);
  const missing = [];
  if (!items.some((t) => t.is_mit)) missing.push('Bugungi rejada asosiy ish yo\u2018q');
  if (!focus) missing.push('Faol fokus maqsad tanlanmagan');
  else missing.push('Fokus maqsadlarning loyihalarida keyingi qadam yo\u2018q');
  return { task: null, rule: null, reason: "Aniqlab bo'lmadi: tavsiya berish uchun ma'lumot yetmaydi.", missing };
}
