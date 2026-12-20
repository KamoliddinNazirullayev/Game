import { useCallback, useEffect, useState } from 'react';
import { api, haptic } from '../api.js';
import { minutesLabel, dueLabel } from '../format.js';
import Sheet from './Sheet.jsx';
import TaskRow from './TaskRow.jsx';
import TaskForm from './TaskForm.jsx';
import TaskQuickAdd from './TaskQuickAdd.jsx';

const STAR = (on) => (
  <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
    <path d="M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
  </svg>
);

/**
 * Kunlik reja: niyat, ko'pi bilan 3 ta asosiy ish (MIT), qolgan ishlar va sig'im.
 * Bajarish shu yerning o'zida: belgilash va taymer.
 */
export default function DailyPlan({ day, isToday, areas }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState(null);
  const [editIntention, setEditIntention] = useState(false);
  const [intention, setIntention] = useState('');

  const load = useCallback(() => api(`plan?day=${day}`).then((d) => {
    setData(d);
    setIntention(d.plan?.intention || '');
    setError('');
  }).catch((e) => setError(e.message)), [day]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    window.addEventListener('lifeos:changed', load);
    return () => window.removeEventListener('lifeos:changed', load);
  }, [load]);

  async function run(fn) {
    setError('');
    try {
      const d = await fn();
      if (d?.items) setData(d);
      else await load();
    } catch (e) {
      setError(e.message);
    }
  }

  const saveIntention = (e) => {
    e?.preventDefault();
    run(() => api(`plan?day=${day}`, { method: 'PUT', body: { day, intention } }));
    setEditIntention(false);
  };
  const add = (taskId, isMit = false) => { haptic(); return run(() => api('plan/items', { method: 'POST', body: { day, task_id: taskId, is_mit: isMit } })); };
  const setMit = (t, isMit) => { haptic(); return run(() => api(`plan/items/${t.id}?day=${day}`, { method: 'PATCH', body: { day, is_mit: isMit } })); };
  const remove = (t) => run(() => api(`plan/items/${t.id}?day=${day}`, { method: 'DELETE', body: { day } }));

  if (!data) return <section className="card">{error ? <p className="error">{error}</p> : <p className="muted small">Yuklanmoqda…</p>}</section>;

  const { plan, items, capacity, totals, max_mit: maxMit } = data;
  const mits = items.filter((t) => t.is_mit);
  const rest = items.filter((t) => !t.is_mit);
  const doneCount = items.filter((t) => t.status === 'done').length;
  const planned = Boolean(plan?.planned_at);

  const actions = (t) => (
    <span className="plan-actions">
      <button className={`icon-btn star ${t.is_mit ? 'on' : ''}`} onClick={(e) => { e.stopPropagation(); setMit(t, !t.is_mit); }}
        aria-label={t.is_mit ? 'Asosiy ishdan olish' : 'Asosiy ish qilish'} aria-pressed={t.is_mit} title={t.is_mit ? 'Asosiy ish' : 'Asosiy ish qilish'}>{STAR(t.is_mit)}</button>
      <button className="icon-btn" onClick={(e) => { e.stopPropagation(); remove(t); }} aria-label="Rejadan olish" title="Rejadan olish">✕</button>
    </span>
  );
  const row = (t) => <TaskRow key={t.id} task={t} today={day} onOpen={setOpen} onChanged={load} showContext actions={t.status === 'done' ? null : actions(t)} />;

  return (
    <>
      <section className="card plan-card">
        {!planned || editIntention ? (
          <form onSubmit={saveIntention} className="intention-form">
            <label className="field"><span>{isToday ? 'Bugungi asosiy niyat' : 'Ertangi asosiy niyat'}</span>
              <input value={intention} onChange={(e) => setIntention(e.target.value)} maxLength={300} placeholder="Bugun eng muhimi nima? Masalan: 3 ta mijozga taklif yuborish" />
            </label>
            <button className="btn sm">{planned ? 'Saqlash' : 'Rejani boshlash'}</button>
          </form>
        ) : (
          <div className="row between intention">
            <p className="grow">{plan.intention || <span className="muted">Niyat yozilmagan</span>}</p>
            <button className="link small" onClick={() => setEditIntention(true)}>O'zgartirish</button>
          </div>
        )}

        <div className="row between plan-head">
          <h2>Asosiy ishlar <span className="muted small">{mits.length}/{maxMit}</span></h2>
          {items.length > 0 && <span className="muted small">{doneCount}/{items.length} bajarildi</span>}
        </div>
        {mits.length === 0 ? (
          <p className="muted small">Natijaga eng ko'p ta'sir qiladigan 1–3 ta ishni ★ bilan belgilang.</p>
        ) : <div className="list">{mits.map(row)}</div>}

        {rest.length > 0 && (
          <div className="sub-section">
            <h3>Boshqa ishlar</h3>
            <div className="list">{rest.map(row)}</div>
          </div>
        )}

        <button className="btn ghost wide add-plan" onClick={() => setAdding(true)}>+ Rejaga qo'shish{data.candidates.length ? ` · ${data.candidates.length} ta taklif` : ''}</button>

        <Capacity capacity={capacity} totals={totals} isToday={isToday} />
        {error && <p className="error">{error}</p>}
      </section>

      {adding && (
        <Sheet title="Rejaga qo'shish" onClose={() => setAdding(false)}>
          <AddToPlan day={day} data={data} onAdd={add} />
        </Sheet>
      )}
      {open && (
        <Sheet title="Vazifa" onClose={() => setOpen(null)}>
          <TaskForm task={open} areas={areas} onSaved={() => { setOpen(null); load(); }} onClose={() => setOpen(null)} />
        </Sheet>
      )}
    </>
  );
}

function Capacity({ capacity: c, totals, isToday }) {
  const pct = Math.min(100, Math.round((c.planned_min / c.capacity_min) * 100));
  return (
    <div className="capacity">
      <div className="row between small">
        <span>Reja: <b>{minutesLabel(c.planned_min)}</b> / {minutesLabel(c.capacity_min)}</span>
        {isToday && <span className="muted">Ishlangan: {minutesLabel(totals.total)}</span>}
      </div>
      <div className={`bar ${c.over ? 'over' : ''}`}><span style={{ width: `${pct}%` }} /></div>
      {c.over && (
        <p className="warn small">Reja sig'imdan {minutesLabel(c.planned_min - c.capacity_min)} oshdi. Bitta ishni ertaga qoldiring yoki baholarni qayta ko'ring.</p>
      )}
      {c.unestimated > 0 && <p className="muted small">{c.unestimated} ta ishga vaqt bahosi qo'yilmagan, hisobga kirmadi.</p>}
    </div>
  );
}

function AddToPlan({ day, data, onAdd }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState([]);
  const inPlan = new Set(data.items.map((t) => t.id));
  const mitFull = data.items.filter((t) => t.is_mit).length >= data.max_mit;

  useEffect(() => {
    if (!q.trim()) return setFound([]);
    const id = setTimeout(() => api(`tasks?view=open&q=${encodeURIComponent(q.trim())}`).then((d) => setFound(d.tasks)).catch(() => {}), 250);
    return () => clearTimeout(id);
  }, [q]);

  const carried = data.candidates.filter((t) => t.carried);
  const due = data.candidates.filter((t) => !t.carried);
  const item = (t) => (
    <div className="pick-row" key={t.id}>
      <div className="grow">
        <div className="task-title">{t.title}</div>
        <div className="muted small">{[t.due_date && `${t.due_date < day ? 'Muddati o\u2018tgan: ' : 'Muddat: '}${dueLabel(t.due_date, day)}`, t.estimate_min && `~${minutesLabel(t.estimate_min)}`, t.project_title || t.goal_title || t.area_name].filter(Boolean).join(' · ')}</div>
      </div>
      {inPlan.has(t.id) ? <span className="muted small">Rejada</span> : (
        <>
          <button className="icon-btn star" disabled={mitFull} onClick={() => onAdd(t.id, true)} title={mitFull ? "Asosiy ishlar to'lgan" : 'Asosiy ish sifatida qo\u2018shish'} aria-label="Asosiy ish sifatida qo'shish">{STAR(false)}</button>
          <button className="btn sm" onClick={() => onAdd(t.id)}>Qo'shish</button>
        </>
      )}
    </div>
  );

  return (
    <div className="form">
      <TaskQuickAdd showWhen={false} onAdded={(t) => onAdd(t.id)} autoFocus />
      {carried.length > 0 && <><h3 className="pick-head">Kechagi rejadan qolgan</h3>{carried.map(item)}</>}
      {due.length > 0 && <><h3 className="pick-head">Muddati kelgan va bajarilayotgan</h3>{due.map(item)}</>}
      {data.candidates.length === 0 && <p className="muted small">Muddati kelgan vazifa yo'q. Quyidan qidiring yoki yangisini yozing.</p>}
      <h3 className="pick-head">Boshqa ochiq vazifalar</h3>
      <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Qidirish: inbox va kelgusi vazifalar" aria-label="Vazifa qidirish" />
      {found.filter((t) => !data.candidates.some((c) => c.id === t.id)).slice(0, 20).map(item)}
    </div>
  );
}
