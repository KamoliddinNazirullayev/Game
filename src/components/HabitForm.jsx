import { useState } from 'react';
import { api } from '../api.js';
import { WEEKDAYS } from '../habits/util.js';
import More from './More.jsx';

const FREQ = [['daily', 'Har kuni'], ['weekdays', 'Hafta kunlari'], ['times_per_week', 'Haftada N marta']];

/** Odat yaratish/tahrirlash. Ball yoki mukofot yo'q: faqat nima, qachon va qancha. */
export default function HabitForm({ areas, habit, defaultAreaId, onSaved }) {
  const [f, setF] = useState(() => ({
    name: habit?.name || '',
    notes: habit?.notes || '',
    area_id: habit?.area_id || defaultAreaId || areas[0]?.id,
    frequency_type: habit?.frequency_type || 'daily',
    weekdays: habit?.weekdays || [1, 2, 3, 4, 5],
    times_per_week: habit?.times_per_week || 3,
    target_value: habit?.target_value ?? '',
    unit: habit?.unit || '',
  }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const toggleDay = (n) => setF({ ...f, weekdays: f.weekdays.includes(n) ? f.weekdays.filter((d) => d !== n) : [...f.weekdays, n] });

  async function submit(e) {
    e.preventDefault();
    setError('');
    const target = String(f.target_value).trim() === '' ? null : Number(String(f.target_value).replace(',', '.'));
    if (Number.isNaN(target)) return setError("Miqdor son bo'lishi kerak");
    if (f.frequency_type === 'weekdays' && !f.weekdays.length) return setError('Kamida bitta kunni tanlang');
    const body = {
      name: f.name, notes: f.notes, area_id: Number(f.area_id), frequency_type: f.frequency_type,
      weekdays: f.weekdays, times_per_week: Number(f.times_per_week), target_value: target, unit: f.unit.trim() || null,
    };
    setBusy(true);
    try {
      const r = habit ? await api(`habits/${habit.id}`, { method: 'PATCH', body }) : await api('habits', { method: 'POST', body });
      onSaved(r.habit);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="form">
      <label className="field"><span>Odat</span>
        <input value={f.name} onChange={set('name')} required maxLength={120} autoFocus={!habit} placeholder="Masalan: 30 daqiqa yurish" />
      </label>
      <div className="field"><span>Chastota</span>
        <div className="seg full">{FREQ.map(([k, l]) => (
          <button type="button" key={k} className={f.frequency_type === k ? 'on' : ''} onClick={() => setF({ ...f, frequency_type: k })}>{l}</button>
        ))}</div>
      </div>
      {f.frequency_type === 'weekdays' && (
        <div className="chips weekdays">{WEEKDAYS.map(([n, l]) => (
          <button type="button" key={n} className={`chip ${f.weekdays.includes(n) ? 'on' : ''}`} onClick={() => toggleDay(n)} aria-pressed={f.weekdays.includes(n)}>{l}</button>
        ))}</div>
      )}
      {f.frequency_type === 'times_per_week' && (
        <label className="field"><span>Haftada necha marta</span>
          <select value={f.times_per_week} onChange={set('times_per_week')}>{[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n}</option>)}</select>
        </label>
      )}
      <More label="miqdor, yo'nalish, izoh" open={Boolean(habit && (habit.target_value != null || habit.notes))}>
      <label className="field"><span>Yo'nalish</span>
        <select value={f.area_id} onChange={set('area_id')}>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
      </label>
      <div className="field-row">
        <label className="field"><span>Miqdor (ixtiyoriy)</span><input inputMode="decimal" value={f.target_value} onChange={set('target_value')} placeholder="20" /></label>
        <label className="field"><span>Birlik</span><input value={f.unit} onChange={set('unit')} maxLength={30} placeholder="sahifa" /></label>
      </div>
      <label className="field"><span>Izoh</span><textarea value={f.notes} onChange={set('notes')} maxLength={1000} placeholder="Nega bu odat muhim, qanday bajariladi" /></label>
      </More>
      {error && <p className="error">{error}</p>}
      <button className="btn wide" disabled={busy}>{habit ? 'Saqlash' : "Odat qo'shish"}</button>
    </form>
  );
}
