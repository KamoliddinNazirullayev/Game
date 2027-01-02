import { HttpError } from '../_lib/http.js';
import { query } from '../_lib/db.js';
import { today, addDays } from '../_lib/time.js';
import { getSettings } from './settings.js';
import { listSpaces, moneySummary, balanceOf, monthRange, clientsWithStatus, cashBy, ACC_DAY } from './spaces.js';
import { notClosed } from '../_lib/closed.js';

// Dashboard va 2027 maqsadlar uchun yig'ma ma'lumot. Hamma raqam mavjud yozuvlardan hisoblanadi, hech narsa qo'lda kiritilmaydi.

export const AUTO_SOURCES = {
  profit_month: 'Bu oy bizneslar sof foydasi',
  balance: 'Finance qoldig\u2018i',
  sales: "Bo'lim sotuvlari (jami)",
  stages: "Bilim: yopilgan bosqichlar",
  youtube: 'YouTube obunachilari',
  instagram: 'Instagram obunachilari',
};

const usd = (v) => `$${Math.round(v).toLocaleString('en-US').replace(/,/g, ' ')}`;

function prevMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

async function goalsWithAuto(spaces, sum, ishAll) {
  const goals = await query(
    `SELECT g.id, g.title, g.target_value, g.current_value, g.baseline_value, g.unit, g.target_date, g.status, g.space_id, g.auto_source
     FROM lifeos.goals g WHERE ${notClosed('g.space_id')} AND g.archived_at IS NULL AND g.status IN ('active','paused') AND g.parent_id IS NULL
     ORDER BY g.is_focus DESC, g.focus_order NULLS LAST, g.priority, g.target_date NULLS LAST, g.id`,
  );
  const byId = Object.fromEntries(spaces.map((s) => [s.id, s]));
  const finance = spaces.find((s) => s.kind === 'finance');
  for (const g of goals) {
    const space = byId[g.space_id];
    let v = null;
    if (g.auto_source === 'profit_month') v = ishAll.reduce((a, s) => a + (sum[s.id]?.profit || 0), 0);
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
  // Yopilgan loyiha ro'yxatlarda yo'q, lekin uning puli oy foydasi va o'tgan oy bilan solishtirishda qoladi
  const ishAll = (await listSpaces(day, { archived: true })).filter((s) => s.grp === 'ish');

  if (part === 'goals') return res.status(200).json({ goals: await goalsWithAuto(spaces, sum, ishAll), sources: AUTO_SOURCES, today: day });
  if (part) throw new HttpError(404, 'Topilmadi');

  const prev = await moneySummary(...monthRange(prevMonth(month)));
  const ish = ishAll.filter((s) => !s.archived_at || sum[s.id]?.income || sum[s.id]?.expense);
  const profit = ishAll.reduce((a, s) => a + (sum[s.id]?.profit || 0), 0);
  const profitPrev = ishAll.reduce((a, s) => a + (prev[s.id]?.profit || 0), 0);
  const finance = spaces.find((s) => s.kind === 'finance');
  const balance = finance ? await balanceOf(finance) : null;

  // Bo'lim bo'yicha asosiy ko'rsatkich
  const allClients = await clientsWithStatus(day);
  const [contentRows, stepRows] = await Promise.all([
    query("SELECT space_id, COUNT(*) FILTER (WHERE stage = 'published' AND day >= $1)::int AS week FROM lifeos.items WHERE archived_at IS NULL AND kind = 'content' GROUP BY space_id", [addDays(day, -6)]),
    query("SELECT space_id, COUNT(*)::int AS total, COUNT(*) FILTER (WHERE stage = 'published')::int AS done FROM lifeos.items WHERE archived_at IS NULL AND kind = 'episode' GROUP BY space_id"),
  ]);
  const idx = (rows) => Object.fromEntries(rows.map((r) => [r.space_id, r]));
  const ct = idx(contentRows), st = idx(stepRows);

  const attention = [];
  const projects = ish.map((s) => {
    const m = sum[s.id] || { income: 0, expense: 0, profit: 0, sales: 0, ads: 0 };
    let kpi = '';
    if (s.archived_at) {
      kpi = 'yopilgan';
    } else if (s.kind === 'agency') {
      const mine = allClients.filter((c) => c.space_id === s.id && c.status === 'active');
      const late = mine.filter((c) => c.pay_status === 'late');
      const waiting = mine.filter((c) => ['upcoming', 'today', 'partial'].includes(c.pay_status));
      kpi = `${mine.length} loyiha${late.length ? ` · ${late.length} kechikdi` : waiting.length ? ` · ${waiting.length} kutilmoqda` : mine.length ? ' · hammasi to\u2018lagan' : ''}`;
      if (late.length) attention.push({ space: s.key, color: s.color, level: 'warn', text: `${s.name}: ${late.map((c) => c.name).slice(0, 3).join(', ')} to'lovi kechikdi` });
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
      kpi = r?.total ? `${r.total} epizod · ${r.done} chiqdi` : 'hali boshlanmagan';
    } else {
      kpi = `${s.open_tasks} ochiq vazifa`;
    }
    return { id: s.id, key: s.key, name: s.name, color: s.color, icon: s.icon, kind: s.kind, ...m, kpi };
  });

  const [{ overdue }] = await query(`SELECT COUNT(*)::int AS overdue FROM lifeos.tasks t WHERE ${notClosed('t.space_id')} AND archived_at IS NULL AND status IN ('inbox','planned','in_progress') AND due_date < $1`, [day]);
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
  const planPrevWeek = await plan(addDays(day, -13), addDays(day, -6));

  // Oylik maqsad va oy oxiri prognozi. Prognoz faqat 7-kundan keyin va bu oy yozuv bo'lsa.
  const fs = finance?.settings || {};
  const target = Number(fs.profit_target) || null;
  const dayNum = Number(day.slice(8, 10));
  const [y, mo] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const [{ n: monthEntries }] = await query(
    `SELECT COUNT(*)::int AS n FROM lifeos.money_entries m JOIN lifeos.spaces s ON s.id = m.space_id WHERE m.voided_at IS NULL AND s.grp = 'ish' AND m.kind IN ('income','expense') AND ${ACC_DAY('m.')} >= $1 AND ${ACC_DAY('m.')} < $2`,
    monthRange(month),
  );
  const forecast = dayNum >= 7 && monthEntries > 0 ? Math.round((profit / dayNum) * daysInMonth) : null;

  // Kutilayotgan pul: faol loyihalarning to'lanmagan oyi (kechikkan yoki 30 kun ichida)
  const expected = allClients
    .filter((c) => c.status === 'active' && c.due_date && c.due_date <= addDays(day, 30) && !['paid_ahead'].includes(c.pay_status))
    .map((c) => ({
      id: c.id, name: c.name, day: c.due_date, late: c.pay_status === 'late', amount: c.fee_usd,
      amount_orig: c.due_period === month ? c.left_orig : Number(c.monthly_fee) || null, currency: c.currency, method: c.method,
      space_key: c.space_key, space_name: c.space_name, color: c.space_color, icon: c.space_icon,
    }))
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));

  // Pul necha oyga yetadi: oxirgi 3 to'liq oydagi shaxsiy xarajat o'rtachasi (o'tkazmalar kirmaydi), bo'lmasa qo'lda kiritilgani
  let spend = null, spendSource = null;
  if (finance) {
    const [r] = await query(
      `SELECT COUNT(DISTINCT to_char(day, 'YYYY-MM'))::int AS months, COALESCE(SUM(amount), 0)::float AS total
       FROM lifeos.money_entries WHERE voided_at IS NULL AND space_id = $1 AND kind = 'expense' AND day >= $2 AND day < $3`,
      [finance.id, monthRange(prevMonth(prevMonth(prevMonth(month))))[0], monthRange(month)[0]],
    );
    if (r.months > 0 && r.total > 0) { spend = Math.round(r.total / r.months); spendSource = `oxirgi ${r.months} oy o'rtachasi`; }
    else if (Number(fs.monthly_spend) > 0) { spend = Number(fs.monthly_spend); spendSource = "siz kiritgan"; }
  }
  const runway = spend && balance !== null ? Math.max(0, Math.round((balance / spend) * 10) / 10) : null;

  // Vaqt qayerga ketyapti: bu oy har loyihada yopilgan ishlar va yozilgan vaqt
  const [doneRows, timeRows] = await Promise.all([
    query(
      `SELECT space_id, COUNT(*)::int AS n FROM lifeos.tasks
       WHERE space_id IS NOT NULL AND status = 'done' AND completed_at >= $1::date AND completed_at < $2::date GROUP BY space_id`,
      monthRange(month),
    ),
    query(
      `SELECT t.space_id, SUM(e.minutes)::int AS minutes FROM lifeos.time_entries e JOIN lifeos.tasks t ON t.id = e.task_id
       WHERE t.space_id IS NOT NULL AND e.day >= $1 AND e.day < $2 GROUP BY t.space_id`,
      monthRange(month),
    ),
  ]);
  const dn = idx(doneRows), tm = idx(timeRows);
  for (const p of projects) {
    p.done_month = dn[p.id]?.n || 0;
    p.minutes_month = tm[p.id]?.minutes || 0;
  }
  if (target && forecast !== null && forecast < target) attention.unshift({ space: finance?.key || 'all', level: 'warn', text: `Shu sur'atda oy oxiri ${usd(forecast)}, maqsaddan ${usd(target - forecast)} kam` });
  if (runway !== null && runway < 3) attention.unshift({ space: finance.key, level: runway < 1.5 ? 'bad' : 'warn', text: runway === 0 ? 'Shaxsiy qoldiq tugagan' : `Shaxsiy pul ${String(runway).replace('.', ',')} oyga yetadi` });
  const [{ n: anyMoney }] = await query('SELECT COUNT(*)::int AS n FROM lifeos.money_entries WHERE voided_at IS NULL');
  const [{ n: anyClients }] = await query("SELECT COUNT(*)::int AS n FROM lifeos.clients WHERE archived_at IS NULL");

  const goals = await goalsWithAuto(spaces, sum, ishAll);
  return res.status(200).json({
    today: day, month, profit, profit_prev: profitPrev, balance,
    transferred: finance ? (sum[finance.id]?.transfer_out || 0) : 0,
    plan_rate: planRate, plan_week: planWeek, plan_prev_week: planPrevWeek,
    target, forecast, day_num: dayNum, days_in_month: daysInMonth,
    expected, cash: finance ? await cashBy(finance.id) : [], spend, spend_source: spendSource, runway,
    finance_id: finance?.id || null, finance_key: finance?.key || null,
    has_data: { money: anyMoney > 0, clients: anyClients > 0, goals: goals.length > 0 },
    projects, attention, goals,
  });
}
