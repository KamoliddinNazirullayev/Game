import { useCallback, useEffect, useState } from 'react';
import { api, haptic } from '../api.js';
import { minutesLabel, dueLabel, localToday } from '../format.js';
import Sheet from './Sheet.jsx';
import TaskRow from './TaskRow.jsx';
import TaskForm from './TaskForm.jsx';
import TaskQuickAdd from './TaskQuickAdd.jsx';
import Interruption from './Interruption.jsx';
import Rollover, { useOverdue } from './Rollover.jsx';
import { useTimer, useElapsed, startTimer, stopTimer } from '../timer.js';

const EVENING_HOUR = 20;
const PLAY = <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M5 3v10l8-5z" fill="currentColor" /></svg>;
const STOP = <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor" /></svg>;
const changed = () => window.dispatchEvent(new Event('lifeos:changed'));

/**
 * Kunlik reja. Bir vaqtda bitta rejim:
 * reja tuzilmagan bo'lsa, qadamma-qadam reja; tuzilgan bo'lsa, "Hozir" kartasi va ishlar;
 * kechqurun yoki hamma ish bajarilganda, kunni yakunlash taklifi.
 */
export default function DailyPlan({ day, isToday, areas, habits, habitStats, onPlanTomorrow }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [overdue, reloadOverdue] = useOverdue();

  const load = useCallback(() => api(`plan?day=${day}`).then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message)), [day]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    window.addEventListener('lifeos:changed', load);
    return () => window.removeEventListener('lifeos:changed', load);
  }, [load]);

  if (!data || (isToday && overdue === null)) return <section className="card">{error ? <p className="error">{error}</p> : <p className="muted small">Yuklanmoqda…</p>}</section>;

  const planned = Boolean(data.plan?.planned_at);
  if (!planned || editing) {
    return (
      <PlanWizard day={day} isToday={isToday} data={data} setData={setData} reload={load} areas={areas}
        overdue={isToday && !planned ? overdue : []} reloadOverdue={reloadOverdue}
        editing={planned} onFinish={() => { setEditing(false); load(); }} />
    );
  }
  return (
    <DayView day={day} isToday={isToday} data={data} setData={setData} reload={load} areas={areas} habits={habits} habitStats={habitStats}
      overdue={isToday ? overdue : []} reloadOverdue={reloadOverdue} onEdit={() => setEditing(true)} onPlanTomorrow={onPlanTomorrow} />
  );
}

/* ---------- Ertalab: 3 qadamli reja ---------- */

function PlanWizard({ day, isToday, data, setData, reload, areas, overdue, reloadOverdue, editing, onFinish }) {
  const hasOverdue = overdue.length > 0;
  const [step, setStep] = useState(hasOverdue ? 'overdue' : 'pick');
  const [withOverdue] = useState(hasOverdue);
  const steps = withOverdue ? ['overdue', 'pick', 'result'] : ['pick', 'result'];
  const titles = { overdue: "Muddati o'tgan ishlar", pick: 'Asosiy ishlar', result: isToday ? 'Bugungi natija' : 'Ertangi natija' };
  const idx = steps.indexOf(step) + 1;

  return (
    <div className="wizard">
      <div className="wizard-head">
        <span className="muted small">{idx} / {steps.length} · {titles[step]}</span>
        <span className="wizard-dots" aria-hidden="true">{steps.map((s, i) => <i key={s} className={i < idx ? 'on' : ''} />)}</span>
      </div>
      {step === 'overdue' && (
        <Rollover tasks={overdue} reload={async () => { await reloadOverdue(); await reload(); }} areas={areas}
          onDone={() => setStep('pick')} onSkip={() => setStep('pick')} />
      )}
      {step === 'pick' && (
        <PickStep day={day} isToday={isToday} data={data} setData={setData} reload={reload}
          onBack={withOverdue ? () => setStep('overdue') : editing ? onFinish : null} backLabel={editing && !withOverdue ? 'Bekor qilish' : 'Orqaga'}
          onNext={() => setStep('result')} />
      )}
      {step === 'result' && (
        <ResultStep day={day} isToday={isToday} data={data} setData={setData} editing={editing}
          onBack={() => setStep('pick')} onFinish={onFinish} />
      )}
    </div>
  );
}

function PickStep({ day, isToday, data, setData, reload, onBack, backLabel, onNext }) {
  const maxMit = data.max_mit;
  const pool = [
    ...data.items.filter((t) => t.status !== 'done' && t.status !== 'cancelled'),
    ...data.candidates.filter((t) => !t.due_date || t.due_date <= day),
  ];
  const [picked, setPicked] = useState(() => data.items.filter((t) => t.is_mit && t.status !== 'done').map((t) => t.id));
  const [search, setSearch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [hint, setHint] = useState('');

  function toggle(t) {
    haptic();
    setHint('');
    if (picked.includes(t.id)) return setPicked(picked.filter((id) => id !== t.id));
    if (picked.length >= maxMit) return setHint(`Ko'pi bilan ${maxMit} ta asosiy ish. Avval bittasini olib tashlang.`);
    setPicked([...picked, t.id]);
  }

  async function addNew(task) {
    try {
      const d = await api('plan/items', { method: 'POST', body: { day, task_id: task.id, is_mit: false } });
      setData(d);
    } catch (e) {
      setError(e.message);
    }
  }

  async function next() {
    setBusy(true);
    setError('');
    try {
      const inPlan = new Map(data.items.map((t) => [t.id, t]));
      // Avval asosiydan olinadiganlar (cheklovga urilmaslik uchun), keyin qo'shiladigan va belgilanadiganlar
      for (const t of data.items) {
        if (t.is_mit && !picked.includes(t.id) && t.status !== 'done') await api(`plan/items/${t.id}?day=${day}`, { method: 'PATCH', body: { day, is_mit: false } });
      }
      for (const t of pool) {
        const mit = picked.includes(t.id);
        if (!inPlan.has(t.id)) await api('plan/items', { method: 'POST', body: { day, task_id: t.id, is_mit: mit } });
        else if (mit && !inPlan.get(t.id).is_mit) await api(`plan/items/${t.id}?day=${day}`, { method: 'PATCH', body: { day, is_mit: true } });
      }
      await reload();
      onNext();
    } catch (e) {
      setError(e.message);
      await reload();
    } finally {
      setBusy(false);
    }
  }

  const est = pool.filter((t) => picked.includes(t.id)).reduce((s, t) => s + (t.estimate_min || 0), 0);
  const cap = data.capacity.capacity_min;
  const fit = !est ? '' : est <= cap ? ` · ${minutesLabel(est)} · ${minutesLabel(cap)}lik sig'imga sig'adi` : ` · ${minutesLabel(est)}: sig'imdan ${minutesLabel(est - cap)} ko'p`;

  return (
    <>
      <section className="card">
        <h2 className="wizard-q">{isToday ? 'Bugun' : 'Ertaga'} qaysi ishlar eng muhim?</h2>
        <p className="muted small">1 dan {maxMit} tagacha bosib belgilang. Qolganlari rejada "boshqa ishlar" bo'lib qoladi.</p>
        {pool.length === 0 ? (
          <p className="muted small pick-empty">Muddati kelgan ish yo'q. Quyida yangisini yozing yoki boshqa vazifalardan tanlang.</p>
        ) : (
          <ul className="pick-list">
            {pool.map((t) => {
              const n = picked.indexOf(t.id) + 1;
              const meta = [
                t.carried ? (isToday ? 'Kechagi rejadan' : 'Bugungi rejadan') : t.due_date && (t.due_date < localToday() ? "Muddati o'tgan" : `Muddat ${dueLabel(t.due_date).toLowerCase()}`),
                t.estimate_min && minutesLabel(t.estimate_min),
                t.project_title || t.goal_title,
              ].filter(Boolean).join(' · ');
              return (
                <li key={t.id}>
                  <button className={`pick-item ${n ? 'on' : ''}`} onClick={() => toggle(t)} aria-pressed={Boolean(n)}>
                    <span className="grow">
                      <span className="task-title">{t.title}</span>
                      {meta && <span className="muted small">{meta}</span>}
                    </span>
                    <span className="pick-num" aria-label={n ? `${n}-asosiy ish` : 'Asosiy emas'}>{n || ''}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="pick-add"><TaskQuickAdd showWhen={false} onAdded={addNew} /></div>
        <button className="link small" onClick={() => setSearch(true)}>Inbox va boshqa vazifalardan qidirish ›</button>
      </section>
      <p className={`small pick-sum ${est > cap ? 'warn' : 'muted'}`} role="status">
        {hint || (picked.length ? `Tanlandi: ${picked.length} ta asosiy${fit}` : 'Hali asosiy ish tanlanmadi')}
      </p>
      {error && <p className="error">{error}</p>}
      <div className="wizard-foot">
        {onBack ? <button className="btn ghost" onClick={onBack} disabled={busy}>{backLabel}</button> : <span />}
        <button className="btn" onClick={next} disabled={busy || picked.length === 0}>Davom etish</button>
      </div>
      {search && (
        <Sheet title="Rejaga qo'shish" onClose={() => setSearch(false)}>
          <AddToPlan day={day} data={data} onAdd={async (id, mit) => { await api('plan/items', { method: 'POST', body: { day, task_id: id, is_mit: false } }); if (mit) toggle({ id }); await reload(); }} />
        </Sheet>
      )}
    </>
  );
}

function ResultStep({ day, isToday, data, setData, editing, onBack, onFinish }) {
  const p = data.plan || {};
  const [intention, setIntention] = useState(p.intention || '');
  const [extra, setExtra] = useState({ mit_time: p.mit_time || '', obstacle: p.obstacle || '', minimum_result: p.minimum_result || '' });
  const [showExtra, setShowExtra] = useState(Boolean(p.mit_time || p.obstacle || p.minimum_result));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mits = data.items.filter((t) => t.is_mit);
  const others = data.items.filter((t) => !t.is_mit);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const d = await api(`plan?day=${day}`, { method: 'PUT', body: { day, intention, mit_time: extra.mit_time || null, obstacle: extra.obstacle, minimum_result: extra.minimum_result } });
      haptic('medium');
      setData(d);
      changed();
      onFinish();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save}>
      <section className="card">
        <h2 className="wizard-q">Kun oxirida nima tayyor bo'lsa, kun muvaffaqiyatli?</h2>
        <p className="muted small">Bir jumla yetarli.</p>
        <input className="big-input" value={intention} onChange={(e) => setIntention(e.target.value)} maxLength={300}
          placeholder="Masalan: 3 ta mijozga taklif yuborilgan" required autoFocus aria-label={isToday ? 'Bugungi asosiy natija' : 'Ertangi asosiy natija'} />
      </section>
      <section className="card plan-summary">
        <p className="label">{isToday ? 'Bugungi reja' : 'Ertangi reja'}</p>
        <ol className="plain-list">
          {mits.map((t, i) => <li key={t.id}><span className="pick-num on">{i + 1}</span>{t.title}</li>)}
        </ol>
        {others.length > 0 && <p className="muted small">+ {others.length} ta boshqa ish</p>}
      </section>
      <button type="button" className="glass disclosure" onClick={() => setShowExtra((v) => !v)} aria-expanded={showExtra}>
        <span>Qo'shimcha: vaqt, xalaqit, minimal natija <span className="muted">(ixtiyoriy)</span></span><span className="chev" aria-hidden="true">›</span>
      </button>
      {showExtra && (
        <section className="card">
          <label className="field"><span>Asosiy ishni qachon qilasiz?</span>
            <input type="time" value={extra.mit_time} onChange={(e) => setExtra({ ...extra, mit_time: e.target.value })} />
          </label>
          <label className="field"><span>Nima xalaqit berishi mumkin?</span>
            <input value={extra.obstacle} onChange={(e) => setExtra({ ...extra, obstacle: e.target.value })} maxLength={300} placeholder="Va unga qanday javob berasiz" />
          </label>
          <label className="field"><span>Kun yomon o'tsa ham minimal natija</span>
            <input value={extra.minimum_result} onChange={(e) => setExtra({ ...extra, minimum_result: e.target.value })} maxLength={300} placeholder="Masalan: 1 ta taklif yuborish" />
          </label>
        </section>
      )}
      {error && <p className="error">{error}</p>}
      <div className="wizard-foot">
        <button type="button" className="btn ghost" onClick={onBack} disabled={busy}>Orqaga</button>
        <button className="btn" disabled={busy || !intention.trim()}>{editing ? 'Saqlash' : isToday ? 'Kunni boshlash' : 'Rejani saqlash'}</button>
      </div>
    </form>
  );
}

/* ---------- Kunduz va kechqurun ---------- */

function DayView({ day, isToday, data, setData, reload, areas, habits, habitStats, overdue, reloadOverdue, onEdit, onPlanTomorrow }) {
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(false);
  const [interrupt, setInterrupt] = useState(false);
  const [fixOverdue, setFixOverdue] = useState(false);
  const [showList, setShowList] = useState(false);
  const [error, setError] = useState('');
  const timer = useTimer();

  const { plan, items, max_mit: maxMit, status } = data;
  const mits = items.filter((t) => t.is_mit);
  const isOpen = (t) => t.status !== 'done' && t.status !== 'cancelled';
  const openItems = items.filter(isOpen);
  const reviewed = plan?.status === 'reviewed';
  const evening = isToday && !reviewed && (new Date().getHours() >= EVENING_HOUR || (items.length > 0 && openItems.length === 0));

  const rec = data.recommendation?.task;
  const now = isToday && !reviewed && !evening
    ? (rec && openItems.find((t) => t.id === rec.id)) || openItems.find((t) => timer?.task_id === t.id) || openItems.find((t) => t.is_mit) || openItems[0]
    : null;
  const list = [...items.filter((t) => t !== now && isOpen(t)), ...items.filter((t) => !isOpen(t))];
  const mitNo = (t) => (t.is_mit ? mits.indexOf(t) + 1 : null);

  async function run(fn) {
    setError('');
    try {
      const d = await fn();
      if (d?.items) setData(d); else await reload();
    } catch (e) {
      setError(e.message);
    }
  }
  const setMit = (t, v) => { haptic(); return run(() => api(`plan/items/${t.id}?day=${day}`, { method: 'PATCH', body: { day, is_mit: v } })); };
  const remove = (t) => run(() => api(`plan/items/${t.id}?day=${day}`, { method: 'DELETE', body: { day } }));
  const add = (id, mit = false) => { haptic(); return run(() => api('plan/items', { method: 'POST', body: { day, task_id: id, is_mit: mit } })); };
  const menu = (t) => [
    t.is_mit
      ? { label: 'Asosiy ishdan olish', onClick: () => setMit(t, false) }
      : { label: mits.length >= maxMit ? `Asosiy ishlar to'lgan (${maxMit})` : 'Asosiy ish qilish', onClick: () => setMit(t, true), disabled: mits.length >= maxMit },
    { label: 'Rejadan olish', onClick: () => remove(t), danger: true },
  ];

  const doneCount = items.filter((t) => t.status === 'done').length;
  const summary = [
    status.mits_total ? `${status.mits_done}/${status.mits_total} asosiy ish` : `${doneCount}/${items.length} ish`,
    data.totals.total ? `${minutesLabel(data.totals.total)} ishlandi` : null,
    habitStats?.total ? `${habitStats.done}/${habitStats.total} odat` : null,
  ].filter(Boolean).join(' · ');

  const taskList = (
    <div className="card other-tasks">
      {list.map((t) => (
        <TaskRow key={t.id} task={t} today={day} onOpen={setOpen} onChanged={reload} showContext compact mark={mitNo(t)} menu={menu(t)} />
      ))}
      {list.length === 0 && <p className="muted small" style={{ padding: '12px 0' }}>Boshqa ish yo'q.</p>}
    </div>
  );

  return (
    <>
      {plan?.intention && <p className="day-goal"><span className="muted">Natija:</span> {plan.intention}</p>}

      {isToday && overdue.length > 0 && (
        <button className="glass notice-row" onClick={() => setFixOverdue(true)}>
          <span className="grow">Muddati o'tgan {overdue.length} ta ish bor</span><span className="link small">Hal qilish ›</span>
        </button>
      )}

      {reviewed && (
        <section className="card hero">
          <p className="label">Kun yakunlangan</p>
          <p className="hero-title">Yaxshi dam oling</p>
          <p className="muted small">{summary}</p>
          <div className="row gap">
            {onPlanTomorrow && <button className="btn" onClick={onPlanTomorrow}>Ertangi rejani tuzish</button>}
            <a className="link small" href="#/review/daily">Xulosani ko'rish</a>
          </div>
        </section>
      )}

      {evening && (
        <section className="card hero">
          <p className="label">{openItems.length === 0 ? 'Hamma ishlar bajarildi' : 'Kun tugadi'}</p>
          <p className="hero-title">Kunni 5 daqiqada yakunlang</p>
          <p className="muted small">{summary}</p>
          <a className="btn dark" href="#/review/daily">Xulosani boshlash</a>
          <p className="muted small hero-note">Bitta-bitta savol. Bajarilgan ishlar haqida so'ralmaydi.</p>
        </section>
      )}

      {now && <NowCard task={now} number={mitNo(now)} reason={rec?.id === now.id ? data.recommendation.reason : null} onOpen={setOpen} onChanged={reload} />}
      {isToday && !now && !evening && !reviewed && openItems.length === 0 && items.length === 0 && (
        <section className="card hero">
          <p className="label">Rejada ish yo'q</p>
          <button className="btn" onClick={() => setAdding(true)}>Rejaga ish qo'shish</button>
        </section>
      )}

      {(evening || reviewed) ? (
        <>
          <button className="glass disclosure" onClick={() => setShowList((v) => !v)} aria-expanded={showList}>
            <span>{isToday ? 'Bugungi' : 'Ertangi'} ishlar · {doneCount}/{items.length}</span><span className="chev" aria-hidden="true">›</span>
          </button>
          {showList && taskList}
        </>
      ) : (
        <>
          {isToday ? (list.length > 0 && taskList) : (
            <>
              <div className="section-title"><h2>Ertangi reja</h2><span className="muted">{items.length} ta ish</span></div>
              {taskList}
            </>
          )}
          <button className="link small add-link" onClick={() => setAdding(true)}>+ Rejaga ish qo'shish</button>
        </>
      )}

      {habits}

      <div className="day-links">
        {!reviewed && <button className="link small" onClick={onEdit}>Rejani o'zgartirish</button>}
        {isToday && !reviewed && <button className="link small" onClick={() => setInterrupt(true)}>Chalg'idim{status.interruptions ? ` · ${status.interruptions}` : ''}</button>}
        {isToday && !evening && !reviewed && <a className="link small" href="#/review/daily">Kunni yakunlash</a>}
      </div>
      {error && <p className="error">{error}</p>}

      {adding && (
        <Sheet title="Rejaga qo'shish" onClose={() => setAdding(false)}>
          <AddToPlan day={day} data={data} onAdd={add} />
        </Sheet>
      )}
      {fixOverdue && (
        <Sheet title="Muddati o'tgan ishlar" onClose={() => setFixOverdue(false)}>
          <Rollover tasks={overdue} reload={async () => { await reloadOverdue(); await reload(); }} areas={areas} onDone={() => setFixOverdue(false)} />
        </Sheet>
      )}
      {interrupt && (
        <Sheet title="Chalg'idim" onClose={() => setInterrupt(false)}>
          <Interruption day={day} taskId={timer?.task_id} onSaved={(d) => { setInterrupt(false); setData(d); }} />
        </Sheet>
      )}
      {open && (
        <Sheet title="Vazifa" onClose={() => setOpen(null)}>
          <TaskForm task={open} areas={areas} onSaved={() => { setOpen(null); reload(); }} onClose={() => setOpen(null)} />
        </Sheet>
      )}
    </>
  );
}

/** "Hozir" kartasi: bitta ish, ikki amal. */
function NowCard({ task: t, number, reason, onOpen, onChanged }) {
  const timer = useTimer();
  const running = timer?.task_id === t.id;
  const elapsed = useElapsed(running ? timer.started_at : null);
  const chain = [t.goal_title, t.project_title].filter(Boolean).join(' → ');
  const meta = [chain, t.spent_min ? `${minutesLabel(t.spent_min)}${t.estimate_min ? ` / ${minutesLabel(t.estimate_min)}` : ''}` : t.estimate_min && minutesLabel(t.estimate_min)].filter(Boolean).join(' · ');

  async function toggleTimer() {
    haptic();
    if (running) await stopTimer(); else await startTimer(t.id);
  }
  async function done() {
    haptic('medium');
    if (running) await stopTimer();
    await api(`tasks/${t.id}`, { method: 'PATCH', body: { status: 'done' } });
    onChanged();
    changed();
  }

  return (
    <section className={`now-card ${running ? 'running' : ''}`}>
      <p className="now-label">Hozir{number ? ` · asosiy ish ${number}` : ''}</p>
      <button className="now-title" onClick={() => onOpen(t)}>{t.title}</button>
      {meta && <p className="now-meta">{meta}</p>}
      {reason && !number && <p className="now-meta">{reason}</p>}
      <div className="now-actions">
        <button className="btn now-start" onClick={toggleTimer}>
          {running ? <>{STOP}To'xtatish · <span role="timer">{elapsed}</span></> : <>{PLAY}Boshlash</>}
        </button>
        <button className="btn now-done" onClick={done}>Bajarildi</button>
      </div>
    </section>
  );
}

/** Rejaga qo'shish: yangi yozish, takliflar va qidiruv. */
export function AddToPlan({ day, data, onAdd }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState([]);
  const inPlan = new Set(data.items.map((t) => t.id));
  const mitFull = data.items.filter((t) => t.is_mit).length >= data.max_mit;

  useEffect(() => {
    if (!q.trim()) return setFound([]);
    const id = setTimeout(() => api(`tasks?view=open&q=${encodeURIComponent(q.trim())}`).then((d) => setFound(d.tasks)).catch(() => {}), 250);
    return () => clearTimeout(id);
  }, [q]);

  const item = (t) => (
    <div className="pick-row" key={t.id}>
      <div className="grow">
        <div className="task-title">{t.title}</div>
        <div className="muted small">{[t.due_date && `${t.due_date < day ? 'Muddati o\u2018tgan: ' : 'Muddat: '}${dueLabel(t.due_date, day)}`, t.estimate_min && `~${minutesLabel(t.estimate_min)}`, t.project_title || t.goal_title || t.area_name].filter(Boolean).join(' · ')}</div>
      </div>
      {inPlan.has(t.id) ? <span className="muted small">Rejada</span> : (
        <>
          <button className="btn sm ghost" disabled={mitFull} onClick={() => onAdd(t.id, true)} title={mitFull ? "Asosiy ishlar to'lgan" : undefined}>Asosiy</button>
          <button className="btn sm" onClick={() => onAdd(t.id)}>Qo'shish</button>
        </>
      )}
    </div>
  );

  return (
    <div className="form">
      <TaskQuickAdd showWhen={false} onAdded={(t) => onAdd(t.id)} autoFocus />
      {data.candidates.length > 0 && <><h3 className="pick-head">Muddati kelgan va kechadan qolgan</h3>{data.candidates.map(item)}</>}
      <h3 className="pick-head">Boshqa ochiq vazifalar</h3>
      <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Qidirish: inbox va kelgusi vazifalar" aria-label="Vazifa qidirish" />
      {found.filter((t) => !data.candidates.some((c) => c.id === t.id)).slice(0, 20).map(item)}
    </div>
  );
}
