import { HttpError, text, int, num, isoDate, oneOf } from '../_lib/http.js';
import { query } from '../_lib/db.js';
import { today } from '../_lib/time.js';
import { getSettings } from './settings.js';

export const VALUE_TYPES = ['number', 'scale', 'duration', 'time_of_day', 'money'];
const DIRECTIONS = ['up', 'down', 'range'];
const FREQUENCIES = ['daily', 'weekly', 'monthly', 'adhoc'];

// Har metrika uchun oxirgi ikki (bekor qilinmagan) qiymat: joriy holat va o'zgarish
const LIST_SQL = `
  SELECT m.id, m.area_id, a.key AS area_key, a.name AS area_name, m.name, m.unit, m.value_type, m.direction,
    m.target_value, m.frequency, m.created_at,
    last.value AS current_value, last.measured_on AS current_on,
    prev.value AS previous_value, prev.measured_on AS previous_on,
    (SELECT COUNT(*)::int FROM lifeos.metric_values v WHERE v.metric_id = m.id AND v.voided_at IS NULL) AS values_count,
    (SELECT array_agg(r.value ORDER BY r.measured_on, r.id)::float8[] FROM (
      SELECT value, measured_on, id FROM lifeos.metric_values v
      WHERE v.metric_id = m.id AND v.voided_at IS NULL ORDER BY measured_on DESC, id DESC LIMIT 12) r) AS recent
  FROM lifeos.metrics m
  JOIN lifeos.life_areas a ON a.id = m.area_id
  LEFT JOIN LATERAL (
    SELECT value, measured_on FROM lifeos.metric_values v
    WHERE v.metric_id = m.id AND v.voided_at IS NULL ORDER BY measured_on DESC, id DESC LIMIT 1
  ) last ON true
  LEFT JOIN LATERAL (
    SELECT value, measured_on FROM lifeos.metric_values v
    WHERE v.metric_id = m.id AND v.voided_at IS NULL ORDER BY measured_on DESC, id DESC OFFSET 1 LIMIT 1
  ) prev ON true
  WHERE m.archived_at IS NULL`;

export async function listMetrics({ areaId } = {}) {
  const params = [];
  let where = '';
  if (areaId) {
    params.push(areaId);
    where = ` AND m.area_id = $1`;
  }
  return query(`${LIST_SQL}${where} ORDER BY a.sort_order, m.created_at, m.id`, params);
}

async function getMetric(id) {
  const [m] = await query(`${LIST_SQL} AND m.id = $1`, [id]);
  if (!m) throw new HttpError(404, 'Metrika topilmadi');
  return m;
}

function validateValue(metric, raw) {
  const value = num(raw);
  if (metric.value_type === 'scale' && (value < 1 || value > 10)) throw new HttpError(400, "Baho 1 dan 10 gacha bo'lishi kerak");
  if (metric.value_type === 'time_of_day' && (value < 0 || value >= 1440)) throw new HttpError(400, "Vaqt noto'g'ri");
  if (metric.value_type === 'duration' && value < 0) throw new HttpError(400, "Davomiylik manfiy bo'lmaydi");
  return value;
}

async function readFields(body, { partial = false } = {}) {
  const f = {};
  if (!partial || 'area_id' in body) {
    f.area_id = int(body.area_id, 1, 1e9);
    const [area] = await query('SELECT id FROM lifeos.life_areas WHERE id = $1 AND archived_at IS NULL', [f.area_id]);
    if (!area) throw new HttpError(400, "Yo'nalish topilmadi");
  }
  if (!partial || 'name' in body) f.name = text(body.name, { max: 80 });
  if (!partial || 'unit' in body) f.unit = text(body.unit, { max: 20 });
  if (!partial || 'value_type' in body) f.value_type = oneOf(body.value_type, VALUE_TYPES, partial ? undefined : 'number');
  if (!partial || 'direction' in body) f.direction = oneOf(body.direction, DIRECTIONS, partial ? undefined : 'up');
  if (!partial || 'frequency' in body) f.frequency = oneOf(body.frequency, FREQUENCIES, partial ? undefined : 'adhoc');
  if (!partial || 'target_value' in body) f.target_value = num(body.target_value, { required: false });
  return f;
}

async function assertUniqueName(areaId, name, exceptId = 0) {
  const [dup] = await query(
    'SELECT id FROM lifeos.metrics WHERE area_id = $1 AND lower(name) = lower($2) AND archived_at IS NULL AND id <> $3',
    [areaId, name, exceptId],
  );
  if (dup) throw new HttpError(409, "Bu yo'nalishda shunday nomli metrika bor");
}

export default async function metrics(req, res, [idPart, sub, subId]) {
  // /api/metrics
  if (!idPart) {
    if (req.method === 'GET') {
      const areaId = req.query.area_id ? int(req.query.area_id, 1, 1e9) : undefined;
      return res.status(200).json({ metrics: await listMetrics({ areaId }) });
    }
    if (req.method === 'POST') {
      const f = await readFields(req.body || {});
      await assertUniqueName(f.area_id, f.name);
      const [row] = await query(
        `INSERT INTO lifeos.metrics (area_id, name, unit, value_type, direction, frequency, target_value)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [f.area_id, f.name, f.unit, f.value_type, f.direction, f.frequency, f.target_value],
      );
      return res.status(201).json({ metric: await getMetric(row.id) });
    }
    throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
  }

  const id = int(idPart, 1, 1e9);

  // /api/metrics/:id/values[/:valueId]
  if (sub === 'values') {
    const metric = await getMetric(id);
    if (req.method === 'POST' && !subId) {
      const body = req.body || {};
      const value = validateValue(metric, body.value);
      const settings = await getSettings();
      const day = today(settings.timezone);
      const measuredOn = isoDate(body.measured_on, { required: false }) || day;
      if (measuredOn > day) throw new HttpError(400, "Kelajakdagi sana uchun qiymat kiritib bo'lmaydi");
      await query(
        'INSERT INTO lifeos.metric_values (metric_id, measured_on, value, note, source) VALUES ($1, $2, $3, $4, $5)',
        [id, measuredOn, value, text(body.note, { max: 500, required: false }), 'manual'],
      );
      return res.status(201).json({ metric: await getMetric(id) });
    }
    if (req.method === 'DELETE' && subId) {
      // O'chirish emas: bekor qilingan deb belgilanadi
      const rows = await query(
        'UPDATE lifeos.metric_values SET voided_at = now() WHERE id = $1 AND metric_id = $2 AND voided_at IS NULL RETURNING id',
        [int(subId, 1, 1e15), id],
      );
      if (!rows.length) throw new HttpError(404, 'Qiymat topilmadi');
      return res.status(200).json({ metric: await getMetric(id) });
    }
    throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
  }
  if (sub) throw new HttpError(404, 'Topilmadi');

  // /api/metrics/:id
  if (req.method === 'GET') {
    const metric = await getMetric(id);
    const values = await query(
      `SELECT id, measured_on, value, note, source, created_at, voided_at FROM lifeos.metric_values
       WHERE metric_id = $1 ORDER BY measured_on DESC, id DESC`,
      [id],
    );
    return res.status(200).json({ metric, values });
  }
  if (req.method === 'PATCH') {
    const current = await getMetric(id);
    const f = await readFields(req.body || {}, { partial: true });
    if (f.name || f.area_id) await assertUniqueName(f.area_id || current.area_id, f.name || current.name, id);
    const keys = Object.keys(f);
    if (keys.length) {
      await query(
        `UPDATE lifeos.metrics SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`,
        [id, ...keys.map((k) => f[k])],
      );
    }
    return res.status(200).json({ metric: await getMetric(id) });
  }
  if (req.method === 'DELETE') {
    await getMetric(id);
    await query('UPDATE lifeos.metrics SET archived_at = now() WHERE id = $1', [id]);
    return res.status(200).json({ ok: true });
  }
  throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
}
