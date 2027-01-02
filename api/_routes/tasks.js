import { HttpError, text, int, isoDate, oneOf } from '../_lib/http.js';
import { query } from '../_lib/db.js';
import { today } from '../_lib/time.js';
import { getSettings } from './settings.js';
import { notClosed } from '../_lib/closed.js';

const STATUSES = ['inbox', 'planned', 'in_progress', 'done', 'cancelled'];
const VIEWS = ['inbox', 'today', 'upcoming', 'done', 'open', 'overdue', 'attention'];
// Shu sondan ko'p ko'chirilgan vazifa qayta ko'rib chiqishga belgilanadi
export const POSTPONE_FLAG = 3;
export const KINDS = ['outcome', 'maintenance'];

export const TASK_SELECT = `
  SELECT t.id, t.title, t.description, t.priority, t.due_date, t.estimate_min, t.status, t.kind, t.completed_at, t.created_at,
    t.postponed_count, t.last_postponed_at, t.space_id, sp.key AS space_key, sp.name AS space_name, sp.color AS space_color, sp.icon AS space_icon, t.item_id, t.client_id, cl.name AS client_name,
    t.area_id, a.key AS area_key, a.name AS area_name,
    t.goal_id, g.title AS goal_title, g.is_focus AS goal_is_focus, t.project_id, p.title AS project_title, p.outcome AS project_outcome,
    (SELECT COALESCE(SUM(minutes), 0)::int FROM lifeos.time_entries e WHERE e.task_id = t.id) AS spent_min
  FROM lifeos.tasks t
  LEFT JOIN lifeos.life_areas a ON a.id = t.area_id
  LEFT JOIN lifeos.goals g ON g.id = t.goal_id
  LEFT JOIN lifeos.projects p ON p.id = t.project_id
  LEFT JOIN lifeos.spaces sp ON sp.id = t.space_id
  LEFT JOIN lifeos.clients cl ON cl.id = t.client_id
  WHERE t.archived_at IS NULL`;

const OPEN = `t.status IN ('inbox','planned','in_progress')`;

export async function listTasks({ view = 'open', day, areaId, goalId, projectId, spaceId, itemId, clientId, q }) {
  const params = [];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  let where = '';
  let order = 't.priority, t.due_date NULLS LAST, t.id';
  let limit = 300;
  if (view === 'inbox') { where += ` AND t.status = 'inbox'`; order = 't.created_at DESC, t.id DESC'; }
  if (view === 'today') where += ` AND ${OPEN} AND (t.status = 'in_progress' OR t.due_date <= ${add(day)})`;
  if (view === 'upcoming') { where += ` AND ${OPEN} AND t.due_date > ${add(day)}`; order = 't.due_date, t.priority, t.id'; }
  if (view === 'done') { where += ` AND t.status = 'done'`; order = 't.completed_at DESC NULLS LAST, t.id DESC'; limit = 100; }
  if (view === 'open') where += ` AND ${OPEN}`;
  if (view === 'overdue') { where += ` AND ${OPEN} AND t.due_date < ${add(day)}`; order = 't.due_date, t.priority, t.id'; }
  if (view === 'attention') { where += ` AND ${OPEN} AND t.postponed_count >= ${POSTPONE_FLAG}`; order = 't.postponed_count DESC, t.id'; }
  if (areaId) where += ` AND t.area_id = ${add(areaId)}`;
  if (goalId) where += ` AND t.goal_id = ${add(goalId)}`;
  if (projectId) where += ` AND t.project_id = ${add(projectId)}`;
  if (spaceId === 'none') where += ' AND t.space_id IS NULL';
  else if (spaceId) where += ` AND t.space_id = ${add(spaceId)}`;
  if (itemId === 'none') where += ' AND t.item_id IS NULL';
  else if (itemId) where += ` AND t.item_id = ${add(itemId)}`;
  if (clientId === 'none') where += ' AND t.client_id IS NULL';
  else if (clientId) where += ` AND t.client_id = ${add(clientId)}`;
  // Yopilgan loyiha ishlari faqat o'sha loyihaning (yoki maqsad/loyihaning) o'zida ko'rinadi
  if (view !== 'done' && !spaceId && !clientId && !itemId && !goalId && !projectId) where += ` AND ${notClosed('t.space_id')}`;
  if (q) {
    const p = add(`%${q}%`);
    where += ` AND (t.title ILIKE ${p} OR t.description ILIKE ${p})`;
  }
  return query(`${TASK_SELECT}${where} ORDER BY ${order} LIMIT ${limit}`, params);
}

export async function getTask(id) {
  const [t] = await query(`${TASK_SELECT} AND t.id = $1`, [id]);
  if (!t) throw new HttpError(404, 'Vazifa topilmadi');
  return t;
}

async function readFields(body, current) {
  const has = (k) => !current || k in body;
  const f = {};
  let project = null;
  let goal = null;
  if (has('title')) f.title = text(body.title, { max: 200 });
  if (has('description')) f.description = text(body.description, { max: 4000, required: false });
  if (has('priority')) f.priority = body.priority === undefined ? 2 : int(body.priority, 1, 3);
  if (has('due_date')) f.due_date = isoDate(body.due_date, { required: false });
  if (has('kind')) f.kind = oneOf(body.kind, KINDS, current ? undefined : 'outcome');
  if (has('estimate_min')) f.estimate_min = body.estimate_min ? int(body.estimate_min, 1, 24 * 60) : null;
  if (has('project_id')) {
    f.project_id = body.project_id ? int(body.project_id, 1, 1e9) : null;
    if (f.project_id) {
      [project] = await query('SELECT id, area_id, goal_id FROM lifeos.projects WHERE id = $1 AND archived_at IS NULL', [f.project_id]);
      if (!project) throw new HttpError(400, 'Loyiha topilmadi');
    }
  }
  if (has('goal_id')) {
    f.goal_id = body.goal_id ? int(body.goal_id, 1, 1e9) : null;
    if (f.goal_id) {
      [goal] = await query('SELECT id, area_id FROM lifeos.goals WHERE id = $1 AND archived_at IS NULL', [f.goal_id]);
      if (!goal) throw new HttpError(400, 'Maqsad topilmadi');
    }
  }
  if (has('area_id')) {
    f.area_id = body.area_id ? int(body.area_id, 1, 1e9) : null;
    if (f.area_id) {
      const [a] = await query('SELECT id FROM lifeos.life_areas WHERE id = $1 AND archived_at IS NULL', [f.area_id]);
      if (!a) throw new HttpError(400, "Yo'nalish topilmadi");
    }
  }
  // Bog'liqlikdan meros: loyiha -> maqsad va yo'nalish, maqsad -> yo'nalish (agar aniq berilmagan bo'lsa)
  if (project) {
    if (!body.goal_id && project.goal_id) f.goal_id = project.goal_id;
    if (!body.area_id) f.area_id = project.area_id;
  } else if (goal && !body.area_id) {
    f.area_id = goal.area_id;
  }
  if (has('space_id')) {
    f.space_id = body.space_id ? int(body.space_id, 1, 1e9) : null;
    if (f.space_id) {
      const [sp] = await query('SELECT id FROM lifeos.spaces WHERE id = $1', [f.space_id]);
      if (!sp) throw new HttpError(400, "Bo'lim topilmadi");
    }
  }
  if (has('item_id')) f.item_id = body.item_id ? int(body.item_id, 1, 1e9) : null;
  if (has('client_id')) {
    f.client_id = body.client_id ? int(body.client_id, 1, 1e9) : null;
    if (f.client_id) {
      const [c] = await query('SELECT space_id FROM lifeos.clients WHERE id = $1', [f.client_id]);
      if (!c) throw new HttpError(400, 'Loyiha topilmadi');
      if (!f.space_id) f.space_id = c.space_id;
    }
  }
  if ('status' in body) f.status = oneOf(body.status, STATUSES);
  return f;
}

export default async function tasks(req, res, [idPart]) {
  const settings = await getSettings();
  const day = today(settings.timezone);

  if (!idPart) {
    if (req.method === 'GET') {
      const view = req.query.view ? oneOf(req.query.view, VIEWS) : 'open';
      const rows = await listTasks({
        view,
        day,
        areaId: req.query.area_id ? int(req.query.area_id, 1, 1e9) : undefined,
        goalId: req.query.goal_id ? int(req.query.goal_id, 1, 1e9) : undefined,
        projectId: req.query.project_id ? int(req.query.project_id, 1, 1e9) : undefined,
        spaceId: req.query.space_id === 'none' ? 'none' : req.query.space_id ? int(req.query.space_id, 1, 1e9) : undefined,
        itemId: req.query.item_id === 'none' ? 'none' : req.query.item_id ? int(req.query.item_id, 1, 1e9) : undefined,
        clientId: req.query.client_id === 'none' ? 'none' : req.query.client_id ? int(req.query.client_id, 1, 1e9) : undefined,
        q: req.query.q ? String(req.query.q).trim().slice(0, 100) : undefined,
      });
      return res.status(200).json({ tasks: rows, today: day });
    }
    if (req.method === 'POST') {
      const f = await readFields(req.body || {});
      // Muddat berilgan vazifa rejalashtirilgan, aks holda inbox'ga tushadi
      const status = f.status || (f.due_date ? 'planned' : 'inbox');
      const [row] = await query(
        `INSERT INTO lifeos.tasks (title, description, priority, due_date, estimate_min, area_id, goal_id, project_id, status, completed_at, kind, space_id, item_id, client_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, CASE WHEN $9 = 'done' THEN now() END, $10, $11, $12, $13) RETURNING id`,
        [f.title, f.description, f.priority, f.due_date, f.estimate_min, f.area_id, f.goal_id, f.project_id, status, f.kind, f.space_id, f.item_id, f.client_id],
      );
      return res.status(201).json({ task: await getTask(row.id) });
    }
    throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
  }

  const id = int(idPart, 1, 1e9);
  if (req.method === 'GET') {
    const task = await getTask(id);
    const entries = await query(
      'SELECT id, minutes, day, kind, note, started_at, ended_at FROM lifeos.time_entries WHERE task_id = $1 ORDER BY day DESC, id DESC',
      [id],
    );
    return res.status(200).json({ task, time_entries: entries });
  }
  if (req.method === 'PATCH') {
    const current = await getTask(id);
    const f = await readFields(req.body || {}, current);
    if ('status' in f) f.completed_at = f.status === 'done' ? (current.completed_at || new Date().toISOString()) : null;
    // Inbox'dagi vazifaga muddat qo'yilsa, u rejalashtirilgan bo'ladi; muddat olib tashlansa, inbox'ga qaytmaydi
    if (!('status' in f) && current.status === 'inbox' && f.due_date) f.status = 'planned';
    // Ko'chirish: ochiq vazifaning belgilangan muddati keyinroqqa surilsa yoki olib tashlansa (bekor qilish emas)
    const OPEN_STATUSES = ['inbox', 'planned', 'in_progress'];
    const postponed = 'due_date' in f && Boolean(current.due_date) && OPEN_STATUSES.includes(current.status)
      && OPEN_STATUSES.includes(f.status ?? current.status) && (f.due_date === null || f.due_date > current.due_date);
    const keys = Object.keys(f);
    if (keys.length) {
      const extra = postponed ? ', postponed_count = postponed_count + 1, last_postponed_at = now()' : '';
      await query(
        `UPDATE lifeos.tasks SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')}${extra}, updated_at = now() WHERE id = $1`,
        [id, ...keys.map((k) => f[k])],
      );
    }
    return res.status(200).json({ task: await getTask(id) });
  }
  if (req.method === 'DELETE') {
    await getTask(id);
    await query('UPDATE lifeos.tasks SET archived_at = now(), updated_at = now() WHERE id = $1', [id]);
    return res.status(200).json({ ok: true });
  }
  throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
}
