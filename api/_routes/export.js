import { HttpError } from '../_lib/http.js';
import { query } from '../_lib/db.js';
import { toCsv } from '../_lib/csv.js';
import { today } from '../_lib/time.js';
import { sendDocumentToOwner } from '../_lib/telegram.js';

// Eksport qilinadigan jadvallar (login_attempts kabi texnik jadvallar kirmaydi)
export const EXPORT_TABLES = [
  'life_areas', 'goals', 'projects', 'tasks', 'time_entries', 'interruptions', 'notification_log', 'habits', 'habit_logs',
  'metrics', 'metric_values', 'daily_plans', 'daily_plan_items', 'reviews', 'review_templates', 'settings',
];

async function columnsOf(table) {
  const rows = await query(
    `SELECT column_name FROM information_schema.columns WHERE table_schema = 'lifeos' AND table_name = $1 ORDER BY ordinal_position`,
    [table],
  );
  return rows.map((r) => r.column_name);
}

async function dumpTable(table) {
  // Jadval nomi faqat ro'yxatdan olinadi, foydalanuvchi matnidan emas
  return query(`SELECT * FROM lifeos.${table} ORDER BY 1`);
}

export async function buildExport() {
  const tables = {};
  for (const t of EXPORT_TABLES) tables[t] = await dumpTable(t);
  return { app: 'life-os', format: 1, exported_at: new Date().toISOString(), tables };
}

export default async function exportRoute(req, res, [action]) {
  if (req.method === 'POST' && action === 'telegram') {
    const data = await buildExport();
    await sendDocumentToOwner(`life-os-${today()}.json`, JSON.stringify(data, null, 2), 'Life OS: toʻliq eksport');
    return res.status(200).json({ ok: true });
  }
  if (req.method !== 'GET') throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");

  const format = req.query.format || 'json';
  if (format === 'json') {
    const data = await buildExport();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="life-os-${today()}.json"`);
    return res.status(200).send(JSON.stringify(data, null, 2));
  }
  if (format === 'csv') {
    const table = req.query.table;
    if (!EXPORT_TABLES.includes(table)) throw new HttpError(400, "Jadval noto'g'ri");
    const csv = toCsv(await dumpTable(table), await columnsOf(table));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="life-os-${table}-${today()}.csv"`);
    return res.status(200).send(csv);
  }
  throw new HttpError(400, "Format noto'g'ri");
}
