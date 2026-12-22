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
  const [more, setMore] = useState(false);
  const [allAreas, setAllAreas] = useState(false);

  useEffect(() => { api(`analytics?weeks=${weeks}`).then(setData).catch((e) => setError(e.message)); }, [weeks]);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Yuklanmoqda…</p>;
  const t = data.today_stats;
  const w = data.weeks;
  const label = (x) => shortDate(x.week);

  const stale = data.areas.filter((a) => a.days_since === null || a.days_since >= 7);
  const shared = data.areas.filter((a) => a.share_28d > 0).sort((x, y) => y.share_28d - x.share_28d);
  const unassignedFocus = shared.length ? 0 : w.slice(-4).reduce((sum, x) => sum + (x.focus_min || 0), 0);
  const todayParts = [
    t.mit ? `${t.mit_done}/${t.mit} asosiy ish` : t.planned ? `${t.done}/${t.planned} ish` : null,
    t.focus_min ? `${minutesLabel(t.focus_min)} fokus` : null,
    t.habits_due ? `${t.habits_done}/${t.habits_due} odat` : null,
  ].filter(Boolean);

  return (
    <>
      <a className="today-line plain-link" href="#/today" style={{ display: 'block' }}>
        <p className="muted small">Bugun ›</p>
        <p className="big">{todayParts.length ? todayParts.join(' · ') : "Bugun hali reja yo'q"}</p>
      </a>

      <div className="row between section-head">
        <h2>Trendlar</h2>
        <div className="seg" aria-label="Davr">
          {[8, 12, 26].map((n) => <button key={n} className={weeks === n ? 'on' : ''} onClick={() => setWeeks(n)}>{n} hafta</button>)}
        </div>
      </div>
      <div className="trend-grid primary">
        <Trend title="Fokus vaqti" items={w} value={(x) => x.focus_min} format={(v) => minutesLabel(v)} label={label} />
        <Trend title="Reja bajarilishi" items={w} value={(x) => x.plan_rate} format={pctLabel} label={label} max={1} />
      </div>
      <button className="glass disclosure" onClick={() => setMore((v) => !v)} aria-expanded={more}>
        <span>{more ? "Kamroq ko'rsatish" : 'Batafsil: vazifalar, odatlar, energiya, kayfiyat'}</span><span className="chev" aria-hidden="true">›</span>
      </button>
      {more && (
        <>
          <div className="trend-grid">
            <Trend title="Bajarilgan vazifalar" items={w} value={(x) => x.tasks_done} format={(v) => String(v)} label={label} />
            <Trend title="Odatlar izchilligi" items={w} value={(x) => x.habit_rate} format={pctLabel} label={label} max={1} />
            <Trend title="O'rtacha energiya" items={w} value={(x) => x.avg_energy} format={(v) => (v === null ? '—' : String(v))} label={label} max={10} />
            <Trend title="O'rtacha kayfiyat" items={w} value={(x) => x.avg_mood} format={(v) => (v === null ? '—' : String(v))} label={label} max={10} />
          </div>
          <p className="muted small">Bo'sh ustun: o'sha haftada ma'lumot yozilmagan. Joriy hafta hali tugamagan.</p>
        </>
      )}

      <section className="card">
        <h2>Maqsadlar sur'ati</h2>
        {data.goals.length > 0 && <p className="muted small">Chiziq: hozirgi progress. Tik belgi: vaqt bo'yicha shu kunga kutilgan joy.</p>}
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
                    {g.area_name} · {pctLabel(g.progress)} bajarildi{g.expected !== null ? `, kutilgan ${pctLabel(g.expected)}` : ''}{g.target_date ? ` · muddat ${shortDate(g.target_date)}` : ''}
                  </div>
                </a>
              );
            })}
          </div>
        )}
        {data.goals.length > 0 && <p className="muted small">"Orqada": progress kutilgandan 10 foiz punktdan ko'p past.</p>}
      </section>

      <section className="card">
        <div className="row between"><h2>Yo'nalishlar</h2><span className="muted small">so'nggi 28 kun</span></div>
        {shared.length > 0 ? (
          <>
            <div className="share-bar" role="img" aria-label={`Vaqt ulushi: ${shared.map((a) => `${a.name} ${Math.round(a.share_28d * 100)}%`).join(', ')}`}>
              {shared.map((a) => <span key={a.id} style={{ width: `${a.share_28d * 100}%` }} />)}
            </div>
            <p className="muted small">{shared.map((a) => `${a.name} ${Math.round(a.share_28d * 100)}%`).join(' · ')}</p>
          </>
        ) : unassignedFocus > 0 ? (
          <p className="muted small">Ishlangan vaqt ({minutesLabel(unassignedFocus)}) hech bir yo'nalishga bog'lanmagan: vazifalarda yo'nalish tanlanmagan.</p>
        ) : <p className="muted small">So'nggi 28 kunda vaqt yozilmagan.</p>}
        {stale.length > 0 && shared.length > 0 && (
          <p className="small">7 kundan beri harakat yo'q: <b>{stale.map((a) => a.name).join(', ')}</b>. Hammasi shart emas: 1–2 tasiga e'tibor bering.</p>
        )}
        <button className="toggle" onClick={() => setAllAreas((v) => !v)} aria-expanded={allAreas}>{allAreas ? "Ro'yxatni yig'ish" : "Har bir yo'nalish bo'yicha ›"}</button>
        {allAreas && (
          <div className="list">
            {data.areas.map((a) => {
              const isStale = a.days_since === null || a.days_since >= 7;
              return (
                <div className="area-week" key={a.id}>
                  <div className="row between">
                    <a className="plain-link" href={`#/areas/${a.key}`}>{a.name}</a>
                    <span className={`small ${isStale ? 'warn-text' : 'muted'}`}>
                      {a.last_activity === null ? 'faollik yo\u2018q' : a.days_since === 0 ? 'bugun' : `${a.days_since} kun oldin`}
                      {a.minutes_28d ? ` · ${minutesLabel(a.minutes_28d)} (${Math.round(a.share_28d * 100)}%)` : ''}
                    </span>
                  </div>
                  <div className="bar"><span style={{ width: `${Math.round(a.share_28d * 100)}%` }} /></div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}

/** Haftalik ustunli grafik. null qiymat bo'sh ustun sifatida ko'rsatiladi (nol emas). */
function Trend({ title, items, value, format, label, max }) {
  const vals = items.map(value);
  const top = max ?? Math.max(1, ...vals.filter((v) => v !== null));
  const last = vals.at(-1);
  const prevVals = vals.slice(0, -1).filter((v) => v !== null);
  const prevAvg = prevVals.some((v) => v > 0) ? prevVals.reduce((s, v) => s + v, 0) / prevVals.length : null;
  return (
    <section className="card trend">
      <h3>{title}</h3>
      <p className="value">{format(last)}</p>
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
