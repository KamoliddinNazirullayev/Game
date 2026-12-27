import { HttpError, text, int, num, isoDate, oneOf } from '../_lib/http.js';
import { query, transaction } from '../_lib/db.js';
import { today } from '../_lib/time.js';
import { getSettings } from './settings.js';

// Bo'limlar (spaces): chap menyudagi Ish · Hayot · Baza guruhlari. Har biri o'z shabloniga (kind) ega.
export const GROUPS = ['ish', 'hayot', 'baza'];
export const KINDS = ['agency', 'product', 'content', 'launch', 'finance', 'habits', 'goals', 'family', 'tools', 'learning', 'basic'];
const OPEN = `t.status IN ('inbox','planned','in_progress') AND t.archived_at IS NULL`;

const SELECT = `
  SELECT s.id, s.key, s.name, s.grp, s.kind, s.color, s.icon, s.sort_order, s.settings, s.archived_at,
    (SELECT COUNT(*)::int FROM lifeos.tasks t WHERE t.space_id = s.id AND ${OPEN}) AS open_tasks,
    (SELECT COUNT(*)::int FROM lifeos.tasks t WHERE t.space_id = s.id AND ${OPEN} AND (t.status = 'in_progress' OR t.due_date <= $1)) AS today_tasks
  FROM lifeos.spaces s`;

export async function listSpaces(day, { archived = false } = {}) {
  return query(`${SELECT} WHERE ${archived ? 'TRUE' : 's.archived_at IS NULL'} ORDER BY s.archived_at NULLS FIRST, ${GROUP_ORDER}, s.sort_order, s.id`, [day]);
}
const GROUP_ORDER = `array_position(ARRAY['ish','hayot','baza']::text[], s.grp)`;

export async function getSpace(idOrKey, day) {
  const byId = /^\d+$/.test(String(idOrKey));
  const [s] = await query(`${SELECT} WHERE ${byId ? 's.id = $2' : 's.key = $2'}`, [day, byId ? Number(idOrKey) : String(idOrKey)]);
  if (!s) throw new HttpError(404, "Bo'lim topilmadi");
  return s;
}

function slug(name) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'bolim';
  return `${base}-${Date.now().toString(36)}`;
}

function readSettings(v, current = {}) {
  if (v === undefined) return current;
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, "Sozlama noto'g'ri");
  const out = { ...current };
  for (const [k, val] of Object.entries(v)) {
    if (!/^[a-z_]{1,32}$/.test(k)) continue;
    if (val === null || val === '') delete out[k];
    else if (typeof val === 'number' && Number.isFinite(val)) out[k] = val;
    else if (typeof val === 'string') out[k] = val.slice(0, 200);
  }
  return out;
}

export default async function spaces(req, res, [idPart, action]) {
  const settings = await getSettings();
  const day = today(settings.timezone);
  const body = req.body || {};

  if (!idPart) {
    if (req.method === 'GET') {
      const [totals] = await query(
        `SELECT COUNT(*)::int AS open, COUNT(*) FILTER (WHERE t.status = 'in_progress' OR t.due_date <= $1)::int AS today FROM lifeos.tasks t WHERE ${OPEN}`,
        [day],
      );
      return res.status(200).json({ spaces: await listSpaces(day, { archived: req.query.archived === '1' }), totals, today: day });
    }
    if (req.method === 'POST') {
      const name = text(body.name, { max: 60 });
      const grp = oneOf(body.grp, GROUPS, 'ish');
      const kind = oneOf(body.kind, KINDS, 'basic');
      const color = /^#[0-9a-fA-F]{6}$/.test(body.color || '') ? body.color : '#7B84FF';
      const icon = text(body.icon, { max: 2, required: false }) || name[0].toUpperCase();
      const [{ pos }] = await query('SELECT COALESCE(MAX(sort_order), 0) + 1 AS pos FROM lifeos.spaces WHERE grp = $1', [grp]);
      const [row] = await query(
        'INSERT INTO lifeos.spaces (key, name, grp, kind, color, icon, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
        [slug(name), name, grp, kind, color, icon, pos],
      );
      return res.status(201).json({ space: await getSpace(row.id, day) });
    }
    throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
  }

  const space = await getSpace(idPart, day);
  if (action === 'move' && req.method === 'POST') {
    // Guruh ichida bir pog'ona yuqoriga yoki pastga
    const dir = body.dir === 'up' ? -1 : 1;
    const list = (await listSpaces(day)).filter((s) => s.grp === space.grp);
    const i = list.findIndex((s) => s.id === space.id);
    const j = i + dir;
    if (j >= 0 && j < list.length) {
      const order = list.map((s) => s.id);
      [order[i], order[j]] = [order[j], order[i]];
      await transaction(order.map((id, k) => ['UPDATE lifeos.spaces SET sort_order = $2 WHERE id = $1', [id, k + 1]]));
    }
    return res.status(200).json({ spaces: await listSpaces(day) });
  }
  if (req.method === 'GET') return res.status(200).json({ space, today: day });
  if (req.method === 'PATCH') {
    const f = {};
    if ('name' in body) f.name = text(body.name, { max: 60 });
    if ('grp' in body) f.grp = oneOf(body.grp, GROUPS);
    if ('color' in body) {
      if (!/^#[0-9a-fA-F]{6}$/.test(body.color || '')) throw new HttpError(400, "Rang noto'g'ri");
      f.color = body.color;
    }
    if ('icon' in body) f.icon = text(body.icon, { max: 2 });
    if ('settings' in body) f.settings = JSON.stringify(readSettings(body.settings, space.settings || {}));
    if ('archived' in body) f.archived_at = body.archived ? new Date().toISOString() : null;
    const keys = Object.keys(f);
    if (keys.length) {
      await query(`UPDATE lifeos.spaces SET ${keys.map((k, i) => `${k} = $${i + 2}${k === 'settings' ? '::jsonb' : ''}`).join(', ')} WHERE id = $1`, [space.id, ...keys.map((k) => f[k])]);
    }
    return res.status(200).json({ space: await getSpace(space.id, day) });
  }
  throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
}

// ---------- Umumiy CRUD: items, clients, leads ----------

const ITEM_KINDS = ['topic', 'note', 'content', 'step', 'stage', 'course', 'tool', 'date', 'plan'];
const CONTENT_STAGES = ['idea', 'script', 'shoot', 'edit', 'published'];

async function spaceId(v) {
  const id = int(v, 1, 1e9);
  const [s] = await query('SELECT id FROM lifeos.spaces WHERE id = $1', [id]);
  if (!s) throw new HttpError(400, "Bo'lim topilmadi");
  return id;
}

function crud({ table, fields, order, extraSelect = '' }) {
  const cols = Object.keys(fields);
  return async function handler(req, res, [idPart]) {
    const body = req.body || {};
    if (!idPart) {
      if (req.method === 'GET') {
        const params = [];
        let where = `x.archived_at IS NULL`;
        if (req.query.space_id) { params.push(int(req.query.space_id, 1, 1e9)); where += ` AND x.space_id = $${params.length}`; }
        if (req.query.kind && table === 'items') { params.push(oneOf(req.query.kind, ITEM_KINDS)); where += ` AND x.kind = $${params.length}`; }
        const rows = await query(`SELECT x.*${extraSelect} FROM lifeos.${table} x WHERE ${where} ORDER BY ${order} LIMIT 500`, params);
        return res.status(200).json({ [table]: rows });
      }
      if (req.method === 'POST') {
        const vals = { space_id: await spaceId(body.space_id) };
        for (const c of cols) if (c in body || fields[c].required) vals[c] = fields[c].read(body[c], body);
        const keys = Object.keys(vals);
        const [row] = await query(
          `INSERT INTO lifeos.${table} (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
          keys.map((k) => vals[k]),
        );
        return res.status(201).json({ item: row });
      }
      throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
    }
    const id = int(idPart, 1, 1e9);
    const [cur] = await query(`SELECT * FROM lifeos.${table} WHERE id = $1 AND archived_at IS NULL`, [id]);
    if (!cur) throw new HttpError(404, 'Topilmadi');
    if (req.method === 'PATCH') {
      const vals = {};
      for (const c of cols) if (c in body) vals[c] = fields[c].read(body[c], { ...cur, ...body });
      if (table === 'items' && 'done' in body) vals.done_at = body.done ? new Date().toISOString() : null;
      const keys = Object.keys(vals);
      if (!keys.length) return res.status(200).json({ item: cur });
      const touch = table === 'clients' ? '' : ', updated_at = now()';
      const [row] = await query(
        `UPDATE lifeos.${table} SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')}${touch} WHERE id = $1 RETURNING *`,
        [id, ...keys.map((k) => vals[k])],
      );
      return res.status(200).json({ item: row });
    }
    if (req.method === 'DELETE') {
      await query(`UPDATE lifeos.${table} SET archived_at = now() WHERE id = $1`, [id]);
      return res.status(200).json({ ok: true });
    }
    throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
  };
}

const t = (max, required = false) => ({ required, read: (v) => text(v, { max, required }) });
const d = { read: (v) => isoDate(v, { required: false }) };
const n = { read: (v) => num(v, { min: 0, required: false }) };
const i = { read: (v) => (v === null || v === undefined || v === '' ? null : int(v, 0, 100000)) };

export const items = crud({
  table: 'items',
  order: 'x.position, x.day NULLS LAST, x.id',
  fields: {
    kind: { required: true, read: (v) => oneOf(v, ITEM_KINDS) },
    title: t(300, true), body: t(4000), format: t(40), url: t(500), day: d,
    stage: { required: true, read: (v, all) => (all.kind === 'content' ? oneOf(v, CONTENT_STAGES, 'idea') : text(v, { max: 40, required: false })) },
    position: i, progress_done: i, progress_total: i,
  },
});

export const clients = crud({
  table: 'clients',
  order: "CASE x.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, x.next_payment NULLS LAST, x.id",
  fields: {
    name: t(120, true), service: t(120), notes: t(2000), monthly_fee: n, next_payment: d,
    status: { read: (v) => oneOf(v, ['active', 'paused', 'ended'], 'active') },
  },
});

export const leads = crud({
  table: 'leads',
  order: 'x.updated_at DESC, x.id DESC',
  fields: {
    name: t(120, true), note: t(1000),
    stage: { read: (v) => oneOf(v, ['lead', 'meeting', 'proposal', 'contract', 'lost'], 'lead') },
  },
});

// ---------- Pul ----------

const MONEY_SELECT = `SELECT m.id, m.space_id, m.day, m.kind, m.amount, m.category, m.note, m.qty, m.client_id, m.peer_id,
  s.name AS space_name, s.color AS space_color, ps.id AS peer_space_id, ps.name AS peer_space_name, ps.color AS peer_space_color
  FROM lifeos.money_entries m JOIN lifeos.spaces s ON s.id = m.space_id
  LEFT JOIN lifeos.money_entries p ON p.id = m.peer_id
  LEFT JOIN lifeos.spaces ps ON ps.id = p.space_id
  WHERE m.voided_at IS NULL`;

export function monthRange(month) {
  const [y, mo] = month.split('-').map(Number);
  const from = `${month}-01`;
  const next = mo === 12 ? `${y + 1}-01-01` : `${y}-${String(mo + 1).padStart(2, '0')}-01`;
  return [from, next];
}

/** Bo'limlar bo'yicha oylik yig'indi. Reklama: kategoriyasi "reklama" bilan boshlanadigan xarajatlar. */
export async function moneySummary(from, to) {
  const rows = await query(
    `SELECT space_id,
       COALESCE(SUM(amount) FILTER (WHERE kind = 'income'), 0)::float AS income,
       COALESCE(SUM(amount) FILTER (WHERE kind = 'expense'), 0)::float AS expense,
       COALESCE(SUM(amount) FILTER (WHERE kind = 'transfer_in'), 0)::float AS transfer_in,
       COALESCE(SUM(amount) FILTER (WHERE kind = 'transfer_out'), 0)::float AS transfer_out,
       COALESCE(SUM(qty) FILTER (WHERE kind = 'income'), 0)::int AS sales,
       COALESCE(SUM(amount) FILTER (WHERE kind = 'expense' AND category ILIKE 'reklama%'), 0)::float AS ads
     FROM lifeos.money_entries WHERE voided_at IS NULL AND day >= $1 AND day < $2 GROUP BY space_id`,
    [from, to],
  );
  return Object.fromEntries(rows.map((r) => [r.space_id, { ...r, profit: r.income - r.expense }]));
}

/** Bo'lim hisobidagi qoldiq: barcha kirimlar minus chiqimlar, boshlang'ich qoldiq bilan. */
export async function balanceOf(space) {
  const [r] = await query(
    `SELECT COALESCE(SUM(CASE WHEN kind IN ('income','transfer_in') THEN amount ELSE -amount END), 0)::float AS b
     FROM lifeos.money_entries WHERE voided_at IS NULL AND space_id = $1`,
    [space.id],
  );
  return r.b + (Number(space.settings?.opening_balance) || 0);
}

export async function money(req, res, [idPart]) {
  const settings = await getSettings();
  const day = today(settings.timezone);
  const body = req.body || {};
  if (!idPart) {
    if (req.method === 'GET') {
      const month = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : day.slice(0, 7);
      const [from, to] = monthRange(month);
      const params = [from, to];
      let where = ' AND m.day >= $1 AND m.day < $2';
      let space = null;
      if (req.query.space_id) {
        space = await getSpace(int(req.query.space_id, 1, 1e9), day);
        params.push(space.id);
        where += ` AND m.space_id = $${params.length}`;
      }
      const entries = await query(`${MONEY_SELECT}${where} ORDER BY m.day DESC, m.id DESC LIMIT 300`, params);
      const sum = await moneySummary(from, to);
      return res.status(200).json({
        month, entries,
        summary: space ? (sum[space.id] || { income: 0, expense: 0, transfer_in: 0, transfer_out: 0, sales: 0, ads: 0, profit: 0 }) : sum,
        balance: space ? await balanceOf(space) : undefined,
      });
    }
    if (req.method === 'POST') {
      const sid = await spaceId(body.space_id);
      const kind = oneOf(body.kind, ['income', 'expense']);
      const amount = num(body.amount, { min: 0.01, max: 1e12 });
      const [row] = await query(
        `INSERT INTO lifeos.money_entries (space_id, day, kind, amount, category, note, qty, client_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [sid, isoDate(body.day, { required: false }) || day, kind, amount, text(body.category, { max: 60, required: false }),
          text(body.note, { max: 300, required: false }), body.qty ? int(body.qty, 0, 1e6) : null,
          body.client_id ? int(body.client_id, 1, 1e9) : null],
      );
      return res.status(201).json({ id: row.id });
    }
    throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
  }
  if (idPart === 'transfer') {
    if (req.method !== 'POST') throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
    const from = await spaceId(body.from_space_id);
    const to = await spaceId(body.to_space_id);
    if (from === to) throw new HttpError(400, "Bir bo'limdan o'ziga o'tkazib bo'lmaydi");
    const amount = num(body.amount, { min: 0.01, max: 1e12 });
    const when = isoDate(body.day, { required: false }) || day;
    const note = text(body.note, { max: 300, required: false });
    // Ikki yozuv bitta tranzaksiyada; id'lar oldindan olinadi, shunda ular bir-biriga bog'lanadi
    const [{ a, b }] = await query("SELECT nextval('lifeos.money_entries_id_seq')::int AS a, nextval('lifeos.money_entries_id_seq')::int AS b");
    await transaction([
      [`INSERT INTO lifeos.money_entries (id, space_id, day, kind, amount, note, peer_id, category) VALUES ($1,$2,$3,'transfer_out',$4,$5,$6,'O''tkazma')`, [a, from, when, amount, note, b]],
      [`INSERT INTO lifeos.money_entries (id, space_id, day, kind, amount, note, peer_id, category) VALUES ($1,$2,$3,'transfer_in',$4,$5,$6,'O''tkazma')`, [b, to, when, amount, note, a]],
    ]);
    return res.status(201).json({ ok: true });
  }
  const id = int(idPart, 1, 1e9);
  if (req.method === 'DELETE') {
    // Bekor qilinadi (tarix saqlanadi). O'tkazmaning ikkala tomoni birga.
    await query('UPDATE lifeos.money_entries SET voided_at = now() WHERE (id = $1 OR peer_id = $1) AND voided_at IS NULL', [id]);
    return res.status(200).json({ ok: true });
  }
  throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
}
