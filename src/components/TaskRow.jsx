import { api, haptic } from '../api.js';
import { dueLabel, minutesLabel } from '../format.js';
import { useTimer, useElapsed, startTimer, stopTimer } from '../timer.js';
import RowMenu from './RowMenu.jsx';

const CHECK = <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2.2" /></svg>;
const PLAY = <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M5 3v10l8-5z" fill="currentColor" /></svg>;
const STOP = <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor" /></svg>;

/**
 * Vazifa qatori: belgilash, asosiy ma'lumot, taymer. Bosilsa tahrirlash oynasi ochiladi.
 * card=true: Bugun ekranidagi asosiy ish kartasi ("Boshlash"/"To'xtatish" so'z bilan).
 * menu: "⋯" ichidagi qo'shimcha amallar ([{ label, onClick, danger }]).
 */
export default function TaskRow({ task: t, today, onOpen, onChanged, showContext = true, actions = null, menu = null, card = false, mark = null, compact = false }) {
  const timer = useTimer();
  const running = timer?.task_id === t.id;
  const elapsed = useElapsed(running && card ? timer.started_at : null);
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
    haptic();
    if (running) await stopTimer();
    else await startTimer(t.id);
    onChanged?.();
  }

  const meta = [
    t.due_date && (!card || overdue) && !(compact && t.due_date === today) && <span key="d" className={overdue ? 'overdue' : ''}>{overdue ? 'Muddati o\u2018tgan: ' : ''}{dueLabel(t.due_date, today)}</span>,
    showContext && !card && (t.project_title || t.goal_title || t.area_name) && <span key="c">{t.project_title || t.goal_title || t.area_name}</span>,
    t.spent_min > 0 && <span key="s">{minutesLabel(t.spent_min)}{t.estimate_min ? ` / ${minutesLabel(t.estimate_min)}` : ''}</span>,
    !t.spent_min && t.estimate_min && <span key="e">reja {minutesLabel(t.estimate_min)}</span>,
    !done && t.postponed_count >= 3 && <span key="p" className="overdue">{t.postponed_count} marta ko'chirilgan</span>,
  ].filter(Boolean);

  const open = () => onOpen?.(t);
  const row = (
    <div className={`task-row ${done ? 'done' : ''}`} onClick={card ? undefined : open} role={card ? undefined : 'button'} tabIndex={card ? undefined : 0}
      onKeyDown={card ? undefined : (e) => e.key === 'Enter' && open()}>
      <button className={`checkbox ${done ? 'on' : ''}`} onClick={toggle} aria-label={done ? 'Bajarilmagan deb belgilash' : 'Bajarildi deb belgilash'} aria-pressed={done}>
        {done && CHECK}
      </button>
      <div className="grow">
        <div className="task-title">{mark && <span className="mit-num" title="Asosiy ish">{mark}</span>}{t.priority === 1 && !done && <span className="prio" title="Yuqori ustuvorlik" aria-label="Yuqori ustuvorlik">●</span>}{t.title}</div>
        {meta.length > 0 && <div className="muted small task-meta">{meta.reduce((acc, el, i) => (i ? [...acc, ' · ', el] : [el]), [])}</div>}
      </div>
      {actions}
      {menu && !done && <RowMenu items={menu} />}
      {!done && !card && (
        <button className={`timer-btn ${running ? 'on' : ''}`} onClick={timerClick} aria-label={running ? "Taymerni to'xtatish" : 'Taymerni boshlash'} title={running ? "To'xtatish" : 'Boshlash'}>
          {running ? STOP : PLAY}
        </button>
      )}
    </div>
  );

  if (!card) return row;
  return (
    <div className={`card mit-card ${done ? 'done' : ''} ${running ? 'running' : ''}`} onClick={open} role="button" tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && open()}>
      {row}
      {(t.goal_title || t.project_title) && (
        <div className="mit-chain small">
          <span className="muted">{[t.goal_title, t.project_title].filter(Boolean).join(' → ')}</span>
          {t.project_outcome && <div><span className="muted">Natija:</span> {t.project_outcome}</div>}
        </div>
      )}
      {!t.goal_title && !t.project_title && <div className="mit-chain small muted">Maqsadga bog'lanmagan</div>}
      {!done && (
        <div className="mit-foot">
          {running ? (
            <>
              <span className="live-dot" aria-hidden="true" />
              <span className="elapsed" role="timer">{elapsed}</span>
              <button className="btn sm dark" onClick={timerClick}>{STOP}To'xtatish</button>
            </>
          ) : (
            <button className="btn sm" onClick={timerClick}>{PLAY}Boshlash</button>
          )}
        </div>
      )}
    </div>
  );
}
