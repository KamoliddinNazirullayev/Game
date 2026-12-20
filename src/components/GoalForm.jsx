import { useEffect, useState } from 'react';
import { api } from '../api.js';

const PRIORITIES = [[1, 'Yuqori'], [2, "O'rta"], [3, 'Past']];
export const LEVELS = { long_term: 'Uzoq muddatli', milestone: 'Bosqich (yillik/choraklik)' };
const strOrEmpty = (v) => (v === null || v === undefined ? '' : String(v));
const toNum = (s) => {
  if (String(s).trim() === '') return null;
  const n = Number(String(s).replace(',', '.').replace(/\s/g, ''));
  return Number.isFinite(n) ? n : NaN;
};

/**
 * Maqsad yaratish/tahrirlash. `initial` spec taklifidan kelishi mumkin: foydalanuvchi ko'rib, o'zgartirib, tasdiqlaydi.
 * Metrikaga bog'lansa, joriy qiymat metrikadan olinadi; bog'lanmasa, qo'lda kiritiladi.
 */
export default function GoalForm({ areas, goal, initial = {}, defaultAreaId, defaultParentId, onSaved, submitLabel }) {
  const src = goal || initial;
  const [metrics, setMetrics] = useState([]);
  const [parents, setParents] = useState([]);
  const [f, setF] = useState(() => ({
    title: src.title || '',
    description: src.description || '',
    area_id: src.area_id || areas.find((a) => a.key === src.area)?.id || defaultAreaId || areas[0]?.id,
    parent_id: strOrEmpty(src.parent_id ?? defaultParentId),
    metric_id: strOrEmpty(src.metric_id),
    target_value: strOrEmpty(src.target_value),
    baseline_value: strOrEmpty(src.baseline_value),
    current_value: goal && !goal.metric_id ? strOrEmpty(goal.current_value) : '',
    unit: src.own_unit ?? src.unit ?? '',
    start_date: src.start_date || '',
    target_date: src.target_date || '',
    priority: src.priority || 2,
    level: src.level || 'long_term',
    measure: src.measure || '',
    review_date: src.review_date || '',
  }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    api('metrics').then((d) => setMetrics(d.metrics)).catch(() => {});
    api('goals?status=open').then((d) => setParents(d.goals.filter((g) => !g.parent_id && g.id !== goal?.id))).catch(() => {});
  }, [goal?.id]);

  const areaMetrics = metrics.filter((m) => String(m.area_id) === String(f.area_id) || String(m.id) === String(f.metric_id));
  const linked = metrics.find((m) => String(m.id) === String(f.metric_id));

  async function submit(e) {
    e.preventDefault();
    setError('');
    const target = toNum(f.target_value), base = toNum(f.baseline_value), cur = toNum(f.current_value);
    if ([target, base, cur].some((n) => Number.isNaN(n))) return setError("Raqamli maydonlarda faqat son bo'lishi kerak");
    const body = {
      title: f.title, description: f.description, area_id: Number(f.area_id),
      parent_id: f.parent_id ? Number(f.parent_id) : null, metric_id: f.metric_id ? Number(f.metric_id) : null,
      target_value: target, baseline_value: base, start_date: f.start_date || null, target_date: f.target_date || null,
      priority: Number(f.priority), unit: f.metric_id ? null : f.unit.trim() || null,
      level: f.parent_id ? 'milestone' : f.level, measure: f.measure.trim() || null, review_date: f.review_date || null,
    };
    if (!f.metric_id) body.current_value = cur;
    if (!goal && initial.key) body.suggestion_key = initial.key;
    setBusy(true);
    try {
      const r = goal ? await api(`goals/${goal.id}`, { method: 'PATCH', body }) : await api('goals', { method: 'POST', body });
      onSaved(r.goal);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="form">
      {initial.source && <p className="quote small">Spec'da: "{initial.source}"</p>}
      <label className="field"><span>Maqsad</span>
        <input value={f.title} onChange={set('title')} required maxLength={160} autoFocus={!initial.key} />
      </label>
      <div className="field-row">
        <label className="field"><span>Yo'nalish</span>
          <select value={f.area_id} onChange={set('area_id')}>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        </label>
        <label className="field"><span>Ustuvorlik</span>
          <select value={f.priority} onChange={set('priority')}>{PRIORITIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
      </div>
      <label className="field"><span>Ota-maqsad (ixtiyoriy)</span>
        <select value={f.parent_id} onChange={set('parent_id')}>
          <option value="">Yo'q — mustaqil maqsad</option>
          {parents.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
        </select>
      </label>
      {!f.parent_id && (
        <label className="field"><span>Daraja</span>
          <select value={f.level} onChange={set('level')}>{Object.entries(LEVELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
      )}

      <fieldset className="group">
        <legend>Raqamli natija</legend>
        <label className="field"><span>Qanday o'lchanadi</span>
          <input value={f.measure} onChange={set('measure')} maxLength={200} placeholder="Masalan: oyiga yangi mijozlar soni" />
        </label>
        <label className="field"><span>Metrikaga bog'lash</span>
          <select value={f.metric_id} onChange={set('metric_id')}>
            <option value="">Bog'lanmagan — qiymatni qo'lda yangilayman</option>
            {areaMetrics.map((m) => <option key={m.id} value={m.id}>{m.name}{m.unit ? ` (${m.unit})` : ''}</option>)}
          </select>
        </label>
        <div className="field-row">
          <label className="field"><span>Maqsad qiymati</span><input value={f.target_value} onChange={set('target_value')} inputMode="decimal" placeholder="Ixtiyoriy" /></label>
          {!f.metric_id && <label className="field"><span>Birlik</span><input value={f.unit} onChange={set('unit')} maxLength={20} placeholder="USD, dona" /></label>}
        </div>
        <div className="field-row">
          <label className="field"><span>Boshlang'ich qiymat</span><input value={f.baseline_value} onChange={set('baseline_value')} inputMode="decimal" placeholder={linked && !goal ? 'Metrikaning hozirgi qiymati' : 'Ixtiyoriy'} /></label>
          {!f.metric_id && <label className="field"><span>Hozirgi qiymat</span><input value={f.current_value} onChange={set('current_value')} inputMode="decimal" placeholder="Ixtiyoriy" /></label>}
        </div>
        <p className="muted small">Progress = boshlang'ich qiymatdan maqsadgacha bosib o'tilgan ulush. Qarzni kamaytirish kabi maqsadlarda boshlang'ich qiymat muhim.</p>
      </fieldset>

      <div className="field-row">
        <label className="field"><span>Boshlanish</span><input type="date" value={f.start_date} onChange={set('start_date')} /></label>
        <label className="field"><span>Muddat</span><input type="date" value={f.target_date} onChange={set('target_date')} /></label>
      </div>
      <label className="field"><span>Ko'rib chiqish sanasi</span><input type="date" value={f.review_date} onChange={set('review_date')} /></label>
      <label className="field"><span>Tavsif (ixtiyoriy)</span><textarea value={f.description} onChange={set('description')} maxLength={2000} /></label>
      {error && <p className="error">{error}</p>}
      <button className="btn wide" disabled={busy}>{busy ? 'Saqlanmoqda…' : submitLabel || (goal ? 'Saqlash' : "Maqsadni qo'shish")}</button>
    </form>
  );
}
