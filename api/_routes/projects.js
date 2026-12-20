import { HttpError, text, int, isoDate, oneOf } from '../_lib/http.js';
import { query } from '../_lib/db.js';

const STATUSES = ['planned', 'active', 'on_hold', 'done', 'dropped'];

const SELECT = `
  SELECT p.id, p.area_id, a.key AS area_key, a.name AS area_name, p.goal_id, g.title AS goal_title,
    p.title, p.description, p.status, p.start_date, p.target_date, p.completed_at, p.created_at
  FROM lifeos.projects p
  JOIN lifeos.life_areas a ON a.id = p.area_id
  LEFT JOIN lifeos.goals g ON g.id = p.goal_id
  WHERE p.archived_at IS NULL`;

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
      const params = [];
      let where = '';
      if (req.query.goal_id) { params.push(int(req.query.goal_id, 1, 1e9)); where += ` AND p.goal_id = $${params.length}`; }
      if (req.query.area_id) { params.push(int(req.query.area_id, 1, 1e9)); where += ` AND p.area_id = $${params.length}`; }
      if (req.query.status === 'open') where += ` AND p.status IN ('planned','active','on_hold')`;
      const rows = await query(`${SELECT}${where} ORDER BY (p.status IN ('done','dropped')), p.target_date NULLS LAST, p.id`, params);
      return res.status(200).json({ projects: rows });
    }
    if (req.method === 'POST') {
      const f = await readFields(req.body || {});
      const [row] = await query(
        `INSERT INTO lifeos.projects (area_id, goal_id, title, description, status, start_date, target_date, completed_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7, CASE WHEN $5 = 'done' THEN now() END) RETURNING id`,
        [f.area_id, f.goal_id, f.title, f.description, f.status, f.start_date, f.target_date],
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
