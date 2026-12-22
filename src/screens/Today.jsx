import { useCallback, useEffect, useState } from 'react';
import { api, haptic } from '../api.js';
import { longDate, localToday, addDaysLocal } from '../format.js';
import { targetLabel } from '../habits/util.js';
import DailyPlan from '../components/DailyPlan.jsx';

const CHECK = <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2.2" /></svg>;

export default function Today({ areas = [] }) {
  const [which, setWhich] = useState('today');
  const [habits, setHabits] = useState(null);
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

  async function toggleHabit(h) {
    haptic();
    if (h.today_status === 'done') await api(`habits/${h.id}/log`, { method: 'DELETE' });
    else await api(`habits/${h.id}/log`, { method: 'POST', body: { status: 'done' } });
    load();
  }

  const habitBlock = (
    <section className="habits-block">
      <div className="section-title">
        <h2>Odatlar</h2>
        <span className="muted">{todays.length > 0 && `${done} / ${todays.length} · `}<a className="plain-link" href="#/habits">Tahrirlash</a></span>
      </div>
      {habits === null ? <p className="muted small">Yuklanmoqda…</p> : todays.length === 0 ? (
        <p className="muted small plan-hint">{habits.length ? "Bugun rejada odat yo'q." : <a href="#/habits">Odat qo'shish ›</a>}</p>
      ) : (
        <div className="habit-chips">
          {todays.map((h) => {
            const on = h.today_status === 'done';
            const skipped = h.today_status === 'skipped';
            const sub = skipped ? "o'tkazildi" : targetLabel(h);
            return (
              <button key={h.id} className={`glass habit-chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => toggleHabit(h)}
                aria-label={`${h.name}${on ? ': bajarildi, bekor qilish' : ': bajarildi deb belgilash'}`}>
                {on && CHECK}{h.name}{sub && <span className="sub">· {sub}</span>}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );

  return (
    <>
      <header className="page-head">
        <p className="eyebrow">{longDate(new Date(day + 'T12:00:00'))}</p>
        <div className="row between">
          <h1>{which === 'today' ? 'Bugun' : 'Ertaga'}</h1>
          <div className="seg" role="tablist" aria-label="Kun">
            <button role="tab" aria-selected={which === 'today'} className={which === 'today' ? 'on' : ''} onClick={() => setWhich('today')}>Bugun</button>
            <button role="tab" aria-selected={which === 'tomorrow'} className={which === 'tomorrow' ? 'on' : ''} onClick={() => setWhich('tomorrow')}>Ertaga</button>
          </div>
        </div>
      </header>

      <DailyPlan key={day} day={day} isToday={which === 'today'} areas={areas}
        habitStats={{ done, total: todays.length }} onPlanTomorrow={() => setWhich('tomorrow')}
        habits={which === 'today' && habitBlock} />
    </>
  );
}
