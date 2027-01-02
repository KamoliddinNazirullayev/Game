import { HttpError, text, int, num, isoDate, oneOf } from '../_lib/http.js';
import { query } from '../_lib/db.js';
import { GOAL_SUGGESTIONS, FOCUS_SUGGESTIONS } from '../_lib/goalSuggestions.js';
import { listProjects } from './projects.js';
import { readiness } from '../_lib/goalReadiness.js';
import { notClosed } from '../_lib/closed.js';

const ALL_SUGGESTIONS = [...GOAL_SUGGESTIONS, ...FOCUS_SUGGESTIONS];
const LEVELS = ['long_term', 'milestone'];
export const MAX_FOCUS = 3;

const STATUSES = ['active', 'paused', 'achieved', 'dropped'];
const AUTO_SOURCE_KEYS = ['profit_month', 'balance', 'sales', 'stages', 'youtube', 'instagram'];

// Joriy qiymat: metrikaga bog'langan bo'lsa, metrikaning oxirgi (bekor qilinmagan) qiymati, aks holda qo'lda kiritilgani
const LIST_SQL = `
  SELECT g.id, g.area_id, a.key AS area_key, a.name AS area_name, g.parent_id, p.title AS parent_title,
    g.title, g.description, g.start_date, g.target_date, g.metric_id, mt.name AS metric_name, mt.value_type AS metric_value_type,
    g.target_value, g.baseline_value, COALESCE(mt.unit, g.unit) AS unit, g.unit AS own_unit, g.status, g.priority,
    g.confirmed_at, g.completed_at, g.created_at, g.suggestion_key, g.space_id, g.auto_source, g.level, g.is_focus, g.focus_order, g.review_date, g.measure,
    CASE WHEN g.metric_id IS NULL THEN g.current_value ELSE lv.value END AS current_value,
    CASE WHEN g.metric_id IS NULL THEN NULL ELSE lv.measured_on END AS current_on,
    (SELECT COUNT(*)::int FROM lifeos.projects pr WHERE pr.goal_id = g.id AND pr.archived_at IS NULL AND pr.status NOT IN ('done','dropped')) AS open_projects,
    (SELECT COUNT(*)::int FROM lifeos.goals c WHERE c.parent_id = g.id AND c.archived_at IS NULL) AS children,
    (SELECT COUNT(*)::int FROM lifeos.tasks t WHERE t.goal_id = g.id AND t.archived_at IS NULL AND t.status IN ('inbox','planned','in_progress')) AS open_tasks
  FROM lifeos.goals g
  JOIN lifeos.life_areas a ON a.id = g.area_id
  LEFT JOIN lifeos.goals p ON p.id = g.parent_id
  LEFT JOIN lifeos.metrics mt ON mt.id = g.metric_id
  LEFT JOIN LATERAL (
    SELECT value, measured_on FROM lifeos.metric_values v
    WHERE v.metric_id = g.metric_id AND v.voided_at IS NULL ORDER BY measured_on DESC, id DESC LIMIT 1
  ) lv ON true
  WHERE g.archived_at IS NULL`;

/** Progress 0..1: boshlang'ich qiymatdan maqsadgacha bosib o'tilgan ulush. Ma'lumot yetmasa null (taxmin qilinmaydi). */
export function progressOf(g) {
  const cur = g.current_value, target = g.target_value;
  if (cur === null || cur === undefined || target === null || target === undefined) return null;
  const base = g.baseline_value ?? 0;
  if (target === base) return cur === target ? 1 : null;
  return Math.max(0, Math.min(1, (cur - base) / (target - base)));
}

const withProgress = (g) => ({ ...g, progress: progressOf(g), readiness: readiness(g) });

export async function listGoals({ areaId, status } = {}) {
  const params = [];
  let where = '';
  if (areaId) { params.push(areaId); where += ` AND g.area_id = $${params.length}`; }
  if (status === 'open') where += ` AND g.status IN ('active','paused')`;
  else if (status === 'focus') where += ` AND g.is_focus AND g.status IN ('active','paused')`;
  else if (status) { params.push(status); where += ` AND g.status = $${params.length}`; }
  if (status === 'open' || status === 'focus' || status === 'active') where += ` AND ${notClosed('g.space_id')}`;
  const rows = await query(`${LIST_SQL}${where} ORDER BY g.is_focus DESC, g.focus_order NULLS LAST, a.sort_order, g.priority, g.target_date NULLS LAST, g.id`, params);
  return rows.map(withProgress);
}

async function getGoal(id) {
  const [g] = await query(`${LIST_SQL} AND g.id = $1`, [id]);
  if (!g) throw new HttpError(404, 'Maqsad topilmadi');
  return withProgress(g);
}

async function suggestionsLeft() {
  const [done] = await query("SELECT value FROM lifeos.settings WHERE key = 'goal_suggestions_done'");
  const used = new Set([...(done?.value || []), ...(await query('SELECT suggestion_key FROM lifeos.goals WHERE suggestion_key IS NOT NULL')).map((r) => r.suggestion_key)]);
  return ALL_SUGGESTIONS.filter((s) => !used.has(s.key));
}

async function markSuggestion(key) {
  await query(
    `INSERT INTO lifeos.settings (key, value) VALUES ('goal_suggestions_done', jsonb_build_array($1::text))
     ON CONFLICT (key) DO UPDATE SET value = CASE WHEN lifeos.settings.value ? $1 THEN lifeos.settings.value ELSE lifeos.settings.value || jsonb_build_array($1::text) END, updated_at = now()`,
    [key],
  );
}

async function readFields(body, current) {
  const has = (k) => !current || k in body;
  const f = {};
  if (!current && !body.area_id) {
    // Yangi tuzilmada maqsad bo'limga bog'lanadi; yo'nalish ichki maydon, berilmasa birinchisi olinadi
    const [first] = await query('SELECT id FROM lifeos.life_areas WHERE archived_at IS NULL ORDER BY sort_order, id LIMIT 1');
    body = { ...body, area_id: first?.id };
  }
  if (has('space_id')) f.space_id = body.space_id ? int(body.space_id, 1, 1e9) : null;
  if (has('auto_source')) f.auto_source = body.auto_source ? oneOf(body.auto_source, AUTO_SOURCE_KEYS) : null;
  if (has('area_id')) {
    f.area_id = int(body.area_id, 1, 1e9);
    const [a] = await query('SELECT id FROM lifeos.life_areas WHERE id = $1 AND archived_at IS NULL', [f.area_id]);
    if (!a) throw new HttpError(400, "Yo'nalish topilmadi");
  }
  if (has('title')) f.title = text(body.title, { max: 160 });
  if (has('description')) f.description = text(body.description, { max: 2000, required: false });
  if (has('start_date')) f.start_date = isoDate(body.start_date, { required: false });
  if (has('target_date')) f.target_date = isoDate(body.target_date, { required: false });
  if (has('priority')) f.priority = body.priority === undefined ? 2 : int(body.priority, 1, 3);
  if (has('target_value')) f.target_value = num(body.target_value, { required: false });
  if (has('baseline_value')) f.baseline_value = num(body.baseline_value, { required: false });
  if (has('current_value')) f.current_value = num(body.current_value, { required: false });
  if (has('unit')) f.unit = text(body.unit, { max: 20, required: false });
  if (has('measure')) f.measure = text(body.measure, { max: 200, required: false });
  if (has('review_date')) f.review_date = isoDate(body.review_date, { required: false });
  if (has('level')) f.level = oneOf(body.level ?? (body.parent_id ? 'milestone' : 'long_term'), LEVELS);
  if (has('status')) f.status = oneOf(body.status, STATUSES, current ? undefined : 'active');
  if (has('metric_id')) {
    f.metric_id = body.metric_id ? int(body.metric_id, 1, 1e9) : null;
    if (f.metric_id) {
      const [m] = await query('SELECT id FROM lifeos.metrics WHERE id = $1 AND archived_at IS NULL', [f.metric_id]);
      if (!m) throw new HttpError(400, 'Metrika topilmadi');
    }
  }
  if (has('parent_id')) {
    f.parent_id = body.parent_id ? int(body.parent_id, 1, 1e9) : null;
    if (f.parent_id) {
      if (current && f.parent_id === current.id) throw new HttpError(400, "Maqsad o'zining ota-maqsadi bo'lolmaydi");
      const [p] = await query('SELECT id, parent_id FROM lifeos.goals WHERE id = $1 AND archived_at IS NULL', [f.parent_id]);
      if (!p) throw new HttpError(400, 'Ota-maqsad topilmadi');
      // Bitta daraja: ota-maqsadning o'zi bola bo'lmasin, bolasi bor maqsad esa bola bo'lmasin
      if (p.parent_id) throw new HttpError(400, "Faqat bitta daraja: tanlangan maqsadning o'zi boshqa maqsadga tegishli");
      if (current?.children) throw new HttpError(400, "Bu maqsadning o'z bola-maqsadlari bor");
    }
  }
  // Ota-maqsadga bog'langan maqsad bosqich bo'ladi, ota-maqsad esa uzoq muddatli
  if (f.parent_id || (!('parent_id' in f) && current?.parent_id)) {
    if (f.level === 'long_term') throw new HttpError(400, "Ota-maqsadga bog'langan maqsad bosqich (milestone) bo'ladi");
    if ('parent_id' in f) f.level = 'milestone';
  }
  const start = f.start_date ?? current?.start_date, end = f.target_date ?? current?.target_date;
  if (start && end && end < start) throw new HttpError(400, "Muddat boshlanish sanasidan oldin bo'lolmaydi");
  return f;
}

export default async function goals(req, res, [idPart, action]) {
  if (idPart === 'suggestions') {
    if (req.method === 'GET') return res.status(200).json({ suggestions: await suggestionsLeft() });
    if (req.method === 'POST' && action) {
      // Taklifni rad etish: ro'yxatdan yo'qoladi, maqsad yaratilmaydi
      if (!ALL_SUGGESTIONS.some((s) => s.key === action)) throw new HttpError(404, 'Taklif topilmadi');
      await markSuggestion(action);
      return res.status(200).json({ suggestions: await suggestionsLeft() });
    }
    throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
  }

  if (!idPart) {
    if (req.method === 'GET') {
      const areaId = req.query.area_id ? int(req.query.area_id, 1, 1e9) : undefined;
      const status = req.query.status ? oneOf(req.query.status, [...STATUSES, 'open', 'focus']) : undefined;
      return res.status(200).json({ goals: await listGoals({ areaId, status }) });
    }
    if (req.method === 'POST') {
      const body = req.body || {};
      const f = await readFields(body);
      const suggestionKey = body.suggestion_key && ALL_SUGGESTIONS.some((s) => s.key === body.suggestion_key) ? body.suggestion_key : null;
      // Metrikaga bog'langan va boshlang'ich qiymat berilmagan bo'lsa: metrikaning hozirgi qiymati
      if (f.metric_id && f.baseline_value === null) {
        const [lv] = await query('SELECT value FROM lifeos.metric_values WHERE metric_id = $1 AND voided_at IS NULL ORDER BY measured_on DESC, id DESC LIMIT 1', [f.metric_id]);
        f.baseline_value = lv?.value ?? null;
      }
      const [row] = await query(
        `INSERT INTO lifeos.goals (area_id, parent_id, title, description, start_date, target_date, metric_id, target_value, baseline_value,
           current_value, unit, status, priority, confirmed_at, suggestion_key, completed_at, level, measure, review_date)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13, now(), $14, CASE WHEN $12 = 'achieved' THEN now() END, $15, $16, $17) RETURNING id`,
        [f.area_id, f.parent_id, f.title, f.description, f.start_date, f.target_date, f.metric_id, f.target_value, f.baseline_value,
          f.metric_id ? null : f.current_value, f.unit, f.status, f.priority, suggestionKey, f.level, f.measure, f.review_date],
      );
      if (f.space_id || f.auto_source) await query('UPDATE lifeos.goals SET space_id = $2, auto_source = $3 WHERE id = $1', [row.id, f.space_id, f.auto_source]);
      if (suggestionKey) await markSuggestion(suggestionKey);
      return res.status(201).json({ goal: await getGoal(row.id) });
    }
    throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
  }

  const id = int(idPart, 1, 1e9);
  if (action === 'focus') {
    // Faol fokus: faqat tekshiruvdan o'tgan maqsad, ko'pi bilan 3 ta
    const goal = await getGoal(id);
    if (req.method === 'DELETE') {
      await query('UPDATE lifeos.goals SET is_focus = false, focus_order = NULL, updated_at = now() WHERE id = $1', [id]);
      return res.status(200).json({ goal: await getGoal(id) });
    }
    if (req.method !== 'POST') throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
    if (goal.is_focus) return res.status(200).json({ goal });
    if (!['active', 'paused'].includes(goal.status)) throw new HttpError(400, 'Faqat faol maqsad fokusga olinadi');
    if (goal.status === 'paused') throw new HttpError(400, "To'xtatilgan maqsadni avval faollashtiring");
    if (!goal.readiness.ready) {
      return res.status(400).json({ error: 'Maqsad hali to\u2018liq emas', missing: goal.readiness.missing });
    }
    const [{ n, mx }] = await query(
      `SELECT COUNT(*) FILTER (WHERE ${notClosed('g.space_id')})::int AS n, COALESCE(MAX(focus_order), 0)::int AS mx FROM lifeos.goals g WHERE is_focus AND archived_at IS NULL AND status IN ('active','paused')`,
    );
    if (n >= MAX_FOCUS) throw new HttpError(409, `Faol fokus ko'pi bilan ${MAX_FOCUS} ta. Avval bittasini fokusdan oling.`);
    await query('UPDATE lifeos.goals SET is_focus = true, focus_order = $2, updated_at = now() WHERE id = $1', [id, mx + 1]);
    return res.status(200).json({ goal: await getGoal(id) });
  }
  if (action) throw new HttpError(404, 'Topilmadi');

  if (req.method === 'GET') {
    const goal = await getGoal(id);
    const [children, projects] = await Promise.all([
      query(`${LIST_SQL} AND g.parent_id = $1 ORDER BY g.priority, g.id`, [id]),
      listProjects({ goalId: id }),
    ]);
    return res.status(200).json({ goal, children: children.map(withProgress), projects });
  }
  if (req.method === 'PATCH') {
    const current = await getGoal(id);
    const f = await readFields(req.body || {}, current);
    if ('metric_id' in f && f.metric_id) f.current_value = null;
    if ('status' in f) f.completed_at = f.status === 'achieved' ? (current.completed_at || new Date().toISOString()) : null;
    // Erishilgan yoki voz kechilgan maqsad fokusda qolmaydi
    if ('status' in f && ['achieved', 'dropped'].includes(f.status)) { f.is_focus = false; f.focus_order = null; }
    const keys = Object.keys(f);
    if (keys.length) {
      await query(
        `UPDATE lifeos.goals SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = now() WHERE id = $1`,
        [id, ...keys.map((k) => f[k])],
      );
    }
    return res.status(200).json({ goal: await getGoal(id) });
  }
  if (req.method === 'DELETE') {
    await getGoal(id);
    const [{ n }] = await query('SELECT COUNT(*)::int AS n FROM lifeos.goals WHERE parent_id = $1 AND archived_at IS NULL', [id]);
    if (n) throw new HttpError(409, "Avval bola-maqsadlarni arxivlang yoki boshqa maqsadga o'tkazing");
    await query('UPDATE lifeos.goals SET archived_at = now(), is_focus = false, focus_order = NULL, updated_at = now() WHERE id = $1', [id]);
    return res.status(200).json({ ok: true });
  }
  throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
}
