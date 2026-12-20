import { useState } from 'react';
import { api, haptic } from '../api.js';
import { clockToMinutes, localToday } from '../format.js';

/** Metrikaga yangi qiymat yozish. Sana standart bo'yicha bugun, o'tgan sanani ham tanlash mumkin. */
export default function ValueForm({ metric, onSaved, compact = false }) {
  const [value, setValue] = useState('');
  const [day, setDay] = useState(localToday());
  const [note, setNote] = useState('');
  const [showMore, setShowMore] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isClock = metric.value_type === 'time_of_day';

  async function submit(e) {
    e.preventDefault();
    setError('');
    const v = isClock ? clockToMinutes(value) : Number(String(value).replace(',', '.').replace(/\s/g, ''));
    if (v === null || !Number.isFinite(v) || value === '') return setError(isClock ? 'Vaqtni HH:MM shaklida kiriting' : 'Son kiriting');
    setBusy(true);
    try {
      const r = await api(`metrics/${metric.id}/values`, { method: 'POST', body: { value: v, measured_on: day, note: note || undefined } });
      haptic();
      setValue('');
      setNote('');
      onSaved(r.metric);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className={`value-form ${compact ? 'compact' : ''}`}>
      <div className="row">
        <input
          className="grow"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          inputMode={isClock ? 'text' : 'decimal'}
          placeholder={isClock ? '23:30' : metric.value_type === 'scale' ? '1–10' : `Qiymat${metric.unit ? ', ' + metric.unit : ''}`}
          aria-label={`${metric.name} qiymati`}
        />
        <button className="btn" disabled={busy || value === ''}>{busy ? '…' : 'Yozish'}</button>
      </div>
      {showMore ? (
        <div className="field-row">
          <label className="field"><span>Sana</span><input type="date" value={day} max={localToday()} onChange={(e) => setDay(e.target.value)} /></label>
          <label className="field"><span>Izoh</span><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></label>
        </div>
      ) : (
        <button type="button" className="link small" onClick={() => setShowMore(true)}>Sana yoki izoh qo'shish</button>
      )}
      {error && <p className="error">{error}</p>}
    </form>
  );
}
