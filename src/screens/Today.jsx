import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { longDate } from '../format.js';
import Sheet from '../components/Sheet.jsx';
import HabitRow from '../components/HabitRow.jsx';
import HabitDetail from '../components/HabitDetail.jsx';

export default function Today({ areas = [] }) {
  const [habits, setHabits] = useState(null);
  const [open, setOpen] = useState(null);

  const load = useCallback(() => api('habits').then((d) => setHabits(d.habits)).catch(() => setHabits([])), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    window.addEventListener('lifeos:changed', load);
    return () => window.removeEventListener('lifeos:changed', load);
  }, [load]);

  const todays = (habits || []).filter((h) => h.due_today || h.today_status);
  const done = todays.filter((h) => h.today_status === 'done').length;

  return (
    <>
      <header className="page-head">
        <p className="eyebrow">Bugun</p>
        <h1>{longDate()}</h1>
      </header>

      <section className="card">
        <div className="row between">
          <h2>Bugungi odatlar</h2>
          {todays.length > 0 && <span className="muted small">{done}/{todays.length}</span>}
        </div>
        {habits === null ? <p className="muted small">Yuklanmoqda…</p> : todays.length === 0 ? (
          <p className="muted small">{habits.length ? "Bugun rejada odat yo'q." : "Hali odat qo'shilmagan."}</p>
        ) : (
          <div className="list">{todays.map((h) => <HabitRow key={h.id} habit={h} onOpen={setOpen} onChanged={load} />)}</div>
        )}
        <a className="link small" href="#/habits">{habits?.length ? 'Barcha odatlar' : "Odat qo'shish"} ›</a>
      </section>

      <section className="card">
        <h2>Kunlik reja</h2>
        <p className="muted">Ertalabki reja, bugungi 3 asosiy ish va kechki review 5–6-bosqichlarda ishga tushadi. Hozircha vazifalarni <a href="#/tasks">Vazifalar</a> bo'limida yuriting.</p>
      </section>

      {open && (
        <Sheet title={open.name} onClose={() => setOpen(null)}>
          <HabitDetail habit={open} areas={areas} onChanged={load} onClose={() => setOpen(null)} />
        </Sheet>
      )}
    </>
  );
}
