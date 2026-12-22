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
  const w = data.weeks;
  const label = (x) => shortDate(x.week);

  const stale = data.areas.filter((a) => a.days_since === null || a.days_since >= 7);
  const shared = data.areas.filter((a) => a.share_28d > 0).sort((x, y) => y.share_28d - x.share_28d);
  const unassignedFocus = shared.length ? 0 : w.slice(-4).reduce((sum, x) => sum + (x.focus_min || 0), 0);
  const has = (x) => Boolean(x && (x.focus_min > 0 || x.tasks_done > 0 || x.plan_rate !== null || x.habit_rate !== null));
  const weeksWithData = w.filter(has).length;
  const cur = w.at(-1);
  const prev = w.at(-2);
  const advice = pickAdvice({ data, cur, prev, shared, stale, unassignedFocus });

  return (
    <>
      <section className="card verdict">
        <p className="label">Bu hafta · {label(cur)} dan, hali tugamagan</p>
        <p className="verdict-text">{verdict(cur, prev)}</p>
        {has(cur) || has(prev) ? (
          <div className="verdict-stats">
            <Kpi value={pctLabel(cur.plan_rate)} label="reja bajarildi" prev={prev && prev.plan_rate !== null ? pctLabel(prev.plan_rate) : null} />
            <Kpi value={cur.focus_min ? minutesLabel(cur.focus_min) : '—'} label="fokus vaqti" prev={prev?.focus_min ? minutesLabel(prev.focus_min) : null} />
            <Kpi value={pctLabel(cur.habit_rate)} label="odatlar" prev={prev && prev.habit_rate !== null ? pctLabel(prev.habit_rate) : null} />
          </div>
        ) : null}
      </section>

      {advice && (
        <section className="card advice">
          <p className="label">E'tibor bering</p>
          <p>{advice.text}</p>
          {advice.href && <a className="btn sm ghost" href={advice.href}>{advice.action}</a>}
        </section>
      )}

      {weeksWithData < 3 ? (
        <section className="card">
          <h3 style={{ margin: 0 }}>Haftalik trendlar</h3>
          <p className="muted small" style={{ margin: '6px 0 0' }}>
            Ko'proq hafta to'plangach trend ko'rinadi. Hozir {weeksWithData ? `${weeksWithData} haftalik` : 'hech qanday'} ma'lumot bor, kamida 3 hafta kerak.
          </p>
        </section>
      ) : (
        <>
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
        </>
      )}

      {data.goals.length > 0 && (
      <section className="card">
        <h2>Maqsadlar sur'ati</h2>
        <p className="muted small">Chiziq: hozirgi progress. Tik belgi: vaqt bo'yicha shu kunga kutilgan joy.</p>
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
        <p className="muted small">"Orqada": progress kutilgandan 10 foiz punktdan ko'p past.</p>
      </section>
      )}

      {shared.length > 0 && (
      <section className="card">
        <div className="row between"><h2>Yo'nalishlar</h2><span className="muted small">so'nggi 28 kun</span></div>
        <div className="share-bar" role="img" aria-label={`Vaqt ulushi: ${shared.map((a) => `${a.name} ${Math.round(a.share_28d * 100)}%`).join(', ')}`}>
              {shared.map((a) => <span key={a.id} style={{ width: `${a.share_28d * 100}%` }} />)}
            </div>
        <p className="muted small">{shared.map((a) => `${a.name} ${Math.round(a.share_28d * 100)}%`).join(' · ')}</p>
        {stale.length > 0 && (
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
      )}

      <a className="glass disclosure plain-link" href="#/review/weekly"><span>Haftalik xulosani yozish · 10 daqiqa</span><span className="chev" aria-hidden="true">›</span></a>
    </>
  );
}

function Kpi({ value, label, prev }) {
  return (
    <div className="kpi">
      <p className="kpi-value">{value}</p>
      <p className="muted small">{label}</p>
      {prev && <p className="muted small kpi-prev">o'tgan hafta {prev}</p>}
    </div>
  );
}

/** Bitta jumlali xulosa: asosiy ko'rsatkich va o'tgan hafta bilan solishtirish. */
function verdict(cur, prev) {
  if (cur.plan_rate !== null) {
    let s = `Hozircha rejadagi ishlarning ${pctLabel(cur.plan_rate)}i bajarildi.`;
    if (prev && prev.plan_rate !== null) {
      const d = cur.plan_rate - prev.plan_rate;
      s += d >= 0.05 ? " O'tgan haftadan yaxshiroq." : d <= -0.05 ? " O'tgan haftadan pastroq." : " O'tgan hafta bilan deyarli bir xil.";
    }
    return s;
  }
  if (cur.focus_min > 0) return `${minutesLabel(cur.focus_min)} fokus vaqti yozildi, lekin bu hafta kunlik reja tuzilmagan.`;
  if (prev && prev.plan_rate !== null) return `Bu hafta hali reja yo'q. O'tgan hafta rejaning ${pctLabel(prev.plan_rate)}i bajarilgan edi.`;
  return "Hali xulosa uchun ma'lumot kam. Har kuni reja tuzib, kunni yakunlasangiz, shu yerda haftalik xulosa chiqadi.";
}

/** Eng muhim bitta tavsiya. Hech narsa topilmasa, hech narsa ko'rsatilmaydi. */
function pickAdvice({ data, cur, prev, shared, stale, unassignedFocus }) {
  const behind = data.goals.find((g) => g.pace === 'behind' || g.pace === 'overdue');
  if (behind) {
    const exp = behind.expected !== null ? `, shu kungacha ${pctLabel(behind.expected)} kutilgan` : '';
    return { text: `"${behind.title}" maqsadi ${behind.pace === 'overdue' ? "muddatidan o'tib ketgan" : 'orqada qolyapti'}: ${pctLabel(behind.progress)} bajarilgan${exp}.`, href: `#/goals/${behind.id}`, action: 'Maqsadni ochish' };
  }
  if (unassignedFocus > 0) {
    return { text: `So'nggi 4 haftadagi ${minutesLabel(unassignedFocus)} ish vaqti hech bir yo'nalishga bog'lanmagan. Shuning uchun vaqt qayerga ketayotgani ko'rinmaydi.`, href: '#/tasks', action: "Vazifalarga yo'nalish berish" };
  }
  // Past bajarilish haqida faqat tugagan hafta bo'yicha gapiramiz: joriy hafta hali davom etyapti
  if (prev && prev.plan_rate !== null && prev.plan_rate < 0.5) {
    return { text: `O'tgan hafta rejadagi ishlarning ${pctLabel(prev.plan_rate)}i bajarilgan. Kuniga kamroq ish oling: 1–3 ta asosiy ish yetarli.`, href: '#/today', action: 'Bugungi rejani ko\u2018rish' };
  }
  if (prev && prev.habit_rate !== null && prev.habit_rate < 0.5) {
    return { text: "O'tgan hafta odatlar yarmidan kam bajarilgan. Hammasini emas, eng muhim bittasini ushlab turing.", href: '#/habits', action: 'Odatlarni ochish' };
  }
  if (shared.length > 0 && stale.length > 0) {
    return { text: `7 kundan beri harakat yo'q: ${stale.map((a) => a.name).join(', ')}. Hammasi shart emas: 1–2 tasiga e'tibor bering.`, href: '#/areas', action: "Yo'nalishlarni ochish" };
  }
  return null;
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
