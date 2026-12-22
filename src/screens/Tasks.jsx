import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import Sheet from '../components/Sheet.jsx';
import TaskRow from '../components/TaskRow.jsx';
import TaskForm from '../components/TaskForm.jsx';
import TaskQuickAdd from '../components/TaskQuickAdd.jsx';

/** Ishlar: uchta guruh (Bugun, Keyin, Inbox), filtrsiz. */
export default function Tasks({ areas = [] }) {
  const [data, setData] = useState(null);
  const [done, setDone] = useState(null);
  const [showDone, setShowDone] = useState(false);
  const [open, setOpen] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api('tasks?view=open').then(setData).catch((e) => setError(e.message));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    window.addEventListener('lifeos:changed', load);
    return () => window.removeEventListener('lifeos:changed', load);
  }, [load]);
  useEffect(() => {
    if (showDone) api('tasks?view=done').then((d) => setDone(d.tasks.slice(0, 30))).catch(() => {});
  }, [showDone]);

  const tasks = data?.tasks || [];
  const today = data?.today;
  const groups = [
    ['Bugun', tasks.filter((t) => t.status === 'in_progress' || (t.due_date && t.due_date <= today))],
    ['Keyin', tasks.filter((t) => t.status !== 'in_progress' && t.due_date && t.due_date > today).sort((a, b) => (a.due_date < b.due_date ? -1 : 1))],
    ['Inbox · sanasiz', tasks.filter((t) => t.status !== 'in_progress' && !t.due_date)],
  ];
  const row = (t) => <TaskRow key={t.id} task={t} today={today} onOpen={setOpen} onChanged={load} compact />;

  return (
    <>
      <header className="page-head">
        <h1>Ishlar</h1>
      </header>

      <section className="card">
        <TaskQuickAdd onAdded={load} />
      </section>

      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="muted">Yuklanmoqda…</p>}
      {data && tasks.length === 0 && <section className="card empty"><p className="muted">Ochiq ish yo'q. Xayolga kelganini yuqoriga yozib qo'ying.</p></section>}

      {groups.map(([title, items]) => items.length > 0 && (
        <section key={title}>
          <p className="group-title">{title} <span className="muted">· {items.length}</span></p>
          <div className="card other-tasks">{items.map(row)}</div>
        </section>
      ))}

      <button className="link small muted-link" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}>
        {showDone ? 'Yig\u2018ish' : 'Bajarilganlar ›'}
      </button>
      {showDone && done && (
        <div className="card other-tasks">{done.length ? done.map(row) : <p className="muted small" style={{ padding: '12px 0' }}>Hali yo'q.</p>}</div>
      )}

      {open && (
        <Sheet title="Ish" onClose={() => setOpen(null)}>
          <TaskForm task={open} areas={areas} onSaved={() => { setOpen(null); load(); }} onClose={() => setOpen(null)} />
        </Sheet>
      )}
    </>
  );
}
