import { HttpError } from '../_lib/http.js';
import { query } from '../_lib/db.js';
import { today, addDays } from '../_lib/time.js';
import { getSettings } from './settings.js';
import { listSpaces, moneySummary, balanceOf, monthRange } from './spaces.js';

// Dashboard va 2027 maqsadlar uchun yig'ma ma'lumot. Hamma raqam mavjud yozuvlardan hisoblanadi, hech narsa qo'lda kiritilmaydi.

export const AUTO_SOURCES = {
  profit_month: 'Bu oy bizneslar sof foydasi',
  balance: 'Finance qoldig\u2018i',
  sales: "Bo'lim sotuvlari (jami)",
  stages: "Bilim: yopilgan bosqichlar",
  youtube: 'YouTube obunachilari',
  instagram: 'Instagram obunachilari',
};

function prevMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

async function goalsWithAuto(spaces, sum) {
  const goals = await query(
    `SELECT g.id, g.title, g.target_value, g.current_value, g.baseline_value, g.unit, g.target_date, g.status, g.space_id, g.auto_source
     FROM lifeos.goals g WHERE g.archived_at IS NULL AND g.status IN ('active','paused') AND g.parent_id IS NULL
     ORDER BY g.is_focus DESC, g.focus_order NULLS LAST, g.priority, g.target_date NULLS LAST, g.id`,
  );
  const byId = Object.fromEntries(spaces.map((s) => [s.id, s]));
  const finance = spaces.find((s) => s.kind === 'finance');
  for (const g of goals) {
    const space = byId[g.space_id];
    let v = null;
    if (g.auto_source === 'profit_month') v = spaces.filter((s) => s.grp === 'ish').reduce((a, s) => a + (sum[s.id]?.profit || 0), 0);
    if (g.auto_source === 'balance' && finance) v = await balanceOf(finance);
    if (g.auto_source === 'sales' && space) {
      const [r] = await query("SELECT COALESCE(SUM(qty), 0)::int AS n FROM lifeos.money_entries WHERE space_id = $1 AND kind = 'income' AND voided_at IS NULL", [space.id]);
      v = r.n;
    }
    if (g.auto_source === 'stages' && space) {
      const [r] = await query("SELECT COUNT(*)::int AS n FROM lifeos.items WHERE space_id = $1 AND kind = 'stage' AND done_at IS NOT NULL AND archived_at IS NULL", [space.id]);
      v = r.n;
    }
    if ((g.auto_source === 'youtube' || g.auto_source === 'instagram') && space) v = Number(space.settings?.[g.auto_source]) || null;
    if (v !== null) g.current_value = v;
    g.auto = v !== null;
  }
  return goals;
}

export default async function overview(req, res, [part]) {
  if (req.method !== 'GET') throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
  const settings = await getSettings();
  const day = today(settings.timezone);
  const month = day.slice(0, 7);
  const spaces = await listSpaces(day);
  const sum = await moneySummary(...monthRange(month));

  if (part === 'goals') return res.status(200).json({ goals: await goalsWithAuto(spaces, sum), sources: AUTO_SOURCES, today: day });
  if (part) throw new HttpError(404, 'Topilmadi');

  const prev = await moneySummary(...monthRange(prevMonth(month)));
  const ish = spaces.filter((s) => s.grp === 'ish');
  const profit = ish.reduce((a, s) => a + (sum[s.id]?.profit || 0), 0);
  const profitPrev = ish.reduce((a, s) => a + (prev[s.id]?.profit || 0), 0);
  const finance = spaces.find((s) => s.kind === 'finance');
  const balance = finance ? await balanceOf(finance) : null;

  // Bo'lim bo'yicha asosiy ko'rsatkich
  const [clientRows, leadRows, contentRows, stepRows] = await Promise.all([
    query("SELECT space_id, COUNT(*)::int AS n, COUNT(*) FILTER (WHERE next_payment < $1)::int AS late FROM lifeos.clients WHERE archived_at IS NULL AND status = 'active' GROUP BY space_id", [day]),
    query("SELECT space_id, COUNT(*)::int AS n FROM lifeos.leads WHERE archived_at IS NULL AND stage IN ('lead','meeting','proposal') GROUP BY space_id"),
    query("SELECT space_id, COUNT(*) FILTER (WHERE stage = 'published' AND day >= $1)::int AS week FROM lifeos.items WHERE archived_at IS NULL AND kind = 'content' GROUP BY space_id", [addDays(day, -6)]),
    query("SELECT space_id, COUNT(*)::int AS total, COUNT(done_at)::int AS done FROM lifeos.items WHERE archived_at IS NULL AND kind = 'step' GROUP BY space_id"),
  ]);
  const idx = (rows) => Object.fromEntries(rows.map((r) => [r.space_id, r]));
  const cl = idx(clientRows), ld = idx(leadRows), ct = idx(contentRows), st = idx(stepRows);

  const attention = [];
  const projects = ish.map((s) => {
    const m = sum[s.id] || { income: 0, expense: 0, profit: 0, sales: 0, ads: 0 };
    let kpi = '';
    if (s.kind === 'agency') {
      kpi = `${cl[s.id]?.n || 0} mijoz · ${ld[s.id]?.n || 0} ochiq lid`;
      if (cl[s.id]?.late) attention.push({ space: s.key, color: s.color, level: 'warn', text: `${s.name}: ${cl[s.id].late} mijozning to'lovi kechikdi` });
    } else if (s.kind === 'product') {
      const target = Number(s.settings?.target_value);
      kpi = `${m.sales}${target ? ` / ${target}` : ''} ${s.settings?.target_unit || 'sotuv'}${m.sales && m.ads ? ` · CAC $${Math.round(m.ads / m.sales)}` : ''}`;
      if (m.income > 0 && m.ads / m.income > 0.4) attention.push({ space: s.key, color: s.color, level: 'bad', text: `${s.name}: reklama xarajati tushumning ${Math.round((m.ads / m.income) * 100)}%i` });
    } else if (s.kind === 'content') {
      const plan = Number(s.settings?.weekly_plan) || 0;
      const week = ct[s.id]?.week || 0;
      kpi = `${week}${plan ? ` / ${plan}` : ''} kontent shu hafta`;
      if (plan && week < plan && new Date(day + 'T12:00:00Z').getUTCDay() >= 5) attention.push({ space: s.key, color: s.color, level: 'warn', text: `${s.name}: shu hafta ${plan} tadan ${week} ta chiqdi` });
    } else if (s.kind === 'launch') {
      const r = st[s.id];
      kpi = r?.total ? (r.done ? `${r.done} / ${r.total} bosqich` : 'hali boshlanmagan') : '';
    } else {
      kpi = `${s.open_tasks} ochiq vazifa`;
    }
    return { id: s.id, key: s.key, name: s.name, color: s.color, icon: s.icon, kind: s.kind, ...m, kpi };
  });

  const [{ overdue }] = await query("SELECT COUNT(*)::int AS overdue FROM lifeos.tasks WHERE archived_at IS NULL AND status IN ('inbox','planned','in_progress') AND due_date < $1", [day]);
  if (overdue) attention.push({ space: 'all', level: 'warn', text: `${overdue} ta vazifaning muddati o'tgan` });

  // Reja bajarilishi: oxirgi 28 kunda rejaga olingan ishlardan qanchasi bajarildi
  const plan = async (from, to) => {
    const [r] = await query(
      `SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE t.status = 'done' OR i.outcome = 'done')::int AS done
       FROM lifeos.daily_plan_items i JOIN lifeos.tasks t ON t.id = i.task_id WHERE i.day >= $1 AND i.day < $2`,
      [from, to],
    );
    return r.n ? Math.round((r.done / r.n) * 100) : null;
  };
  const planRate = await plan(addDays(day, -27), addDays(day, 1));
  const planWeek = await plan(addDays(day, -6), addDays(day, 1));

  const goals = await goalsWithAuto(spaces, sum);
  return res.status(200).json({
    today: day, month, profit, profit_prev: profitPrev, balance,
    transferred: finance ? (sum[finance.id]?.transfer_out || 0) : 0,
    plan_rate: planRate, plan_week: planWeek,
    projects, attention, goals,
  });
}
