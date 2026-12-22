import { useCallback, useEffect, useState } from 'react';
import { api, haptic } from '../api.js';
import { localToday, addDaysLocal, dueLabel, minutesLabel } from '../format.js';
import Sheet from './Sheet.jsx';
import TaskForm from './TaskForm.jsx';

const FLAG = 3;
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);

/** Muddati o'tgan vazifalar. Ular o'zi ko'chmaydi. */
export function useOverdue() {
  const [tasks, setTasks] = useState(null);
  const load = useCallback(() => api('tasks?view=overdue').then((d) => setTasks(d.tasks)).catch(() => setTasks([])), []);
  useEffect(() => { load(); }, [load]);
  return [tasks, load];
}

/**
 * Muddati o'tgan ishlarni bittadan hal qilish: har biri uchun bitta savol.
 * Ko'p marta ko'chirilgan vazifa alohida belgilanadi: uni qayta ko'rib chiqish taklif qilinadi.
 */
export default function Rollover({ tasks, reload, areas = [], onDone, onSkip }) {
  const [more, setMore] = useState(false);
  const [picking, setPicking] = useState(false);
  const [date, setDate] = useState('');
  const [openTask, setOpenTask] = useState(null);
  const [error, setError] = useState('');
  const [total] = useState(() => tasks.length);
  const today = localToday();
  const t = tasks[0];

  useEffect(() => { if (tasks.length === 0) onDone?.(); }, [tasks.length, onDone]);
  if (!t) return null;

  async function decide(body) {
    setError('');
    try {
      await api(`tasks/${t.id}`, { method: 'PATCH', body });
      haptic();
      setMore(false);
      setPicking(false);
      await reload();
      window.dispatchEvent(new Event('lifeos:changed'));
    } catch (e) {
      setError(e.message);
    }
  }

  const late = daysBetween(t.due_date, today);
  const flagged = t.postponed_count >= FLAG;
  const n = Math.max(total, tasks.length);
  const meta = [
    `${late} kun kechikdi (${dueLabel(t.due_date, today)})`,
    t.estimate_min && `reja ${minutesLabel(t.estimate_min)}`,
    t.project_title || t.goal_title,
  ].filter(Boolean).join(' · ');

  return (
    <>
      <section className="card ask-card" key={t.id}>
        <p className="label">Muddati o'tgan · {n} tadan {n - tasks.length + 1}-si</p>
        <p className="ask-title">{t.title}</p>
        <p className="muted small">{meta}</p>
        {flagged && <p className="small warn-note">{t.postponed_count} marta ko'chirilgan. Uni kichikroq qadamga bo'lish yoki voz kechish kerakmi?</p>}
        <p className="ask-q">Bu ish bilan nima qilamiz?</p>
        <div className="ask-main">
          <button className="btn" onClick={() => decide({ due_date: today })}>Bugun qilaman</button>
          <button className="btn ghost" onClick={() => decide({ due_date: addDaysLocal(today, 1) })}>Ertaga</button>
        </div>
        {!more ? (
          <button className="link small" onClick={() => setMore(true)}>Boshqa kun, Inbox yoki bekor qilish ›</button>
        ) : (
          <div className="chips ask-more">
            <button className={`chip ${picking ? 'on' : ''}`} onClick={() => { setPicking((v) => !v); setDate(addDaysLocal(today, 2)); }}>Boshqa kun</button>
            <button className="chip" onClick={() => decide({ due_date: null, status: 'inbox' })}>Inbox'ga</button>
            <button className="chip" onClick={() => decide({ status: 'cancelled' })}>Bekor qilish</button>
            <button className="chip" onClick={() => setOpenTask(t)}>Tahrirlash</button>
          </div>
        )}
        {picking && (
          <div className="row pick-date">
            <input type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} aria-label="Yangi muddat" />
            <button className="btn sm" disabled={!date} onClick={() => decide({ due_date: date })}>Saqlash</button>
          </div>
        )}
        {error && <p className="error">{error}</p>}
      </section>
      {onSkip && <button className="link small skip-link" onClick={onSkip}>Hozircha o'tkazib yuborish</button>}
      {openTask && (
        <Sheet title="Vazifani tahrirlash" onClose={() => setOpenTask(null)}>
          <TaskForm task={openTask} areas={areas} onSaved={() => { setOpenTask(null); reload(); window.dispatchEvent(new Event('lifeos:changed')); }} onClose={() => setOpenTask(null)} />
        </Sheet>
      )}
    </>
  );
}
