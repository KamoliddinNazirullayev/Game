import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { money, monthName, num } from '../spaces.js';
import { Kpi, Panel, SpaceChip } from '../components/ui.jsx';

export function goalPct(g) {
  const t = Number(g.target_value);
  if (!t) return null;
  const b = Number(g.baseline_value) || 0;
  const c = Number(g.current_value) || 0;
  return Math.max(0, Math.min(100, Math.round(((c - b) / (t - b || 1)) * 100)));
}

export default function Overview() {
  const [d, setD] = useState(null);
  const [habits, setHabits] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api('overview').then(setD).catch((e) => setError(e.message));
    api('habits').then((r) => setHabits(r.habits)).catch(() => setHabits([]));
  }, []);
  if (error) return <p className="error">{error}</p>;
  if (!d) return <p className="muted">Yuklanmoqda…</p>;

  const hw = (habits || []).reduce((a, h) => ({ done: a.done + (h.week?.done || 0), target: a.target + (h.week?.target || 0) }), { done: 0, target: 0 });
  const weakest = [...(habits || [])].filter((h) => h.rate_30 !== null).sort((a, b) => a.rate_30 - b.rate_30)[0];
  const onTrack = d.goals.filter((g) => (goalPct(g) ?? 0) > 0).length;
  const day = Number(d.today.slice(8, 10));

  return (
    <div className="hub">
      <header className="hub-head">
        <div>
          <p className="eyebrow">{monthName(d.month)} · {day}-kun</p>
          <h1>Dashboard</h1>
        </div>
      </header>
      <div className="kpis">
        <Kpi label="Bizneslar sof foydasi" value={money(d.profit, { sign: true })} tone={d.profit >= 0 ? 'pos' : 'neg'} sub={`o'tgan oy ${money(d.profit_prev, { sign: true })}`} />
        <Kpi label="Shaxsiy qoldiq" value={d.balance === null ? '—' : money(d.balance)} sub={d.transferred ? `loyihalarga ${money(d.transferred)} o'tkazildi` : 'Finance'} />
        <Kpi label="Rejadagi ishlar bajarildi" value={d.plan_rate === null ? '—' : `${d.plan_rate}%`} sub={d.plan_week === null ? 'oxirgi 4 hafta' : `shu hafta ${d.plan_week}%`} />
        <Kpi label="Odatlar · shu hafta" value={hw.target ? `${Math.round((hw.done / hw.target) * 100)}%` : '—'} sub={weakest ? `eng zaif: ${weakest.name}` : `${hw.done} / ${hw.target} belgi`} />
        <Kpi label="Maqsadlar" value={`${onTrack} / ${d.goals.length}`} sub="yo'lda" />
      </div>

      <div className="hub-grid">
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
          <section className="card weekly-cta">
            <div className="grow"><h2>Haftalik xulosa</h2><p className="muted small">Nima ishladi, nima xalaqit berdi, keyingi haftaning bitta asosiy natijasi.</p></div>
            <a className="btn dark sm" href="#/review/weekly">Boshlash</a>
          </section>
        </div>
        <div className="hub-col side">
          <Panel title="Diqqat talab qiladi" right={d.attention.length ? `${d.attention.length} ta` : ''}>
            {d.attention.length === 0 ? <p className="muted small">Hammasi joyida.</p> : (
              <ul className="attention">
                {d.attention.map((a, i) => (
                  <li key={i}><a href={a.space === 'all' ? '#/all' : `#/s/${a.space}`}><i className={a.level} />{a.text}</a></li>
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
    </div>
  );
}
