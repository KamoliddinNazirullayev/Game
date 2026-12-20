import { HttpError, text, int, isoDate, oneOf } from '../_lib/http.js';
import { query } from '../_lib/db.js';

const STATUSES = ['planned', 'active', 'on_hold', 'done', 'dropped'];

const SELECT = `
  SELECT p.id, p.area_id, a.key AS area_key, a.name AS area_name, p.goal_id, g.title AS goal_title,
    p.title, p.description, p.outcome, p.priority, p.review_date, p.status, p.start_date, p.target_date, p.completed_at, p.created_at,
    na.id AS next_task_id, na.title AS next_task_title, na.due_date AS next_task_due, na.status AS next_task_status,
    (SELECT COUNT(*)::int FROM lifeos.tasks t WHERE t.project_id = p.id AND t.archived_at IS NULL
      AND t.status IN ('inbox','planned','in_progress')) AS open_tasks,
    (p.status IN ('planned','active') AND na.id IS NULL) AS stalled
  FROM lifeos.projects p
  JOIN lifeos.life_areas a ON a.id = p.area_id
  LEFT JOIN lifeos.goals g ON g.id = p.goal_id
  -- Keyingi qadam: eng muhim ochiq vazifa (boshlangan, keyin ustuvorlik, keyin muddat)
  LEFT JOIN LATERAL (
    SELECT t.id, t.title, t.due_date, t.status FROM lifeos.tasks t
    WHERE t.project_id = p.id AND t.archived_at IS NULL AND t.status IN ('inbox','planned','in_progress')
    ORDER BY (t.status = 'in_progress') DESC, t.priority, t.due_date NULLS LAST, t.id LIMIT 1
  ) na ON true
  WHERE p.archived_at IS NULL`;

/** Loyihalar: status 'open' (rejada/faol/to'xtatilgan) yoki 'stalled' (keyingi qadami yo'q faol loyiha). */
export async function listProjects({ goalId, areaId, status } = {}) {
  const params = [];
  let where = '';
  if (goalId) { params.push(goalId); where += ` AND p.goal_id = $${params.length}`; }
  if (areaId) { params.push(areaId); where += ` AND p.area_id = $${params.length}`; }
  if (status === 'open') where += ` AND p.status IN ('planned','active','on_hold')`;
  if (status === 'stalled') where += ` AND p.status IN ('planned','active') AND na.id IS NULL`;
  return query(`${SELECT}${where} ORDER BY (p.status IN ('done','dropped')), p.priority, p.target_date NULLS LAST, p.id`, params);
}

async function getProject(id) {
  const [p] = await query(`${SELECT} AND p.id = $1`, [id]);
  if (!p) throw new HttpError(404, 'Loyiha topilmadi');
  return p;
}

async function readFields(body, current) {
  const has = (k) => !current || k in body;
  const f = {};
  if (has('goal_id')) {
    f.goal_id = body.goal_id ? int(body.goal_id, 1, 1e9) : null;
    if (f.goal_id) {
      const [g] = await query('SELECT id, area_id FROM lifeos.goals WHERE id = $1 AND archived_at IS NULL', [f.goal_id]);
      if (!g) throw new HttpError(400, 'Maqsad topilmadi');
      // Maqsadga bog'langan loyiha maqsadning yo'nalishini oladi, agar alohida berilmagan bo'lsa
      if (!body.area_id) f.area_id = g.area_id;
    }
  }
  if (has('area_id') && body.area_id) f.area_id = int(body.area_id, 1, 1e9);
  if (!current && !f.area_id) throw new HttpError(400, "Yo'nalish tanlanmagan");
  if (f.area_id) {
    const [a] = await query('SELECT id FROM lifeos.life_areas WHERE id = $1 AND archived_at IS NULL', [f.area_id]);
    if (!a) throw new HttpError(400, "Yo'nalish topilmadi");
  }
  if (has('title')) f.title = text(body.title, { max: 160 });
  if (has('description')) f.description = text(body.description, { max: 2000, required: false });
  if (has('outcome')) f.outcome = text(body.outcome, { max: 300, required: false });
  if (has('priority')) f.priority = body.priority === undefined ? 2 : int(body.priority, 1, 3);
  if (has('review_date')) f.review_date = isoDate(body.review_date, { required: false });
  if (has('status')) f.status = oneOf(body.status, STATUSES, current ? undefined : 'active');
  if (has('start_date')) f.start_date = isoDate(body.start_date, { required: false });
  if (has('target_date')) f.target_date = isoDate(body.target_date, { required: false });
  const start = f.start_date ?? current?.start_date, end = f.target_date ?? current?.target_date;
  if (start && end && end < start) throw new HttpError(400, "Muddat boshlanish sanasidan oldin bo'lolmaydi");
  return f;
}

export default async function projects(req, res, [idPart]) {
  if (!idPart) {
    if (req.method === 'GET') {
      const rows = await listProjects({
        goalId: req.query.goal_id ? int(req.query.goal_id, 1, 1e9) : undefined,
        areaId: req.query.area_id ? int(req.query.area_id, 1, 1e9) : undefined,
        status: req.query.status ? oneOf(req.query.status, ['open', 'stalled']) : undefined,
      });
      return res.status(200).json({ projects: rows });
    }
    if (req.method === 'POST') {
      const f = await readFields(req.body || {});
      const [row] = await query(
        `INSERT INTO lifeos.projects (area_id, goal_id, title, description, status, start_date, target_date, completed_at, outcome, priority, review_date)
         VALUES ($1,$2,$3,$4,$5,$6,$7, CASE WHEN $5 = 'done' THEN now() END, $8, $9, $10) RETURNING id`,
        [f.area_id, f.goal_id, f.title, f.description, f.status, f.start_date, f.target_date, f.outcome, f.priority, f.review_date],
      );
      return res.status(201).json({ project: await getProject(row.id) });
    }
    throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
  }

  const id = int(idPart, 1, 1e9);
  if (req.method === 'GET') return res.status(200).json({ project: await getProject(id) });
  if (req.method === 'PATCH') {
    const current = await getProject(id);
    const f = await readFields(req.body || {}, current);
    if ('status' in f) f.completed_at = f.status === 'done' ? (current.completed_at || new Date().toISOString()) : null;
    const keys = Object.keys(f);
    if (keys.length) {
      await query(`UPDATE lifeos.projects SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`, [id, ...keys.map((k) => f[k])]);
    }
    return res.status(200).json({ project: await getProject(id) });
  }
  if (req.method === 'DELETE') {
    await getProject(id);
    await query('UPDATE lifeos.projects SET archived_at = now() WHERE id = $1', [id]);
    return res.status(200).json({ ok: true });
  }
  throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
}
