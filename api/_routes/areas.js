import { HttpError, text } from '../_lib/http.js';
import { query } from '../_lib/db.js';
import { listMetrics } from './metrics.js';
import { listGoals } from './goals.js';

const LIST_SQL = `
  SELECT a.id, a.key, a.name, a.description, a.audited, a.sort_order,
    (SELECT COUNT(*)::int FROM lifeos.goals g WHERE g.area_id = a.id AND g.archived_at IS NULL AND g.status IN ('active','paused')) AS goals,
    (SELECT COUNT(*)::int FROM lifeos.metrics m WHERE m.area_id = a.id AND m.archived_at IS NULL) AS metrics,
    (SELECT COUNT(*)::int FROM lifeos.habits h WHERE h.area_id = a.id AND h.archived_at IS NULL) AS habits
  FROM lifeos.life_areas a
  WHERE a.archived_at IS NULL`;

async function getArea(key) {
  const [area] = await query(`${LIST_SQL} AND a.key = $1`, [key]);
  if (!area) throw new HttpError(404, "Yo'nalish topilmadi");
  return area;
}

function slug(name) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'area';
  return `${base}-${Date.now().toString(36)}`;
}

export default async function areas(req, res, [key]) {
  if (!key) {
    if (req.method === 'GET') {
      return res.status(200).json({ areas: await query(`${LIST_SQL} ORDER BY a.sort_order, a.id`) });
    }
    if (req.method === 'POST') {
      // Qoida 7: foydalanuvchi yangi yo'nalish qo'sha oladi
      const name = text(req.body?.name, { max: 60 });
      const description = text(req.body?.description, { max: 300, required: false });
      const [{ max }] = await query('SELECT COALESCE(MAX(sort_order), 0) AS max FROM lifeos.life_areas');
      const [row] = await query(
        'INSERT INTO lifeos.life_areas (key, name, description, audited, sort_order) VALUES ($1, $2, $3, true, $4) RETURNING key',
        [slug(name), name, description, max + 1],
      );
      return res.status(201).json({ area: await getArea(row.key) });
    }
    throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
  }

  if (req.method === 'GET') {
    const area = await getArea(key);
    const [metrics, goals] = await Promise.all([listMetrics({ areaId: area.id }), listGoals({ areaId: area.id, status: 'open' })]);
    return res.status(200).json({ area, metrics, goals });
  }
  if (req.method === 'PATCH') {
    const area = await getArea(key);
    const b = req.body || {};
    const name = 'name' in b ? text(b.name, { max: 60 }) : area.name;
    const description = 'description' in b ? text(b.description, { max: 300, required: false }) : area.description;
    const audited = 'audited' in b ? Boolean(b.audited) : area.audited;
    await query('UPDATE lifeos.life_areas SET name = $2, description = $3, audited = $4 WHERE id = $1', [area.id, name, description, audited]);
    return res.status(200).json({ area: await getArea(key) });
  }
  throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
}
