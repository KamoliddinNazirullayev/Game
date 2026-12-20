import { api, haptic } from '../api.js';
import { dueLabel, minutesLabel } from '../format.js';
import { useTimer, startTimer, stopTimer } from '../timer.js';

/** Vazifa qatori: belgilash, asosiy ma'lumot, taymer. Bosilsa tahrirlash oynasi ochiladi. */
export default function TaskRow({ task: t, today, onOpen, onChanged, showContext = true, actions = null }) {
  const timer = useTimer();
  const running = timer?.task_id === t.id;
  const done = t.status === 'done';
  const overdue = !done && t.due_date && today && t.due_date < today;

  async function toggle(e) {
    e.stopPropagation();
    haptic();
    if (running && !done) await stopTimer();
    await api(`tasks/${t.id}`, { method: 'PATCH', body: { status: done ? 'planned' : 'done' } });
    onChanged?.();
  }

  async function timerClick(e) {
    e.stopPropagation();
    if (running) await stopTimer();
    else await startTimer(t.id);
    onChanged?.();
  }

  const meta = [
    t.due_date && <span key="d" className={overdue ? 'overdue' : ''}>{overdue ? 'Muddati o\u2018tgan: ' : ''}{dueLabel(t.due_date, today)}</span>,
    showContext && (t.project_title || t.goal_title || t.area_name) && <span key="c">{t.project_title || t.goal_title || t.area_name}</span>,
    t.spent_min > 0 && <span key="s">{minutesLabel(t.spent_min)}{t.estimate_min ? ` / ${minutesLabel(t.estimate_min)}` : ''}</span>,
    !t.spent_min && t.estimate_min && <span key="e">~{minutesLabel(t.estimate_min)}</span>,
  ].filter(Boolean);

  return (
    <div className={`task-row ${done ? 'done' : ''}`} onClick={() => onOpen?.(t)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen?.(t)}>
      <button className={`checkbox ${done ? 'on' : ''}`} onClick={toggle} aria-label={done ? 'Bajarilmagan deb belgilash' : 'Bajarildi'} aria-pressed={done}>
        {done && <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" /></svg>}
      </button>
      <div className="grow">
        <div className="task-title">{t.priority === 1 && !done && <span className="prio" title="Yuqori ustuvorlik">●</span>}{t.title}</div>
        {meta.length > 0 && <div className="muted small task-meta">{meta.reduce((acc, el, i) => (i ? [...acc, ' · ', el] : [el]), [])}</div>}
      </div>
      {actions}
      {!done && (
        <button className={`timer-btn ${running ? 'on' : ''}`} onClick={timerClick} aria-label={running ? "Taymerni to'xtatish" : 'Taymerni boshlash'}>
          {running ? <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="4" y="4" width="8" height="8" rx="1" fill="currentColor" /></svg>
            : <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M5 3.5v9l7.5-4.5z" fill="currentColor" /></svg>}
        </button>
      )}
    </div>
  );
}
