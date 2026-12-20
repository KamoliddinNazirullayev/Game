import { useCallback, useEffect, useState } from 'react';
import { api, confirmAction, haptic } from '../api.js';
import { dueLabel } from '../format.js';
import { WEEKDAYS, frequencyLabel, targetLabel, rateLabel, isScheduled, weekGrid } from '../habits/util.js';
import HabitForm from './HabitForm.jsx';

const NEXT = { undefined: 'done', done: 'skipped', skipped: null };

/** Odat tafsiloti: so'nggi 8 hafta, o'tgan kunlarni belgilash, miqdor, tahrirlash va arxiv. */
export default function HabitDetail({ habit: initial, areas, onChanged, onClose }) {
  const [habit, setHabit] = useState(initial);
  const [logs, setLogs] = useState({});
  const [today, setToday] = useState(null);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(initial.today_value ?? '');
  const [error, setError] = useState('');

  const load = useCallback(() => api(`habits/${initial.id}`).then((d) => {
    setHabit(d.habit);
    setToday(d.today);
    setLogs(Object.fromEntries(d.logs.map((l) => [l.day, l])));
  }).catch((e) => setError(e.message)), [initial.id]);
  useEffect(() => { load(); }, [load]);

  async function setDay(day, status, extra = {}) {
    haptic();
    setError('');
    try {
      if (status) await api(`habits/${habit.id}/log`, { method: 'POST', body: { day, status, ...extra } });
      else await api(`habits/${habit.id}/log?day=${day}`, { method: 'DELETE', body: { day } });
      await load();
      onChanged?.();
    } catch (e) {
      setError(e.message);
    }
  }

  async function saveValue(e) {
    e.preventDefault();
    const n = Number(String(value).replace(',', '.'));
    if (String(value).trim() === '' || Number.isNaN(n)) return setError('Miqdorni son bilan kiriting');
    await setDay(today, 'done', { value: n });
  }

  async function archive() {
    if (!(await confirmAction(`"${habit.name}" odatini arxivlaysizmi? Tarixi saqlanadi.`))) return;
    await api(`habits/${habit.id}`, { method: 'DELETE' });
    onChanged?.();
    onClose();
  }

  async function restore() {
    await api(`habits/${habit.id}`, { method: 'PATCH', body: { archived: false } });
    await load();
    onChanged?.();
  }

  if (editing) {
    return <HabitForm areas={areas} habit={habit} onSaved={() => { setEditing(false); load(); onChanged?.(); }} />;
  }

  const archived = Boolean(habit.archived_at);
  const grid = today ? weekGrid(today) : [];
  const todayLog = today && logs[today];
  return (
    <div className="form">
      <p className="muted small">{habit.area_name} · {frequencyLabel(habit)}{targetLabel(habit) ? ` · ${targetLabel(habit)}` : ''}</p>
      {habit.notes && <p className="small">{habit.notes}</p>}

      <div className="stat-row">
        <div><p className="stat">{rateLabel(habit.rate_30) ?? '—'}</p><p className="muted small">So'nggi 30 kun</p></div>
        <div><p className="stat">{habit.week.done}/{habit.week.target}</p><p className="muted small">Bu hafta</p></div>
      </div>
      {habit.rate_30 === null && <p className="muted small">Foiz yetarli kun to'planganda chiqadi.</p>}

      {!archived && today && (
        <>
          <div className="seg full">
            <button type="button" className={todayLog?.status === 'done' ? 'on' : ''} onClick={() => setDay(today, todayLog?.status === 'done' ? null : 'done')}>Bajarildi</button>
            <button type="button" className={todayLog?.status === 'skipped' ? 'on' : ''} onClick={() => setDay(today, todayLog?.status === 'skipped' ? null : 'skipped')}>O'tkazish</button>
          </div>
          {habit.target_value !== null && (
            <form className="value-form row" onSubmit={saveValue}>
              <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder={`Bugun, ${habit.unit || 'miqdor'}`} aria-label="Bugungi miqdor" />
              <button className="btn sm">Yozish</button>
            </form>
          )}
        </>
      )}

      <div className="sub-section">
        <div className="row between"><h3>So'nggi 8 hafta</h3><span className="muted small">Kunni bosib belgilang</span></div>
        <div className="habit-grid" role="grid">
          <div className="habit-grid-row head">{WEEKDAYS.map(([n, l]) => <span key={n}>{l}</span>)}</div>
          {grid.map((week) => (
            <div className="habit-grid-row" key={week[0]}>
              {week.map((d) => {
                const l = logs[d];
                const future = d > today;
                const sched = isScheduled(habit, d);
                const cls = l?.status || (future ? 'future' : sched ? 'open' : 'off');
                return (
                  <button key={d} type="button" className={`cell ${cls} ${d === today ? 'today' : ''}`} disabled={future || archived}
                    title={`${dueLabel(d, today)}${l ? `: ${l.status === 'done' ? 'bajarildi' : "o'tkazildi"}${l.value !== null ? ` (${l.value})` : ''}` : ''}`}
                    onClick={() => setDay(d, NEXT[l?.status])}>
                    {l?.status === 'skipped' ? '–' : ''}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <p className="muted small legend"><span className="cell done" /> bajarildi <span className="cell skipped">–</span> o'tkazildi <span className="cell open" /> rejada edi</p>
      </div>

      {error && <p className="error">{error}</p>}
      <div className="row between actions">
        {archived ? <button className="link" onClick={restore}>Arxivdan qaytarish</button> : <button className="link" onClick={() => setEditing(true)}>Tahrirlash</button>}
        {!archived && <button className="link danger" onClick={archive}>Arxivlash</button>}
      </div>
    </div>
  );
}
