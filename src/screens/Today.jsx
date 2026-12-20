import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { longDate, localToday, addDaysLocal } from '../format.js';
import Sheet from '../components/Sheet.jsx';
import HabitRow from '../components/HabitRow.jsx';
import HabitDetail from '../components/HabitDetail.jsx';
import DailyPlan from '../components/DailyPlan.jsx';

export default function Today({ areas = [] }) {
  const [which, setWhich] = useState('today');
  const [habits, setHabits] = useState(null);
  const [open, setOpen] = useState(null);
  const todayIso = localToday();
  const day = which === 'today' ? todayIso : addDaysLocal(todayIso, 1);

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
        <p className="eyebrow">{which === 'today' ? 'Bugun' : 'Ertaga'}</p>
        <div className="row between">
          <h1>{longDate(new Date(day + 'T12:00:00'))}</h1>
          <div className="seg" role="tablist">
            <button className={which === 'today' ? 'on' : ''} onClick={() => setWhich('today')}>Bugun</button>
            <button className={which === 'tomorrow' ? 'on' : ''} onClick={() => setWhich('tomorrow')}>Ertaga</button>
          </div>
        </div>
      </header>

      <DailyPlan key={day} day={day} isToday={which === 'today'} areas={areas} />

      {which === 'today' && (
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
      )}

      {which === 'today' && (
        <section className="card">
          <div className="row between">
            <h2>Kechki review</h2>
            <a className="btn sm ghost" href="#/review/daily">Kunni yakunlash</a>
          </div>
          <p className="muted small">Reja natijasi, energiya, kayfiyat va qisqa xulosa. Eslatma soat 21:00 da keladi.</p>
        </section>
      )}

      {open && (
        <Sheet title={open.name} onClose={() => setOpen(null)}>
          <HabitDetail habit={open} areas={areas} onChanged={load} onClose={() => setOpen(null)} />
        </Sheet>
      )}
    </>
  );
}
