import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { money, monthName, num, useSpaces, reloadSpaces, som, usd } from '../spaces.js';
import { minutesLabel } from '../format.js';
import { MainCard, pickMain } from './TodayHub.jsx';
import Sheet from '../components/Sheet.jsx';
import { Kpi, Panel, SpaceChip } from '../components/ui.jsx';

export function goalPct(g) {
  const t = Number(g.target_value);
  if (!t) return null;
  const b = Number(g.baseline_value) || 0;
  const c = Number(g.current_value) || 0;
  return Math.max(0, Math.min(100, Math.round(((c - b) / (t - b || 1)) * 100)));
}

function shortDay(iso, today) {
  const diff = Math.round((new Date(iso + 'T12:00:00Z') - new Date(today + 'T12:00:00Z')) / 86400000);
  if (diff === 0) return 'bugun';
  if (diff === 1) return 'ertaga';
  if (diff < 0) return `${-diff} kun kechikdi`;
  return `${diff} kundan keyin`;
}

export default function Overview() {
  const spaces = useSpaces() || [];
  const [d, setD] = useState(null);
  const [habits, setHabits] = useState(null);
  const [tasks, setTasks] = useState(null);
  const [plan, setPlan] = useState(null);
  const [setup, setSetup] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    api('overview').then(setD).catch((e) => setError(e.message));
    api('habits').then((r) => setHabits(r.habits)).catch(() => setHabits([]));
    api('tasks?view=today').then((r) => setTasks(r.tasks)).catch(() => setTasks([]));
    api('plan').then(setPlan).catch(() => setPlan(null));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    window.addEventListener('lifeos:changed', load);
    return () => window.removeEventListener('lifeos:changed', load);
  }, [load]);
  if (error) return <p className="error">{error}</p>;
  if (!d) return <p className="muted">Yuklanmoqda…</p>;

  const hw = (habits || []).reduce((a, h) => ({ done: a.done + (h.week?.done || 0), target: a.target + (h.week?.target || 0) }), { done: 0, target: 0 });
  const weakest = [...(habits || [])].filter((h) => h.rate_30 !== null).sort((a, b) => a.rate_30 - b.rate_30)[0];
  const onTrack = d.goals.filter((g) => (goalPct(g) ?? 0) > 0).length;
  const main = tasks ? pickMain(tasks, plan) : null;
  const finance = spaces.find((s) => s.id === d.finance_id);

  const targetPct = d.target ? Math.max(0, Math.min(100, Math.round((d.profit / d.target) * 100))) : null;
  const profitSub = d.forecast !== null
    ? `shu sur'atda oy oxiri ${money(d.forecast, { sign: true })}`
    : d.has_data.money ? "oy oxiri prognozi 7-kundan chiqadi" : "tushum kiritilmagan";
  const planDiff = d.plan_week !== null && d.plan_prev_week !== null ? d.plan_week - d.plan_prev_week : null;
  const expTotal = d.expected.reduce((a, e) => a + (Number(e.amount) || 0), 0);
  const lateCount = d.expected.filter((e) => e.late).length;
  const work = d.projects.filter((p) => p.done_month || p.minutes_month || p.income || p.expense);

  return (
    <div className="hub">
      <header className="hub-head">
        <div>
          <p className="eyebrow">{monthName(d.month)} · {d.day_num}-kun</p>
          <h1>Dashboard</h1>
        </div>
        {finance && <button className="link-btn" onClick={() => setSetup(true)}>Maqsad va xarajat ›</button>}
      </header>

      {tasks !== null && (main ? (
        <MainCard task={main} space={spaces.find((s) => s.id === main.space_id)} canPick={false} onChanged={load} />
      ) : (
        <section className="card main-card empty">
          <p className="main-eyebrow">Bugungi asosiy ish</p>
          <p className="main-title">Bugun uchun ish tanlanmagan.</p>
          <a className="btn ghost sm" href="#/today">Bugungi ishlarga o'tish</a>
        </section>
      ))}

      <div className="kpis">
        <div className="card kpi">
          <p className="kpi-label">Sof foyda · bu oy</p>
          <p className={`kpi-value ${d.profit < 0 ? 'neg' : d.profit > 0 ? 'pos' : ''}`}>
            {money(d.profit, { sign: true })}{d.target ? <span className="kpi-of"> / {money(d.target)}</span> : null}
          </p>
          {targetPct !== null && <div className="bar thin"><i style={{ width: `${targetPct}%` }} /></div>}
          <p className="kpi-sub">{d.target ? profitSub : finance ? <button className="link-btn small" onClick={() => setSetup(true)}>oylik maqsad qo'ying ›</button> : profitSub}</p>
        </div>
        <Kpi label="Pul yetadi" value={d.runway === null ? '—' : `${String(d.runway).replace('.', ',')} oy`}
          tone={d.runway !== null && d.runway < 3 ? 'neg' : ''}
          sub={d.runway === null
            ? (finance ? <button className="link-btn small" onClick={() => setSetup(true)}>oylik xarajatni kiriting ›</button> : '—')
            : `${money(d.balance)} ÷ oyiga ${money(d.spend)}`} />
        <Kpi label="Kutilayotgan pul" value={d.expected.length ? money(expTotal) : '—'}
          tone={lateCount ? 'neg' : ''}
          sub={d.expected.length ? (lateCount ? `${lateCount} ta to'lov kechikdi` : `${d.expected.length} ta to'lov · 30 kun`) : (d.has_data.clients ? "to'lov sanasi yo'q" : 'mijoz kiritilmagan')} />
        <Kpi label="Reja · shu hafta" value={d.plan_week === null ? (d.plan_rate === null ? '—' : `${d.plan_rate}%`) : `${d.plan_week}%`}
          sub={planDiff === null ? (d.plan_rate === null ? "reja hali yo'q" : 'oxirgi 4 hafta') : `o'tgan haftadan ${planDiff > 0 ? '+' : planDiff < 0 ? '\u2212' : ''}${Math.abs(planDiff)} punkt`} />
        <Kpi label="Odatlar" value={hw.target ? `${Math.round((hw.done / hw.target) * 100)}%` : '—'}
          sub={habits && habits.length === 0 ? <a href="#/s/habits">odat qo'shish ›</a> : weakest ? `eng zaif: ${weakest.name}` : `${hw.done} / ${hw.target} belgi`} />
        <Kpi label="Maqsadlar" value={d.goals.length ? `${onTrack} / ${d.goals.length}` : '—'} sub={d.goals.length ? "harakat boshlangan" : <a href="#/s/goals">maqsad qo'shish ›</a>} />
      </div>

      <div className="hub-grid dash">
        <div className="hub-col">
          <Panel title="Loyihalar · bu oy" right="o'tkazma tushum emas">
            <div className="ptable">
              <div className="prow head"><span className="pname">Loyiha</span><span>Tushum</span><span>Xarajat</span><span>Foyda</span><span className="pkpi">Asosiy ko'rsatkich</span></div>
              {d.projects.map((p) => (
                <a key={p.id} className="prow" href={`#/s/${p.key}`}>
                  <span className="pname"><SpaceChip space={p} size={22} />{p.name}</span>
                  <span className="pos">{p.income ? money(p.income) : '—'}</span>
                  <span>{p.expense ? money(p.expense) : '—'}</span>
                  <span className={p.profit < 0 ? 'neg' : p.profit > 0 ? 'pos strong' : ''}>{p.income || p.expense ? money(p.profit, { sign: true }) : '—'}</span>
                  <span className="pkpi muted">{p.kpi}</span>
                </a>
              ))}
            </div>
          </Panel>

          <Panel title="Vaqt qayerga ketyapti · bu oy" right="ish · vaqt · foyda">
            {work.length === 0 ? (
              <p className="muted small">Loyihalarda ish yopilganda yoki taymer yoqilganda shu yerda har loyiha qancha vaqt olgani va qancha foyda bergani chiqadi.</p>
            ) : (
              <div className="ttable">
                {d.projects.map((p) => {
                  const hours = p.minutes_month / 60;
                  const perHour = hours >= 1 && (p.income || p.expense) ? p.profit / hours : null;
                  const maxMin = Math.max(...d.projects.map((x) => x.minutes_month), 1);
                  return (
                    <a key={p.id} className="trow" href={`#/s/${p.key}`}>
                      <span className="pname"><SpaceChip space={p} size={20} />{p.name}</span>
                      <span className="tbar"><i style={{ width: `${Math.round((p.minutes_month / maxMin) * 100)}%`, background: p.color }} /></span>
                      <span className="muted small">{p.done_month} ish · {p.minutes_month ? minutesLabel(p.minutes_month) : '0'}</span>
                      <span className={`small ${p.profit < 0 ? 'neg' : p.profit > 0 ? 'pos' : 'muted'}`}>{perHour !== null ? `${money(perHour, { sign: true })}/soat` : p.income || p.expense ? money(p.profit, { sign: true }) : '—'}</span>
                    </a>
                  );
                })}
              </div>
            )}
          </Panel>

          <section className="card weekly-cta">
            <div className="grow"><h2>Haftalik xulosa</h2><p className="muted small">Nima ishladi, nima xalaqit berdi, keyingi haftaning bitta asosiy natijasi.</p></div>
            <a className="btn dark sm" href="#/review/weekly">Boshlash</a>
          </section>
        </div>
        <div className="hub-col side">
          <Panel title="Diqqat talab qiladi" right={d.attention.length ? `${d.attention.length} ta` : ''}>
            {d.attention.length > 0 ? (
              <ul className="attention">
                {d.attention.map((a, i) => (
                  <li key={i}><a href={a.space === 'all' ? '#/all' : `#/s/${a.space}`}><i className={a.level} />{a.text}</a></li>
                ))}
              </ul>
            ) : !d.has_data.money && !d.has_data.clients ? (
              <p className="muted small">Ma'lumot hali yetarli emas. Tushum, xarajat va mijozlarni kiritsangiz, kechikkan to'lovlar, ortiqcha reklama xarajati va maqsaddan orqada qolish shu yerda chiqadi.</p>
            ) : <p className="muted small">Hozircha shoshilinch narsa yo'q.</p>}
          </Panel>

          <Panel title="Kutilayotgan pul" right={d.expected.length ? money(expTotal) : ''}>
            {d.expected.length === 0 ? (
              <p className="muted small">{d.has_data.clients ? "Mijozlarga keyingi to'lov sanasini qo'ysangiz, shu yerda kim, qachon va qancha to'lashi chiqadi." : "Agentlik bo'limlariga mijoz qo'shsangiz, kim, qachon va qancha to'lashi shu yerda chiqadi."}</p>
            ) : (
              <ul className="expected">
                {d.expected.map((e) => (
                  <li key={e.id}><a href={`#/s/${e.space_key}/${e.id}`}>
                    <SpaceChip space={{ color: e.color, icon: e.icon, name: e.space_name }} size={20} />
                    <span className="grow">{e.name}</span>
                    <span className={`small ${e.late ? 'neg' : 'muted'}`}>{shortDay(e.day, d.today)}</span>
                    <b title={e.currency === 'uzs' && e.amount ? `≈ ${usd(e.amount)}` : undefined}>{e.amount_orig ? (e.currency === 'uzs' ? som(e.amount_orig) : usd(e.amount_orig)) : '—'}</b>
                  </a></li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Maqsadlar" right={<a href="#/s/goals">hammasi ›</a>}>
            {d.goals.length === 0 ? <p className="muted small"><a href="#/s/goals">Maqsad qo'shish ›</a></p> : (
              <ul className="goal-mini">
                {d.goals.slice(0, 5).map((g) => {
                  const pct = goalPct(g);
                  return (
                    <li key={g.id}><a href={`#/goals/${g.id}`}><span className="grow">{g.title}</span><span className="muted small">{pct === null ? (g.current_value !== null ? num(g.current_value) : '') : `${pct}%`}</span></a></li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      {setup && finance && <SetupSheet finance={finance} onClose={() => setSetup(false)} onSaved={() => { setSetup(false); load(); }} />}
    </div>
  );
}

function SetupSheet({ finance, onClose, onSaved }) {
  const [target, setTarget] = useState(finance.settings?.profit_target ?? '');
  const [spend, setSpend] = useState(finance.settings?.monthly_spend ?? '');
  const [busy, setBusy] = useState(false);
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api(`spaces/${finance.id}`, { method: 'PATCH', body: { settings: { profit_target: target === '' ? null : Number(target), monthly_spend: spend === '' ? null : Number(spend) } } });
      await reloadSpaces();
      onSaved();
    } finally { setBusy(false); }
  }
  return (
    <Sheet title="Oylik maqsad va xarajat" onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label>Bizneslardan oylik sof foyda maqsadi, $
          <input type="number" inputMode="decimal" min="0" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="masalan 3000" />
        </label>
        <label>Oylik shaxsiy xarajat, $
          <input type="number" inputMode="decimal" min="0" value={spend} onChange={(e) => setSpend(e.target.value)} placeholder="masalan 1000" />
        </label>
        <p className="muted small">Finance'da xarajat yozuvlari to'plangach, xarajat oxirgi 3 oy o'rtachasidan avtomatik olinadi.</p>
        <button className="btn" disabled={busy}>Saqlash</button>
      </form>
    </Sheet>
  );
}
