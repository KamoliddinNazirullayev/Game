import { HttpError, text, int, num, isoDate, oneOf } from '../_lib/http.js';
import { query, transaction } from '../_lib/db.js';
import { today } from '../_lib/time.js';
import { getSettings } from './settings.js';
import { officialRate } from '../_lib/rate.js';
import { notClosed } from '../_lib/closed.js';

// Bo'limlar (spaces): chap menyudagi Ish · Hayot · Baza guruhlari. Har biri o'z shabloniga (kind) ega.
export const GROUPS = ['ish', 'hayot', 'baza'];
export const KINDS = ['agency', 'product', 'content', 'launch', 'finance', 'habits', 'goals', 'family', 'tools', 'learning', 'basic', 'prayer'];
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
    else if (typeof val === 'string') out[k] = val.slice(0, ['split', 'exp_types', 'limits'].includes(k) ? 2000 : 200);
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
        `SELECT COUNT(*)::int AS open, COUNT(*) FILTER (WHERE t.status = 'in_progress' OR t.due_date <= $1)::int AS today FROM lifeos.tasks t WHERE ${OPEN} AND ${notClosed('t.space_id')}`,
        [day],
      );
      return res.status(200).json({ spaces: await listSpaces(day, { archived: req.query.archived === '1' }), totals, today: day, rate: await latestRate() });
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

const ITEM_KINDS = ['topic', 'note', 'content', 'step', 'stage', 'course', 'tool', 'date', 'plan', 'episode', 'roadmap', 'question', 'lesson'];
const EPISODE_STAGES = ['candidate', 'agreed', 'prep', 'shot', 'edit', 'published'];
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
        if (req.query.parent_id && table === 'items') { params.push(int(req.query.parent_id, 1, 1e9)); where += ` AND x.parent_id = $${params.length}`; }
        if (table === 'planned') {
          params.push(oneOf(req.query.direction, ['in', 'out'], 'out'));
          where += ` AND x.direction = $${params.length}${req.query.done === '1' ? '' : ' AND x.done_at IS NULL'}`;
        }
        if (req.query.id && table === 'items') { params.push(int(req.query.id, 1, 1e9)); where += ` AND x.id = $${params.length}`; }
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
      if ((table === 'items' || table === 'planned') && 'done' in body) vals.done_at = body.done ? new Date().toISOString() : null;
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
    stage: { required: true, read: (v, all) => (all.kind === 'content' ? oneOf(v, CONTENT_STAGES, 'idea') : all.kind === 'episode' ? oneOf(v, EPISODE_STAGES, 'candidate') : text(v, { max: 40, required: false })) },
    position: i, progress_done: i, progress_total: i, proof: t(1000),
    parent_id: { read: (v) => (v === null || v === undefined || v === '' ? null : int(v, 1, 1e9)) },
  },
});

export const clients = crud({
  table: 'clients',
  order: "CASE x.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, x.next_payment NULLS LAST, x.id",
  fields: {
    name: t(120, true), service: t(120), notes: t(2000), monthly_fee: n, next_payment: d,
    status: { read: (v) => oneOf(v, ['active', 'paused', 'ended'], 'active') },
    pay_day: { read: (v) => (v === null || v === undefined || v === '' ? null : int(v, 1, 28)) },
    currency: { read: (v) => oneOf(v, CURRENCIES, 'usd') },
    method: { read: (v) => oneOf(v, METHODS, 'bank') },
  },
});

/** Qarz: qoldiq = boshlang'ich + harakatlar. Men qarzdorman (owe): olganim +, qaytarganim −. Men berganman (lent): aksincha. */
export const debts = crud({
  table: 'debts',
  order: 'x.id',
  extraSelect: `, (SELECT COALESCE(SUM(CASE WHEN m.kind = 'debt_in' THEN m.amount_orig ELSE -m.amount_orig END), 0)::float
      FROM lifeos.money_entries m WHERE m.debt_id = x.id AND m.voided_at IS NULL) AS moved`,
  fields: {
    person: t(120, true),
    direction: { required: true, read: (v) => oneOf(v, ['owe', 'lent']) },
    start_orig: { read: (v) => num(v ?? 0, { min: 0, max: 1e13 }) },
    currency: { read: (v) => oneOf(v, ['usd', 'uzs'], 'uzs') },
    note: t(300),
  },
});

export const planned = crud({
  table: 'planned',
  order: 'x.due_day NULLS LAST, x.id',
  fields: {
    title: t(160, true),
    amount_orig: { read: (v) => (v === null || v === undefined || v === '' ? null : num(v, { min: 0.01, max: 1e13 })) },
    currency: { read: (v) => oneOf(v, ['usd', 'uzs'], 'uzs') },
    category: t(60),
    due_day: d,
    direction: { read: (v) => oneOf(v, ['in', 'out'], 'out') },
  },
});

export const CURRENCIES = ['usd', 'uzs'];
export const METHODS = ['cash', 'bank'];
export const DEFAULT_PAY_DAY = 5;

function addMonth(month, k = 1) {
  const [y, m] = month.split('-').map(Number);
  const t = y * 12 + (m - 1) + k;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

/** Eng oxirgi ishlatilgan kurs (1 $ = N so'm). */
export async function latestRate() {
  const [r] = await query("SELECT rate::float AS rate FROM lifeos.money_entries WHERE voided_at IS NULL AND currency = 'uzs' AND rate > 0 ORDER BY day DESC, id DESC LIMIT 1");
  return r?.rate || null;
}

/**
 * Mijoz loyihalari va to'lov holati. Har mijoz har oy to'lov kunigacha (odatda 5-sana) to'laydi, oldinroq ham to'lashi mumkin.
 * To'lov qaysi oy uchunligi (period) bilan yoziladi: 28-dekabrda yanvar uchun to'lansa, yanvar to'langan.
 */
export async function clientsWithStatus(day, { spaceId, clientId } = {}) {
  const params = [];
  // Umumiy hisobga yopilgan loyiha mijozlari kirmaydi, lekin uning o'z sahifasida ko'rinadi
  let where = `c.archived_at IS NULL${spaceId || clientId ? '' : ' AND s.archived_at IS NULL'}`;
  if (spaceId) { params.push(spaceId); where += ` AND c.space_id = $${params.length}`; }
  if (clientId) { params.push(clientId); where += ` AND c.id = $${params.length}`; }
  const month = day.slice(0, 7);
  params.push(month, addMonth(month));
  const pm = params.length - 1;
  const rows = await query(
    `SELECT c.*, c.monthly_fee::float AS monthly_fee, c.next_payment::text AS next_payment, c.created_at::date::text AS created_day,
       s.key AS space_key, s.name AS space_name, s.color AS space_color, s.icon AS space_icon, s.settings AS space_settings,
       (SELECT COUNT(*)::int FROM lifeos.tasks t WHERE t.client_id = c.id AND t.archived_at IS NULL AND t.status IN ('inbox','planned','in_progress')) AS open_tasks,
       (SELECT COALESCE(SUM(amount), 0)::float FROM lifeos.money_entries m WHERE m.client_id = c.id AND m.voided_at IS NULL AND m.kind = 'income' AND m.period = $${pm}) AS paid_usd,
       (SELECT COALESCE(SUM(amount_orig), 0)::float FROM lifeos.money_entries m WHERE m.client_id = c.id AND m.voided_at IS NULL AND m.kind = 'income' AND m.period = $${pm} AND m.currency = c.currency) AS paid_orig,
       (SELECT COUNT(*)::int FROM lifeos.money_entries m WHERE m.client_id = c.id AND m.voided_at IS NULL AND m.kind = 'income' AND m.period = $${pm + 1}) AS next_paid
     FROM lifeos.clients c JOIN lifeos.spaces s ON s.id = c.space_id
     WHERE ${where}
     ORDER BY CASE c.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, c.name, c.id`,
    params,
  );
  const rate = await latestRate();
  for (const c of rows) {
    const payDay = c.pay_day || Number(c.space_settings?.pay_day) || DEFAULT_PAY_DAY;
    delete c.space_settings;
    c.pay_day_effective = payDay;
    const dueThis = `${month}-${String(payDay).padStart(2, '0')}`;
    const fee = Number(c.monthly_fee) || 0;
    c.fee_usd = c.currency === 'uzs' ? (rate && fee ? Math.round(fee / rate) : null) : fee;
    c.month = month;
    if (c.status !== 'active') { c.pay_status = 'inactive'; c.due_date = null; continue; }
    // Bu oy to'lov kunidan keyin qo'shilgan loyiha: birinchi to'lov keyingi oydan
    const startsNext = c.created_day > dueThis && c.created_day.slice(0, 7) === month && !(c.paid_usd > 0);
    const paid = fee ? c.paid_orig >= fee * 0.999 || (c.currency !== 'usd' && c.paid_usd > 0 && !c.paid_orig) : c.paid_usd > 0;
    if (paid || startsNext) {
      c.pay_status = paid ? 'paid' : 'upcoming';
      c.due_date = `${addMonth(month)}-${String(payDay).padStart(2, '0')}`;
      c.due_period = addMonth(month);
      if (c.next_paid) c.pay_status = 'paid_ahead';
    } else {
      c.due_date = dueThis;
      c.due_period = month;
      c.pay_status = c.paid_usd > 0 ? 'partial' : day > dueThis ? 'late' : day === dueThis ? 'today' : 'upcoming';
      if (c.pay_status === 'partial' && day > dueThis) c.pay_status = 'late';
    }
    c.late_days = c.pay_status === 'late' ? Math.round((new Date(day + 'T12:00:00Z') - new Date(dueThis + 'T12:00:00Z')) / 86400000) : 0;
    c.left_orig = fee ? Math.max(0, fee - (c.due_period === month ? c.paid_orig : 0)) : null;
  }
  return rows;
}

const clientsCrud = clients;
export async function clientsRoute(req, res, parts) {
  if (req.method === 'GET') {
    const settings = await getSettings();
    const day = today(settings.timezone);
    if (!parts[0]) {
      const spaceIdQ = req.query.space_id ? int(req.query.space_id, 1, 1e9) : undefined;
      return res.status(200).json({ clients: await clientsWithStatus(day, { spaceId: spaceIdQ }), today: day, rate: await latestRate() });
    }
    const [c] = await clientsWithStatus(day, { clientId: int(parts[0], 1, 1e9) });
    if (!c) throw new HttpError(404, 'Loyiha topilmadi');
    return res.status(200).json({ client: c, today: day, rate: await latestRate() });
  }
  return clientsCrud(req, res, parts);
}

export const leads = crud({
  table: 'leads',
  order: 'x.updated_at DESC, x.id DESC',
  fields: {
    name: t(120, true), note: t(1000),
    stage: { read: (v) => oneOf(v, ['lead', 'meeting', 'proposal', 'contract', 'lost'], 'lead') },
  },
});

// ---------- Pul ----------

/** Hisob sanasi: mijoz to'lovi qaysi oy uchun bo'lsa, o'sha oyga yoziladi (28-dekabrda yanvar uchun → yanvar). Kassa esa kelgan kuni. */
export const ACC_DAY = (a = '') => `(CASE WHEN ${a}kind = 'income' AND ${a}period IS NOT NULL THEN (${a}period || '-01')::date ELSE ${a}day END)`;

const MONEY_SELECT = `SELECT m.id, m.space_id, m.day, m.kind, m.amount::float AS amount, m.amount_orig::float AS amount_orig, m.currency, m.method, m.rate::float AS rate, m.period, m.category, m.note, m.qty, m.client_id, m.peer_id, m.debt_id, c.name AS client_name,
  s.name AS space_name, s.color AS space_color, ps.id AS peer_space_id, ps.name AS peer_space_name, ps.color AS peer_space_color,
  p.amount_orig::float AS peer_amount, p.currency AS peer_currency, p.method AS peer_method
  FROM lifeos.money_entries m JOIN lifeos.spaces s ON s.id = m.space_id
  LEFT JOIN lifeos.money_entries p ON p.id = m.peer_id
  LEFT JOIN lifeos.spaces ps ON ps.id = p.space_id
  LEFT JOIN lifeos.clients c ON c.id = m.client_id
  WHERE m.voided_at IS NULL`;

/** Kassa: valyuta va usul bo'yicha qoldiq (asl summada). spaceId bo'lmasa, hammasi. */
export async function cashBy(spaceId) {
  const rows = await query(
    `SELECT currency, method, SUM(CASE WHEN kind IN ('income','transfer_in','debt_in','exchange_in') THEN amount_orig ELSE -amount_orig END)::float AS balance
     FROM lifeos.money_entries WHERE voided_at IS NULL ${spaceId ? 'AND space_id = $1' : ''} GROUP BY currency, method ORDER BY currency DESC, method`,
    spaceId ? [spaceId] : [],
  );
  return rows.filter((r) => Math.abs(r.balance) > 0.004);
}

/**
 * Pul summasini o'qish: asl valyuta, kurs va dollar ekvivalenti.
 * Kurs yuborilmasa, yozuv kunidagi Markaziy bank kursi, u olinmasa oxirgi ishlatilgan kurs qo'llanadi.
 */
async function readAmount(body, when, today) {
  const currency = oneOf(body.currency, CURRENCIES, 'usd');
  const method = oneOf(body.method, METHODS, 'bank');
  const orig = num(body.amount, { min: 0.01, max: 1e13 });
  let rate = null, usd = orig;
  if (currency === 'uzs') {
    rate = body.rate ? num(body.rate, { min: 1, max: 1e6 }) : (await officialRate(when > today ? today : when)) || (await latestRate());
    if (!rate) throw new HttpError(503, "Dollar kursini olib bo'lmadi. Birozdan keyin qayta saqlang.");
    usd = Math.round((orig / rate) * 100) / 100;
    if (usd < 0.01) usd = 0.01;
  }
  return { currency, method, orig, rate, usd };
}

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
       COALESCE(SUM(amount) FILTER (WHERE kind = 'expense' AND category IS DISTINCT FROM 'Dividend'), 0)::float AS expense,
       COALESCE(SUM(amount) FILTER (WHERE kind = 'expense' AND category = 'Dividend'), 0)::float AS dividend,
       COALESCE(SUM(amount) FILTER (WHERE kind = 'transfer_in'), 0)::float AS transfer_in,
       COALESCE(SUM(amount) FILTER (WHERE kind = 'transfer_out'), 0)::float AS transfer_out,
       COALESCE(SUM(qty) FILTER (WHERE kind = 'income'), 0)::int AS sales,
       COALESCE(SUM(amount) FILTER (WHERE kind = 'expense' AND category ILIKE 'reklama%'), 0)::float AS ads
     FROM lifeos.money_entries WHERE voided_at IS NULL AND ${ACC_DAY()} >= $1 AND ${ACC_DAY()} < $2 GROUP BY space_id`,
    [from, to],
  );
  return Object.fromEntries(rows.map((r) => [r.space_id, { ...r, profit: r.income - r.expense }]));
}

/** Bo'lim hisobidagi qoldiq: barcha kirimlar minus chiqimlar, boshlang'ich qoldiq bilan. */
export async function balanceOf(space) {
  const [r] = await query(
    `SELECT COALESCE(SUM(CASE WHEN kind IN ('income','transfer_in','debt_in','exchange_in') THEN amount ELSE -amount END), 0)::float AS b
     FROM lifeos.money_entries WHERE voided_at IS NULL AND space_id = $1`,
    [space.id],
  );
  const rate = Number(space.settings?.opening_uzs) ? await latestRate() : null;
  return r.b + (Number(space.settings?.opening_balance) || 0) + (rate ? Number(space.settings.opening_uzs) / rate : 0);
}

/** So'mdagi ko'rinish: so'm yozuvlar asl summada, dollar yozuvlar oxirgi kurs bilan. */
async function uzsView(space, from, to, rate) {
  const v = (a = '') => `(CASE WHEN ${a}currency = 'uzs' THEN ${a}amount_orig ELSE ${a}amount * ${Number(rate)} END)`;
  const [sum] = await query(
    `SELECT
       COALESCE(SUM(${v()}) FILTER (WHERE kind = 'income' AND ${ACC_DAY()} >= $2 AND ${ACC_DAY()} < $3), 0)::float AS income,
       COALESCE(SUM(${v()}) FILTER (WHERE kind = 'expense' AND ${ACC_DAY()} >= $2 AND ${ACC_DAY()} < $3), 0)::float AS expense,
       COALESCE(SUM(${v()}) FILTER (WHERE kind = 'transfer_in' AND ${ACC_DAY()} >= $2 AND ${ACC_DAY()} < $3), 0)::float AS transfer_in,
       COALESCE(SUM(${v()}) FILTER (WHERE kind = 'transfer_out' AND ${ACC_DAY()} >= $2 AND ${ACC_DAY()} < $3), 0)::float AS transfer_out,
       COALESCE(SUM(CASE WHEN kind IN ('income','transfer_in','debt_in','exchange_in') THEN ${v()} ELSE -${v()} END), 0)::float AS balance
     FROM lifeos.money_entries WHERE voided_at IS NULL AND space_id = $1`,
    [space.id, from, to],
  );
  const byCat = await query(
    `SELECT COALESCE(NULLIF(category, ''), 'Boshqa') AS category, SUM(${v()})::float AS amount, COUNT(*)::int AS n
     FROM lifeos.money_entries WHERE voided_at IS NULL AND space_id = $1 AND kind = 'expense' AND day >= $2 AND day < $3
     GROUP BY 1 ORDER BY 2 DESC`, [space.id, from, to]);
  sum.balance += (Number(space.settings?.opening_uzs) || 0) + (Number(space.settings?.opening_balance) || 0) * Number(rate);
  return { ...sum, by_category: byCat, rate: Number(rate) };
}

/** Oylar yoki haftalar (dushanbadan) bo'yicha kirim va chiqim: $ ekvivalentida va kurs bo'lsa so'mda. Qarz va ayirboshlash kirmaydi. */
async function moneyTimeline(spaceId, by) {
  const rate = await latestRate();
  const part = (v, kinds, name) => `COALESCE(SUM(${v}) FILTER (WHERE kind IN (${kinds})), 0)::float AS ${name}`;
  const both = (v, suf) => `${part(v, "'income','transfer_in'", `in_${suf}`)}, ${part(v, "'expense','transfer_out'", `out_${suf}`)}`;
  const rows = await query(
    `SELECT to_char(date_trunc('${by}', ${ACC_DAY()}::timestamp), 'YYYY-MM-DD') AS start, ${both('amount', 'usd')}
       ${rate ? `, ${both(`(CASE WHEN currency = 'uzs' THEN amount_orig ELSE amount * ${Number(rate)} END)`, 'uzs')}` : ''}
     FROM lifeos.money_entries WHERE voided_at IS NULL AND space_id = $1 GROUP BY 1 ORDER BY 1`,
    [spaceId],
  );
  return rows.map((r) => ({ start: r.start, usd: { in: r.in_usd, out: r.out_usd }, uzs: rate ? { in: r.in_uzs, out: r.out_uzs } : null }));
}

/**
 * Ayirboshlash: o'z hisoblari orasida (karta → naqd, so'm → dollar). Berilgan va olingan summa alohida yoziladi,
 * shuning uchun haqiqiy kurs yoki komissiya kassada aniq chiqadi. Kirim ham, xarajat ham emas.
 */
async function readExchange(body, when, day) {
  const side = (v) => ({ amount: v?.amount, currency: oneOf(v?.currency, CURRENCIES), method: oneOf(v?.method, METHODS) });
  const from = side(body.from), to = side(body.to);
  if (from.currency === to.currency && from.method === to.method) throw new HttpError(400, 'Ikki xil hisobni tanlang');
  const rate = body.rate || null;
  const out = await readAmount({ ...from, rate }, when, day);
  const inn = await readAmount({ ...to, rate }, when, day);
  if (from.currency === to.currency && inn.orig > out.orig) throw new HttpError(400, "Olingan summa berilganidan ko'p bo'lolmaydi");
  return { out, inn };
}

/** Finance'dagi "Loyihalar": kontentdan tashqari Ish bo'limlari. */
const PROJECT_KINDS = ['agency', 'product', 'launch'];

/**
 * Loyihalar puli bir joyda: oy natijasi, hisobdagi qoldiq va mijozlardan kutilayotgan to'lovlar.
 * O'tkazma va dividend foydaga kirmaydi, faqat qoldiqni o'zgartiradi. Kurs bo'lsa so'mdagi qiymatlar ham qaytadi.
 */
async function projectsMoney(day) {
  const [from, to] = monthRange(day.slice(0, 7));
  const rate = await latestRate();
  const list = (await listSpaces(day)).filter((s) => s.grp === 'ish' && PROJECT_KINDS.includes(s.kind));
  const ids = list.map((s) => s.id);
  const totals = async (v) => Object.fromEntries((await query(
    `SELECT space_id,
       COALESCE(SUM(${v}) FILTER (WHERE kind = 'income' AND ${ACC_DAY()} >= $2 AND ${ACC_DAY()} < $3), 0)::float AS income,
       COALESCE(SUM(${v}) FILTER (WHERE kind = 'expense' AND category IS DISTINCT FROM 'Dividend' AND ${ACC_DAY()} >= $2 AND ${ACC_DAY()} < $3), 0)::float AS expense,
       COALESCE(SUM(CASE WHEN kind IN ('income','transfer_in','debt_in','exchange_in') THEN ${v} ELSE -${v} END), 0)::float AS balance
     FROM lifeos.money_entries WHERE voided_at IS NULL AND space_id = ANY($1::int[]) GROUP BY space_id`,
    [ids, from, to],
  )).map((r) => [r.space_id, r]));
  const usdBy = await totals('amount');
  const uzsBy = rate ? await totals(`(CASE WHEN currency = 'uzs' THEN amount_orig ELSE amount * ${Number(rate)} END)`) : null;
  const clientRows = await clientsWithStatus(day);

  const view = (space, by, cur) => {
    const t = by[space.id] || { income: 0, expense: 0, balance: 0 };
    const toCur = (c) => (c.currency === cur ? c.left_orig : cur === 'uzs' ? c.left_orig * rate : rate ? c.left_orig / rate : 0);
    const waiting = clientRows.filter((c) => c.space_id === space.id && c.status === 'active' && c.pay_status !== 'paid_ahead' && c.left_orig > 0);
    const group = (rows) => ({ n: rows.length, amount: rows.reduce((a, c) => a + toCur(c), 0) });
    const late = waiting.filter((c) => c.due_date < day);
    const next = waiting.filter((c) => c.due_date >= day);
    return {
      income: t.income, expense: t.expense, profit: t.income - t.expense, balance: t.balance,
      late: group(late),
      due: { ...group(next), by: next.map((c) => c.due_date).sort().pop() || null },
    };
  };
  return {
    month: day.slice(0, 7),
    rate,
    projects: list.map((s) => ({
      id: s.id, key: s.key, name: s.name, icon: s.icon, color: s.color, kind: s.kind,
      usd: view(s, usdBy, 'usd'), uzs: uzsBy ? view(s, uzsBy, 'uzs') : null,
    })),
  };
}

export async function money(req, res, [idPart]) {
  const settings = await getSettings();
  const day = today(settings.timezone);
  const body = req.body || {};
  if (!idPart) {
    if (req.method === 'GET') {
      const month = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : day.slice(0, 7);
      // week berilsa, shu kundan boshlab 7 kun; bo'lmasa oy
      const week = req.query.week ? isoDate(req.query.week) : null;
      const [from, to] = week ? [week, new Date(Date.parse(week) + 7 * 86400000).toISOString().slice(0, 10)] : monthRange(month);
      const params = [from, to];
      let where = ` AND ${ACC_DAY('m.')} >= $1 AND ${ACC_DAY('m.')} < $2`;
      let space = null;
      if (req.query.space_id) {
        space = await getSpace(int(req.query.space_id, 1, 1e9), day);
        params.push(space.id);
        where += ` AND m.space_id = $${params.length}`;
      }
      if (req.query.client_id) {
        // Bitta loyihaning barcha to'lovlari (oy bilan cheklanmaydi)
        const rows = await query(`${MONEY_SELECT} AND m.client_id = $1 ORDER BY m.day DESC, m.id DESC LIMIT 300`, [int(req.query.client_id, 1, 1e9)]);
        return res.status(200).json({ entries: rows, rate: await latestRate() });
      }
      const entries = await query(`${MONEY_SELECT}${where} ORDER BY m.day DESC, m.id DESC LIMIT 300`, params);
      const sum = await moneySummary(from, to);
      const extra = {};
      if (space) {
        // Batafsil: xarajat kategoriyalari, mijozlar bo'yicha tushum, kassa
        extra.by_category = await query(
          `SELECT COALESCE(NULLIF(category, ''), 'Boshqa') AS category, SUM(amount)::float AS amount, COUNT(*)::int AS n
           FROM lifeos.money_entries WHERE voided_at IS NULL AND space_id = $1 AND kind = 'expense' AND day >= $2 AND day < $3
           GROUP BY 1 ORDER BY 2 DESC`, [space.id, from, to]);
        extra.by_client = await query(
          `SELECT m.client_id, c.name,
             COALESCE(SUM(m.amount) FILTER (WHERE m.kind = 'income'), 0)::float AS amount,
             COALESCE(SUM(m.amount) FILTER (WHERE m.kind = 'expense'), 0)::float AS expense
           FROM lifeos.money_entries m JOIN lifeos.clients c ON c.id = m.client_id
           WHERE m.voided_at IS NULL AND m.space_id = $1 AND m.kind IN ('income','expense') AND ${ACC_DAY('m.')} >= $2 AND ${ACC_DAY('m.')} < $3
           GROUP BY 1, 2 ORDER BY 3 DESC`, [space.id, from, to]);
        for (const r of extra.by_client) r.profit = r.amount - r.expense;
        extra.cash = await cashBy(space.id);
        const r = await latestRate();
        if (r && space.kind === 'finance') extra.uzs = await uzsView(space, from, to, r);
      }
      return res.status(200).json({
        month, entries, ...extra, rate: await latestRate(),
        summary: space ? (sum[space.id] || { income: 0, expense: 0, dividend: 0, transfer_in: 0, transfer_out: 0, sales: 0, ads: 0, profit: 0 }) : sum,
        balance: space ? await balanceOf(space) : undefined,
        cash_all: space ? undefined : await cashBy(null),
      });
    }
    if (req.method === 'POST') {
      const sid = await spaceId(body.space_id);
      const kind = oneOf(body.kind, ['income', 'expense', 'debt_in', 'debt_out']);
      let debtId = null;
      if (kind.startsWith('debt')) {
        debtId = int(body.debt_id, 1, 1e9);
        const [dbt] = await query('SELECT id, currency FROM lifeos.debts WHERE id = $1 AND space_id = $2 AND archived_at IS NULL', [debtId, sid]);
        if (!dbt) throw new HttpError(400, 'Qarz topilmadi');
        body.currency = dbt.currency;
      }
      const when = isoDate(body.day, { required: false }) || day;
      const a = await readAmount(body, when, day);
      const clientIdV = body.client_id ? int(body.client_id, 1, 1e9) : null;
      if (clientIdV) {
        const [c] = await query('SELECT id FROM lifeos.clients WHERE id = $1 AND space_id = $2', [clientIdV, sid]);
        if (!c) throw new HttpError(400, 'Loyiha bu bo\u2018limda emas');
      }
      // Mijoz to'lovi qaysi oy uchun: berilmasa, to'langan kunning oyi
      const period = clientIdV && kind === 'income' ? (/^\d{4}-\d{2}$/.test(body.period || '') ? body.period : when.slice(0, 7)) : null;
      // Rejadagi to'lov yoki kutilgan pul bo'lsa, yozuv va "bajarildi" belgisi bitta so'rovda: takror bosilsa ikkinchi yozuv paydo bo'lmaydi
      const plannedId = body.planned_id ? int(body.planned_id, 1, 1e9) : null;
      if (plannedId && !['income', 'expense'].includes(kind)) throw new HttpError(400, "Yozuv turi noto'g'ri");
      const [row] = await query(
        `WITH pl AS (
           UPDATE lifeos.planned SET done_at = now(), updated_at = now()
           WHERE id = $15::int AND space_id = $1::int AND direction = $16 AND done_at IS NULL AND archived_at IS NULL RETURNING id)
         INSERT INTO lifeos.money_entries (space_id, day, kind, amount, amount_orig, currency, method, rate, category, note, qty, client_id, period, debt_id)
         SELECT $1::int, $2::date, $3::text, $4::numeric, $5::numeric, $6::text, $7::text, $8::numeric, $9::text, $10::text, $11::int, $12::int, $13::text, $14::int
         WHERE $15::int IS NULL OR EXISTS (SELECT 1 FROM pl) RETURNING id`,
        [sid, when, kind, a.usd, a.orig, a.currency, a.method, a.rate, debtId ? 'Qarz' : text(body.category, { max: 60, required: false }),
          text(body.note, { max: 300, required: false }), body.qty ? int(body.qty, 0, 1e6) : null, clientIdV, period, debtId,
          plannedId, kind === 'income' ? 'in' : 'out'],
      );
      if (!row) throw new HttpError(409, "Bu to'lov allaqachon yozilgan yoki o'chirilgan. Sahifani yangilang.");
      return res.status(201).json({ id: row.id });
    }
    throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
  }
  if (idPart === 'projects') {
    if (req.method !== 'GET') throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
    return res.status(200).json(await projectsMoney(day));
  }
  if (idPart === 'timeline') {
    if (req.method !== 'GET') throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
    const by = oneOf(req.query.by, ['month', 'week'], 'month');
    return res.status(200).json({ by, buckets: await moneyTimeline(await spaceId(req.query.space_id), by) });
  }
  if (idPart === 'exchange') {
    if (req.method !== 'POST') throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
    const sid = await spaceId(body.space_id);
    const when = isoDate(body.day, { required: false }) || day;
    const { out, inn } = await readExchange(body, when, day);
    const note = text(body.note, { max: 300, required: false });
    const [{ a: ia, b: ib }] = await query("SELECT nextval('lifeos.money_entries_id_seq')::int AS a, nextval('lifeos.money_entries_id_seq')::int AS b");
    const leg = (id, peer, kind, a) => [
      `INSERT INTO lifeos.money_entries (id, space_id, day, kind, amount, note, peer_id, category, amount_orig, currency, method, rate) VALUES ($1,$2,$3,$4,$5,$6,$7,'Ayirboshlash',$8,$9,$10,$11)`,
      [id, sid, when, kind, a.usd, note, peer, a.orig, a.currency, a.method, a.rate]];
    await transaction([leg(ia, ib, 'exchange_out', out), leg(ib, ia, 'exchange_in', inn)]);
    return res.status(201).json({ id: ia });
  }
  if (idPart === 'transfer') {
    if (req.method !== 'POST') throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
    const from = await spaceId(body.from_space_id);
    const to = await spaceId(body.to_space_id);
    if (from === to) throw new HttpError(400, "Bir bo'limdan o'ziga o'tkazib bo'lmaydi");
    const when = isoDate(body.day, { required: false }) || day;
    const a = await readAmount(body, when, day);
    const note = text(body.note, { max: 300, required: false });
    // Ikki yozuv bitta tranzaksiyada; id'lar oldindan olinadi, shunda ular bir-biriga bog'lanadi
    const [{ a: ia, b: ib }] = await query("SELECT nextval('lifeos.money_entries_id_seq')::int AS a, nextval('lifeos.money_entries_id_seq')::int AS b");
    await transaction([
      [`INSERT INTO lifeos.money_entries (id, space_id, day, kind, amount, note, peer_id, category, amount_orig, currency, method, rate) VALUES ($1,$2,$3,'transfer_out',$4,$5,$6,'O''tkazma',$7,$8,$9,$10)`, [ia, from, when, a.usd, note, ib, a.orig, a.currency, a.method, a.rate]],
      [`INSERT INTO lifeos.money_entries (id, space_id, day, kind, amount, note, peer_id, category, amount_orig, currency, method, rate) VALUES ($1,$2,$3,'transfer_in',$4,$5,$6,'O''tkazma',$7,$8,$9,$10)`, [ib, to, when, a.usd, note, ia, a.orig, a.currency, a.method, a.rate]],
    ]);
    return res.status(201).json({ ok: true });
  }
  const id = int(idPart, 1, 1e9);
  if (req.method === 'DELETE') {
    // Bekor qilinadi (tarix saqlanadi). O'tkazmaning ikkala tomoni birga.
    await query('UPDATE lifeos.money_entries SET voided_at = now() WHERE (id = $1 OR peer_id = $1) AND voided_at IS NULL', [id]);
    return res.status(200).json({ ok: true });
  }
  if (req.method === 'PATCH') {
    const [cur] = await query('SELECT *, day::text AS day FROM lifeos.money_entries WHERE id = $1 AND voided_at IS NULL', [id]);
    if (!cur) throw new HttpError(404, 'Yozuv topilmadi');
    if (cur.kind.startsWith('exchange')) {
      // Forma ikkala tomonni to'liq yuboradi; sana o'zgarmasa, yozuvning o'z kursi qoladi
      const when = isoDate(body.day, { required: false }) || cur.day;
      const [old] = await query('SELECT MAX(rate)::float AS rate FROM lifeos.money_entries WHERE id = $1 OR peer_id = $1', [id]);
      const { out, inn } = await readExchange({ ...body, rate: when === cur.day ? old.rate : null }, when, day);
      const note = 'note' in body ? text(body.note, { max: 300, required: false }) : cur.note;
      const leg = (kind, a) => [
        `UPDATE lifeos.money_entries SET day = $2, amount = $3, amount_orig = $4, currency = $5, method = $6, rate = $7, note = $8
         WHERE (id = $1 OR peer_id = $1) AND kind = $9 AND voided_at IS NULL`,
        [id, when, a.usd, a.orig, a.currency, a.method, a.rate, note, kind]];
      await transaction([leg('exchange_out', out), leg('exchange_in', inn)]);
      return res.status(200).json({ ok: true });
    }
    const plain = ['income', 'expense'].includes(cur.kind);
    // Kirim ↔ xarajat almashishi faqat mijozga bog'lanmagan oddiy yozuvda
    const kind = plain && !cur.client_id && 'kind' in body ? oneOf(body.kind, ['income', 'expense']) : cur.kind;
    const when = isoDate(body.day, { required: false }) || cur.day;
    const currency = cur.debt_id ? cur.currency : oneOf(body.currency, CURRENCIES, cur.currency);
    // Sana va valyuta o'zgarmasa, yozuvning o'z kursi qoladi
    const rate = currency === cur.currency && when === cur.day ? cur.rate : null;
    const a = await readAmount({ amount: body.amount ?? cur.amount_orig ?? cur.amount, currency, method: body.method || cur.method, rate }, when, day);
    const note = 'note' in body ? text(body.note, { max: 300, required: false }) : cur.note;
    const category = plain && 'category' in body ? text(body.category, { max: 60, required: false }) : cur.category;
    // Bitta so'rov: o'tkazmaning ikkala tomoni birga yangilanadi. Tur va kategoriya o'tkazmada o'zgarmaydi.
    await query(
      `UPDATE lifeos.money_entries SET day = $2, amount = $3, amount_orig = $4, currency = $5, method = $6, rate = $7, note = $8,
         kind = CASE WHEN id = $1 THEN $9 ELSE kind END, category = CASE WHEN id = $1 THEN $10 ELSE category END
       WHERE (id = $1 OR peer_id = $1) AND voided_at IS NULL`,
      [id, when, a.usd, a.orig, a.currency, a.method, a.rate, note, kind, category],
    );
    return res.status(200).json({ ok: true });
  }
  throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
}
