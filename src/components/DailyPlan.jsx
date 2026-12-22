import { useCallback, useEffect, useState } from 'react';
import { api, haptic } from '../api.js';
import { minutesLabel, dueLabel } from '../format.js';
import Sheet from './Sheet.jsx';
import TaskRow from './TaskRow.jsx';
import TaskForm from './TaskForm.jsx';
import TaskQuickAdd from './TaskQuickAdd.jsx';
import NextAction from './NextAction.jsx';
import Interruption from './Interruption.jsx';
import { useTimer } from '../timer.js';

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
  const [extra, setExtra] = useState({ mit_time: '', obstacle: '', minimum_result: '' });
  const [showExtra, setShowExtra] = useState(false);
  const [showRest, setShowRest] = useState(true);
  const [interrupt, setInterrupt] = useState(false);
  const timer = useTimer();

  const load = useCallback(() => api(`plan?day=${day}`).then((d) => {
    setData(d);
    setIntention(d.plan?.intention || '');
    setExtra({ mit_time: d.plan?.mit_time || '', obstacle: d.plan?.obstacle || '', minimum_result: d.plan?.minimum_result || '' });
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
    run(() => api(`plan?day=${day}`, { method: 'PUT', body: { day, intention, mit_time: extra.mit_time || null, obstacle: extra.obstacle, minimum_result: extra.minimum_result } }));
    setEditIntention(false);
  };
  const add = (taskId, isMit = false) => { haptic(); return run(() => api('plan/items', { method: 'POST', body: { day, task_id: taskId, is_mit: isMit } })); };
  const setMit = (t, isMit) => { haptic(); return run(() => api(`plan/items/${t.id}?day=${day}`, { method: 'PATCH', body: { day, is_mit: isMit } })); };
  const remove = (t) => run(() => api(`plan/items/${t.id}?day=${day}`, { method: 'DELETE', body: { day } }));
  const openTask = (id) => api(`tasks/${id}`).then((d) => setOpen(d.task)).catch((e) => setError(e.message));

  if (!data) return <section className="card">{error ? <p className="error">{error}</p> : <p className="muted small">Yuklanmoqda…</p>}</section>;

  const { plan, items, capacity, totals, max_mit: maxMit } = data;
  const mits = items.filter((t) => t.is_mit);
  const rest = items.filter((t) => !t.is_mit);
  const doneCount = items.filter((t) => t.status === 'done').length;
  const planned = Boolean(plan?.planned_at);

  const menu = (t) => [
    t.is_mit
      ? { label: 'Asosiy ishdan olish', onClick: () => setMit(t, false) }
      : { label: mits.length >= maxMit ? `Asosiy ishlar to'lgan (${maxMit})` : 'Asosiy ish qilish', onClick: () => setMit(t, true), disabled: mits.length >= maxMit },
    { label: 'Rejadan olish', onClick: () => remove(t), danger: true },
  ];
  const row = (t, card = false) => <TaskRow key={t.id} task={t} today={day} onOpen={setOpen} onChanged={load} showContext card={card} menu={menu(t)} />;

  return (
    <>
      {isToday && <Steps planned={planned} reviewed={plan?.status === 'reviewed'} />}
      {isToday && <DayStatus status={data.status} onInterrupt={() => setInterrupt(true)} />}
      {isToday && <NextAction rec={data.recommendation} onOpenTask={openTask} onAdd={() => setAdding(true)} />}
      <section className="card intention-card">
        {!planned || editIntention ? (
          <form onSubmit={saveIntention} className="intention-form">
            <label className="field"><span>1. {isToday ? 'Bugungi asosiy natija' : 'Ertangi asosiy natija'}</span>
              <input value={intention} onChange={(e) => setIntention(e.target.value)} maxLength={300} placeholder="Masalan: 3 ta mijozga taklif yuborish" required />
            </label>
            <p className="muted small">2. Asosiy ishlar (1–{data.max_mit}) — quyida, ish qatoridagi "⋯" orqali.</p>
            <button type="button" className="link small" onClick={() => setShowExtra((v) => !v)} aria-expanded={showExtra}>
              {showExtra ? "Qo'shimcha savollarni yig'ish" : "Qo'shimcha savollar (ixtiyoriy, 3 ta)"}
            </button>
            {showExtra && (
              <>
                <label className="field"><span>Asosiy ishni qachon qilasiz?</span>
                  <input type="time" value={extra.mit_time} onChange={(e) => setExtra({ ...extra, mit_time: e.target.value })} />
                </label>
                <label className="field"><span>Nima xalaqit berishi mumkin?</span>
                  <input value={extra.obstacle} onChange={(e) => setExtra({ ...extra, obstacle: e.target.value })} maxLength={300} placeholder="Va unga qanday javob berasiz" />
                </label>
                <label className="field"><span>Kun yomon o'tsa ham minimal natija</span>
                  <input value={extra.minimum_result} onChange={(e) => setExtra({ ...extra, minimum_result: e.target.value })} maxLength={300} placeholder="Masalan: 1 ta taklif yuborish" />
                </label>
              </>
            )}
            <button className="btn" disabled={!intention.trim()}>{planned ? 'Saqlash' : 'Rejani boshlash'}</button>
          </form>
        ) : (
          <>
            <p className="label">{isToday ? 'Bugungi asosiy natija' : 'Ertangi asosiy natija'}</p>
            <p className="text">{plan.intention || <span className="muted">Yozilmagan</span>}</p>
            {(plan.mit_time || plan.obstacle || plan.minimum_result) && (
              <p className="muted small">
                {[plan.mit_time && `asosiy ish ${plan.mit_time} da`, plan.obstacle && `xalaqit: ${plan.obstacle}`, plan.minimum_result && `minimum: ${plan.minimum_result}`].filter(Boolean).join(' · ')}
              </p>
            )}
            {mits.length === 0 && <p className="warn small">Reja to'liq emas: kamida bitta asosiy ish tanlang.</p>}
            <button className="link" onClick={() => setEditIntention(true)}>Rejani o'zgartirish</button>
          </>
        )}
      </section>

      <div className="section-title">
        <h2>Asosiy ishlar</h2>
        <span className="muted">{mits.length ? `${mits.filter((t) => t.status === 'done').length} / ${mits.length} bajarildi` : `0 / ${maxMit}`}</span>
      </div>
      {mits.length === 0 ? (
        <p className="muted small plan-hint">Natijaga eng ko'p ta'sir qiladigan 1–{maxMit} ta ishni tanlang: ish qatoridagi "⋯" → "Asosiy ish qilish".</p>
      ) : <div className="mit-list">{mits.map((t) => row(t, true))}</div>}

      {rest.length > 0 && (
        <>
          <div className="section-title">
            <h2 style={{ fontSize: 16 }}>Boshqa ishlar</h2>
            <button className="toggle" onClick={() => setShowRest((v) => !v)} aria-expanded={showRest}>
              {rest.length} ta · {showRest ? "yig'ish" : "ko'rsatish"}
            </button>
          </div>
          {showRest && <div className="card other-tasks">{rest.map((t) => row(t))}</div>}
        </>
      )}

      <Capacity capacity={capacity} totals={totals} isToday={isToday} doneCount={doneCount} total={items.length} />
      <button className="glass btn wide add-plan" onClick={() => setAdding(true)}>+ Rejaga ish qo'shish{data.candidates.length ? ` · ${data.candidates.length} ta taklif` : ''}</button>
      {error && <p className="error">{error}</p>}

      {adding && (
        <Sheet title="Rejaga qo'shish" onClose={() => setAdding(false)}>
          <AddToPlan day={day} data={data} onAdd={add} />
        </Sheet>
      )}
      {interrupt && (
        <Sheet title="Chalg'idim" onClose={() => setInterrupt(false)}>
          <Interruption day={day} taskId={timer?.task_id} onSaved={(d) => { setInterrupt(false); setData(d); }} />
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

const TICK = <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" /></svg>;

/** Kun bosqichlari: reja tuzilganmi, kun yakunlanganmi (mavjud ma'lumotdan). */
function Steps({ planned, reviewed }) {
  const stage = reviewed ? 3 : planned ? 2 : 1;
  const cls = (n) => (n < stage || reviewed ? 'done' : n === stage ? 'current' : '');
  const label = (n, text) => <>{cls(n) === 'done' && TICK}{n} · {text}</>;
  return (
    <ol className="steps" aria-label="Kun bosqichlari">
      <li className={cls(1)} aria-current={stage === 1 ? 'step' : undefined}>{label(1, 'Reja')}</li>
      <li className={cls(2)} aria-current={stage === 2 ? 'step' : undefined}>{label(2, 'Bajarish')}</li>
      <li style={{ padding: 0 }}><a href="#/review/daily" className={cls(3)}>{label(3, 'Xulosa')}</a></li>
    </ol>
  );
}

const STATUS_TEXT = {
  not_planned: 'Reja tuzilmagan',
  planned: 'Reja tayyor, ish boshlanmagan',
  in_progress: 'Bajarilmoqda',
  reviewed: 'Kun yakunlangan',
};

/** Kun holati: bosqich, asosiy ishlar va chalg'ishlar soni. */
function DayStatus({ status: s, onInterrupt }) {
  const parts = [STATUS_TEXT[s.key]];
  if (s.mits_total) parts.push(`asosiy ishlar ${s.mits_done}/${s.mits_total}`);
  if (s.interruptions) parts.push(`${s.interruptions} ta chalg'ish`);
  return (
    <div className="row between day-status">
      <span className="small"><span className={`dot ${s.key}`} aria-hidden="true" />{parts.join(' · ')}</span>
      {s.key !== 'reviewed' && <button className="link small" onClick={onInterrupt}>Chalg'idim</button>}
    </div>
  );
}

function Bar({ label, used, cap }) {
  const pct = cap ? Math.min(100, Math.round((used / cap) * 100)) : used ? 100 : 0;
  return (
    <div className="cap-line">
      <div className="row between small">
        <span className="muted">{label} <b style={{ color: 'var(--text)' }}>{minutesLabel(used)}</b> / {minutesLabel(cap)}</span>
      </div>
      <div className={`bar ${used > cap ? 'over' : ''}`}><span style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

function Capacity({ capacity: c, totals, isToday, doneCount, total }) {
  return (
    <div className="capacity">
      <div className="row between small">
        <span className="muted">{total ? `${doneCount}/${total} ish bajarildi` : 'Rejada ish yo\u2018q'}</span>
        {isToday && <span className="muted">Ishlangan {minutesLabel(totals.total)}</span>}
      </div>
      <Bar label="Rejadagi asosiy ishlar (baho)" used={c.main_min} cap={c.capacity_min} />
      <Bar label="Rejadagi kichik ishlar (baho)" used={c.small_min} cap={c.small_capacity_min} />
      {c.over_main && (
        <p className="warn small">Asosiy ishlar sig'imdan {minutesLabel(c.main_min - c.capacity_min)} oshdi. Bitta asosiy ishni ertaga qoldiring yoki kichikroq qadamga bo'ling.</p>
      )}
      {c.over_small && (
        <p className="warn small">Kichik ishlar {minutesLabel(c.small_min - c.small_capacity_min)} ko'p. Ularni bir blokka yig'ing yoki bir qismini boshqa kunga o'tkazing.</p>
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
          <button className="btn sm ghost" disabled={mitFull} onClick={() => onAdd(t.id, true)} title={mitFull ? "Asosiy ishlar to'lgan" : undefined}>Asosiy ish</button>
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
