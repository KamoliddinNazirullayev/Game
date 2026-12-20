import { HttpError } from '../_lib/http.js';
import { query } from '../_lib/db.js';

export default async function areas(req, res) {
  if (req.method !== 'GET') throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
  const rows = await query(`
    SELECT a.id, a.key, a.name, a.description, a.audited, a.sort_order,
      (SELECT COUNT(*)::int FROM lifeos.goals g WHERE g.area_id = a.id AND g.archived_at IS NULL AND g.status IN ('active','paused')) AS goals,
      (SELECT COUNT(*)::int FROM lifeos.metrics m WHERE m.area_id = a.id AND m.archived_at IS NULL) AS metrics,
      (SELECT COUNT(*)::int FROM lifeos.habits h WHERE h.area_id = a.id AND h.archived_at IS NULL) AS habits
    FROM lifeos.life_areas a
    WHERE a.archived_at IS NULL
    ORDER BY a.sort_order, a.id`);
  res.status(200).json({ areas: rows });
}
