import { useState } from 'react';
import { api } from '../api.js';
import { clockToMinutes, minutesToClock } from '../format.js';

const TYPES = [
  ['number', 'Son'], ['money', 'Pul'], ['scale', 'Baho 1–10'], ['duration', 'Davomiylik'], ['time_of_day', 'Kun vaqti (HH:MM)'],
];
const DIRECTIONS = [['up', "Ko'proq yaxshi"], ['down', 'Kamroq yaxshi'], ['range', 'Muayyan oraliq']];
const FREQUENCIES = [['daily', 'Har kuni'], ['weekly', 'Har hafta'], ['monthly', 'Har oy'], ['adhoc', 'Kerak bo\u2018lganda']];
const DEFAULT_UNIT = { scale: 'baho', time_of_day: 'vaqt' };

/** Metrika yaratish yoki tahrirlash. Maqsad qiymati ixtiyoriy: bo'sh qolsa, maqsad belgilanmagan hisoblanadi. */
export default function MetricForm({ areas, metric, defaultAreaId, onSaved }) {
  const [f, setF] = useState(() => ({
    area_id: metric?.area_id ?? defaultAreaId ?? areas[0]?.id,
    name: metric?.name ?? '',
    unit: metric?.unit ?? '',
    value_type: metric?.value_type ?? 'number',
    direction: metric?.direction ?? 'up',
    frequency: metric?.frequency ?? 'adhoc',
    target: metric?.target_value == null ? '' : metric.value_type === 'time_of_day' ? minutesToClock(metric.target_value) : String(metric.target_value),
  }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError('');
    let target = null;
    if (f.target.trim()) {
      target = f.value_type === 'time_of_day' ? clockToMinutes(f.target) : Number(f.target.replace(',', '.').replace(/\s/g, ''));
      if (target === null || !Number.isFinite(target)) return setError("Maqsad qiymati noto'g'ri");
    }
    const body = {
      area_id: Number(f.area_id), name: f.name, value_type: f.value_type, direction: f.direction, frequency: f.frequency,
      unit: f.unit.trim() || DEFAULT_UNIT[f.value_type] || '', target_value: target,
    };
    setBusy(true);
    try {
      const r = metric
        ? await api(`metrics/${metric.id}`, { method: 'PATCH', body })
        : await api('metrics', { method: 'POST', body });
      onSaved(r.metric);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const unitNeeded = !DEFAULT_UNIT[f.value_type];
  return (
    <form onSubmit={submit} className="form">
      <label className="field"><span>Nomi</span>
        <input value={f.name} onChange={set('name')} placeholder="Masalan: Oylik sof daromad" required maxLength={80} autoFocus />
      </label>
      <label className="field"><span>Yo'nalish</span>
        <select value={f.area_id} onChange={set('area_id')}>
          {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </label>
      <div className="field-row">
        <label className="field"><span>Turi</span>
          <select value={f.value_type} onChange={set('value_type')} disabled={Boolean(metric?.values_count)}>
            {TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        {unitNeeded && (
          <label className="field"><span>Birlik</span>
            <input value={f.unit} onChange={set('unit')} placeholder={f.value_type === 'money' ? 'USD yoki UZS' : 'kg, soat, dona'} required maxLength={20} />
          </label>
        )}
      </div>
      <div className="field-row">
        <label className="field"><span>Qaysi tomon yaxshi</span>
          <select value={f.direction} onChange={set('direction')}>
            {DIRECTIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="field"><span>Qanchalik tez-tez</span>
          <select value={f.frequency} onChange={set('frequency')}>
            {FREQUENCIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
      </div>
      <label className="field"><span>Maqsad qiymati (ixtiyoriy)</span>
        <input value={f.target} onChange={set('target')} inputMode={f.value_type === 'time_of_day' ? 'text' : 'decimal'} placeholder={f.value_type === 'time_of_day' ? '23:00' : "Bo'sh qoldirish mumkin"} />
      </label>
      {metric?.values_count > 0 && <p className="muted small">Qiymatlar kiritilgan metrikaning turini o'zgartirib bo'lmaydi.</p>}
      {error && <p className="error">{error}</p>}
      <button className="btn wide" disabled={busy}>{busy ? 'Saqlanmoqda…' : metric ? 'Saqlash' : 'Metrika yaratish'}</button>
    </form>
  );
}
