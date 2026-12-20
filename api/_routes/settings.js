import { HttpError } from '../_lib/http.js';
import { query } from '../_lib/db.js';

export async function getSettings() {
  const rows = await query('SELECT key, value FROM lifeos.settings');
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export default async function settings(req, res) {
  if (req.method !== 'GET') throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
  res.status(200).json({ settings: await getSettings() });
}
