import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { dateWithYear } from '../format.js';
import Sheet from '../components/Sheet.jsx';
import GoalForm from '../components/GoalForm.jsx';
import GoalProgress from '../components/GoalProgress.jsx';

const MAX = 3;
const ACTIVE = ['active', 'paused'];

/** Maqsadlar: ko'pi bilan 3 ta faol maqsad. Har birida nom, raqam, muddat va keyingi qadam. */
export default function Goals({ areas = [] }) {
  const [goals, setGoals] = useState(null);
  const [next, setNext] = useState({});
  const [showPast, setShowPast] = useState(false);
  const [past, setPast] = useState([]);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const d = await api('goals?status=open');
      const list = d.goals.filter((g) => ACTIVE.includes(g.status));
      setGoals(list);
      // Keyingi qadam: maqsadning birinchi ochiq ishi
      const pairs = await Promise.all(list.map((g) => api(`tasks?view=open&goal_id=${g.id}`).then((t) => [g.id, t.tasks[0] || null]).catch(() => [g.id, null])));
      setNext(Object.fromEntries(pairs));
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!showPast) return;
    Promise.all([api('goals?status=achieved'), api('goals?status=dropped')])
      .then(([a, b]) => setPast([...a.goals, ...b.goals])).catch(() => {});
  }, [showPast]);

  return (
    <>
      <header className="page-head">
        <h1>Maqsadlar</h1>
        <p className="muted">Ko'pi bilan {MAX} ta. Har biri: raqam, muddat va keyingi qadam.</p>
      </header>

      {error && <p className="error">{error}</p>}
      {!goals && !error && <p className="muted">Yuklanmoqda…</p>}

      {goals && goals.length === 0 && (
        <section className="card hero">
          <p className="hero-title">Hali maqsad yo'q</p>
          <p className="muted small">Bitta maqsaddan boshlang: nimaga, qachongacha erishmoqchisiz.</p>
          <button className="btn" onClick={() => setAdding(true)}>Maqsad qo'shish</button>
        </section>
      )}

      {goals?.map((g) => {
        const t = next[g.id];
        return (
          <a key={g.id} className="card goal-card plain-link" href={`#/goals/${g.id}`}>
            <p className="goal-card-title">{g.title}{g.status === 'paused' && <span className="tag">to'xtatilgan</span>}</p>
            {g.target_value != null && <GoalProgress goal={g} />}
            <p className="small goal-card-meta">
              {t ? <><span className="muted">Keyingi qadam:</span> {t.title}</> : <span className="warn-text">Keyingi qadam yo'q: bitta ish qo'shing</span>}
            </p>
            {g.target_date && <p className="muted small goal-card-meta">Muddat {dateWithYear(g.target_date)}</p>}
          </a>
        );
      })}

      {goals && goals.length > 0 && (
        <>
          {goals.length >= MAX && <p className="muted small" style={{ margin: '0 4px 8px' }}>{goals.length} ta faol maqsad. Yangisini qo'shishdan oldin bittasini yakunlash yoki to'xtatish tavsiya etiladi.</p>}
          <button className="link add-link" onClick={() => setAdding(true)}>+ Maqsad qo'shish</button>
        </>
      )}

      <button className="link small muted-link" onClick={() => setShowPast((v) => !v)} aria-expanded={showPast}>
        {showPast ? 'Yig\u2018ish' : 'Erishilgan va voz kechilgan maqsadlar ›'}
      </button>
      {showPast && (
        <section className="card">
          {past.length === 0 ? <p className="muted small">Hali yo'q.</p> : (
            <ul className="plain">
              {past.map((g) => (
                <li key={g.id} className="row between">
                  <a className="plain-link" href={`#/goals/${g.id}`}>{g.title}</a>
                  <span className="muted small">{g.status === 'achieved' ? 'erishildi' : 'voz kechildi'}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {adding && <Sheet title="Yangi maqsad" onClose={() => setAdding(false)}><GoalForm areas={areas} onSaved={() => { setAdding(false); load(); }} /></Sheet>}
    </>
  );
}
