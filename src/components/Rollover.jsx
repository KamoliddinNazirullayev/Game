import { useCallback, useEffect, useState } from 'react';
import { api, haptic } from '../api.js';
import { localToday, addDaysLocal, dueLabel } from '../format.js';
import Sheet from './Sheet.jsx';
import TaskForm from './TaskForm.jsx';

const FLAG = 3;
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);

/**
 * Muddati o'tgan vazifalar. Ular hech qachon o'zi ko'chmaydi: har biri uchun foydalanuvchi qaror qiladi.
 * Ko'p marta ko'chirilgan vazifa alohida belgilanadi: uni qayta ko'rib chiqish taklif qilinadi.
 */
export default function Rollover({ areas = [] }) {
  const [tasks, setTasks] = useState([]);
  const [picking, setPicking] = useState(null);
  const [date, setDate] = useState('');
  const [openTask, setOpenTask] = useState(null);
  const [error, setError] = useState('');
  const today = localToday();

  const load = useCallback(() => api('tasks?view=overdue').then((d) => setTasks(d.tasks)).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  if (tasks.length === 0 && !openTask) return null;

  async function decide(t, body) {
    setError('');
    try {
      await api(`tasks/${t.id}`, { method: 'PATCH', body });
      haptic();
      setPicking(null);
      await load();
      window.dispatchEvent(new Event('lifeos:changed'));
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <section className="card rollover">
      <div className="row between">
        <h2>Muddati o'tgan: {tasks.length} ta</h2>
      </div>
      <p className="muted small section-note">Bular o'zi ko'chmaydi. Har biri uchun qaror qiling: boshqa kunga, Inbox'ga, bekor qilish yoki qayta ko'rib chiqish.</p>
      <ul className="plain">
        {tasks.map((t) => {
          const late = daysBetween(t.due_date, today);
          const flagged = t.postponed_count >= FLAG;
          return (
            <li key={t.id} className="rollover-item">
              <div className="row between">
                <span className="grow">{t.title}</span>
                {flagged && <span className="tag bad" title="Ko'p marta ko'chirilgan">{t.postponed_count} marta ko'chirildi</span>}
              </div>
              <div className="muted small">{late} kun kechikdi ({dueLabel(t.due_date, today)}){t.project_title ? ` · ${t.project_title}` : ''}</div>
              {flagged && <p className="small">Bu vazifa qayta-qayta surilyapti. Ehtimol uni kichikroq qadamga bo'lish, boshqaga topshirish yoki voz kechish kerak.</p>}
              <div className="chips">
                <button className="chip" onClick={() => decide(t, { due_date: today })}>Bugun</button>
                <button className="chip" onClick={() => decide(t, { due_date: addDaysLocal(today, 1) })}>Ertaga</button>
                <button className={`chip ${picking === t.id ? 'on' : ''}`} onClick={() => { setPicking(picking === t.id ? null : t.id); setDate(addDaysLocal(today, 2)); }}>Boshqa kun</button>
                <button className="chip" onClick={() => decide(t, { due_date: null, status: 'inbox' })}>Inbox</button>
                <button className="chip" onClick={() => decide(t, { status: 'cancelled' })}>Bekor qilish</button>
                <button className="chip" onClick={() => setOpenTask(t)}>Qayta ko'rib chiqish</button>
              </div>
              {picking === t.id && (
                <div className="row pick-date">
                  <input type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} aria-label="Yangi muddat" />
                  <button className="btn sm" disabled={!date} onClick={() => decide(t, { due_date: date })}>Saqlash</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {error && <p className="error">{error}</p>}
      {openTask && (
        <Sheet title="Vazifani qayta ko'rib chiqish" onClose={() => setOpenTask(null)}>
          <TaskForm task={openTask} areas={areas} onSaved={() => { setOpenTask(null); load(); window.dispatchEvent(new Event('lifeos:changed')); }} onClose={() => setOpenTask(null)} />
        </Sheet>
      )}
    </section>
  );
}
