import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { minutesLabel, shortDate } from '../format.js';

const PACE = {
  on_track: ["Yo'lda", 'ok'],
  behind: ['Orqada', 'bad'],
  overdue: ["Muddati o'tgan", 'bad'],
  done: ['Bajarildi', 'ok'],
};
const pctLabel = (x) => (x === null || x === undefined ? '—' : `${Math.round(x * 100)}%`);

/** Umumiy ko'rinish: bugun, so'nggi haftalar trendi, yo'nalishlar muvozanati va maqsadlar sur'ati. */
export default function Dashboard() {
  const [data, setData] = useState(null);
  const [weeks, setWeeks] = useState(8);
  const [error, setError] = useState('');

  useEffect(() => { api(`analytics?weeks=${weeks}`).then(setData).catch((e) => setError(e.message)); }, [weeks]);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Yuklanmoqda…</p>;
  const t = data.today_stats;
  const w = data.weeks;
  const label = (x) => shortDate(x.week);

  return (
    <>
      <a className="card today-card plain-link" href="#/today">
        <div className="row between"><h2>Bugun</h2><span className="muted small">Bugun sahifasi ›</span></div>
        <div className="review-stats">
          <Stat label="Reja" value={t.planned ? `${t.done}/${t.planned}` : '—'} />
          <Stat label="Asosiy ishlar" value={t.mit ? `${t.mit_done}/${t.mit}` : '—'} />
          <Stat label="Fokus" value={t.focus_min ? minutesLabel(t.focus_min) : '—'} />
          <Stat label="Odatlar" value={t.habits_due ? `${t.habits_done}/${t.habits_due}` : '—'} />
        </div>
      </a>

      <div className="row between section-head">
        <h2>Trendlar</h2>
        <div className="seg">
          {[8, 12, 26].map((n) => <button key={n} className={weeks === n ? 'on' : ''} onClick={() => setWeeks(n)}>{n} hafta</button>)}
        </div>
      </div>
      <div className="trend-grid">
        <Trend title="Fokus vaqti" items={w} value={(x) => x.focus_min} format={(v) => minutesLabel(v)} label={label} />
        <Trend title="Bajarilgan vazifalar" items={w} value={(x) => x.tasks_done} format={(v) => String(v)} label={label} />
        <Trend title="Reja bajarilishi" items={w} value={(x) => x.plan_rate} format={pctLabel} label={label} max={1} />
        <Trend title="Odatlar izchilligi" items={w} value={(x) => x.habit_rate} format={pctLabel} label={label} max={1} />
        <Trend title="O'rtacha energiya" items={w} value={(x) => x.avg_energy} format={(v) => (v === null ? '—' : String(v))} label={label} max={10} />
        <Trend title="O'rtacha kayfiyat" items={w} value={(x) => x.avg_mood} format={(v) => (v === null ? '—' : String(v))} label={label} max={10} />
      </div>
      <p className="muted small">Bo'sh ustun: o'sha haftada ma'lumot yozilmagan. Joriy hafta hali tugamagan.</p>

      <section className="card">
        <h2>Yo'nalishlar muvozanati</h2>
        <p className="muted small">Oxirgi faollik (vazifa, vaqt, odat yoki o'lchov) va so'nggi 28 kunlik vaqt ulushi.</p>
        <div className="list">
          {data.areas.map((a) => {
            const stale = a.days_since === null || a.days_since >= 7;
            return (
              <div className="area-week" key={a.id}>
                <div className="row between">
                  <a className={`plain-link ${stale ? 'stale' : ''}`} href={`#/areas/${a.key}`}>{a.name}</a>
                  <span className={`small ${stale ? 'warn-text' : 'muted'}`}>
                    {a.last_activity === null ? 'faollik yo\u2018q' : a.days_since === 0 ? 'bugun' : `${a.days_since} kun oldin`}
                    {a.minutes_28d ? ` · ${minutesLabel(a.minutes_28d)} (${Math.round(a.share_28d * 100)}%)` : ''}
                  </span>
                </div>
                <div className="bar"><span style={{ width: `${Math.round(a.share_28d * 100)}%` }} /></div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card">
        <h2>Maqsadlar sur'ati</h2>
        {data.goals.length === 0 ? <p className="muted small">Faol maqsad yo'q.</p> : (
          <div className="list">
            {data.goals.map((g) => {
              const [lbl, cls] = PACE[g.pace] || ['Aniqlanmagan', ''];
              return (
                <a className="goal-pace plain-link" key={g.id} href={`#/goals/${g.id}`}>
                  <div className="row between">
                    <span className="grow">{g.title}</span>
                    <span className={`tag ${cls}`}>{g.pace ? lbl : g.progress === null ? "ma'lumot yo'q" : "muddat yo'q"}</span>
                  </div>
                  <div className="pace-bar">
                    <span className="fill" style={{ width: `${Math.round((g.progress || 0) * 100)}%` }} />
                    {g.expected !== null && <span className="expected" style={{ left: `${Math.round(g.expected * 100)}%` }} title="Vaqt bo'yicha kutilgan" />}
                  </div>
                  <div className="muted small">
                    {g.area_name} · progress {pctLabel(g.progress)}{g.expected !== null ? ` · vaqt bo'yicha kutilgan ${pctLabel(g.expected)}` : ''}{g.target_date ? ` · muddat ${shortDate(g.target_date)}` : ''}
                  </div>
                </a>
              );
            })}
          </div>
        )}
        <p className="muted small">Kutilgan ulush: boshlanishdan muddatgacha o'tgan vaqt. Progress undan 10 foiz punktdan ko'p past bo'lsa, "Orqada".</p>
      </section>
    </>
  );
}

function Stat({ label, value }) {
  return <div><p className="stat">{value}</p><p className="muted small">{label}</p></div>;
}

/** Haftalik ustunli grafik. null qiymat bo'sh ustun sifatida ko'rsatiladi (nol emas). */
function Trend({ title, items, value, format, label, max }) {
  const vals = items.map(value);
  const top = max ?? Math.max(1, ...vals.filter((v) => v !== null));
  const last = vals.at(-1);
  const prevVals = vals.slice(0, -1).filter((v) => v !== null);
  const prevAvg = prevVals.length ? prevVals.reduce((s, v) => s + v, 0) / prevVals.length : null;
  return (
    <section className="card trend">
      <div className="row between">
        <h3>{title}</h3>
        <span className="small">{format(last)}</span>
      </div>
      <div className="bars" role="img" aria-label={`${title}: ${items.map((x, i) => `${label(x)} ${format(vals[i])}`).join(', ')}`}>
        {vals.map((v, i) => (
          <span key={items[i].week} className={`b ${v === null ? 'empty' : ''} ${i === vals.length - 1 ? 'cur' : ''}`}
            style={{ height: v === null ? undefined : `${Math.max(3, Math.round((v / top) * 100))}%` }} title={`${label(items[i])}: ${format(v)}`} />
        ))}
      </div>
      <div className="row between muted small trend-foot">
        <span>{label(items[0])}</span>
        <span>{prevAvg !== null ? `oldingi o'rtacha ${format(Math.round(prevAvg * 100) / 100)}` : ''}</span>
      </div>
    </section>
  );
}
