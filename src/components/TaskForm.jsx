import { useEffect, useState } from 'react';
import { api, confirmAction } from '../api.js';
import { longDate, minutesLabel, localToday } from '../format.js';
import More from './More.jsx';
import { useSpaces, TASK_KINDS } from '../spaces.js';

const STATUS = { inbox: 'Inbox', planned: 'Rejalashtirilgan', in_progress: 'Bajarilmoqda', done: 'Bajarildi', cancelled: 'Bekor qilindi' };
const PRIORITIES = [[1, 'Yuqori'], [2, "O'rta"], [3, 'Past']];

/** Vazifani tahrirlash: barcha maydonlar, ishlangan vaqt tarixi va qo'lda vaqt qo'shish. */
export default function TaskForm({ task, areas, onSaved, onClose }) {
  const [goals, setGoals] = useState([]);
  const [projects, setProjects] = useState([]);
  const [entries, setEntries] = useState([]);
  const [f, setF] = useState({
    title: task.title, description: task.description || '', area_id: String(task.area_id || ''), goal_id: String(task.goal_id || ''),
    project_id: String(task.project_id || ''), priority: task.priority, due_date: task.due_date || '', estimate_min: String(task.estimate_min || ''), status: task.status,
    kind: task.kind || 'outcome', space_id: String(task.space_id || ''),
  });
  const spaces = (useSpaces() || []).filter((sp) => TASK_KINDS.includes(sp.kind));
  const [minutes, setMinutes] = useState('');
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const loadEntries = () => api(`tasks/${task.id}`).then((d) => setEntries(d.time_entries)).catch(() => {});
  useEffect(() => {
    api('goals?status=open').then((d) => setGoals(d.goals)).catch(() => {});
    api('projects?status=open').then((d) => setProjects(d.projects)).catch(() => {});
    loadEntries();
  }, [task.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(e) {
    e.preventDefault();
    setError('');
    try {
      await api(`tasks/${task.id}`, {
        method: 'PATCH',
        body: {
          title: f.title, description: f.description, priority: Number(f.priority), status: f.status, kind: f.kind,
          due_date: f.due_date || null, estimate_min: f.estimate_min ? Number(f.estimate_min) : null,
          area_id: f.area_id ? Number(f.area_id) : null, space_id: f.space_id ? Number(f.space_id) : null, goal_id: f.goal_id ? Number(f.goal_id) : null, project_id: f.project_id ? Number(f.project_id) : null,
        },
      });
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  }

  async function addTime(e) {
    e.preventDefault();
    const m = Number(minutes);
    if (!Number.isInteger(m) || m < 1) return setError("Daqiqani butun son bilan kiriting");
    try {
      await api('time', { method: 'POST', body: { task_id: task.id, minutes: m, day: localToday() } });
      setMinutes('');
      loadEntries();
    } catch (err) {
      setError(err.message);
    }
  }

  async function removeEntry(id) {
    await api(`time/${id}`, { method: 'DELETE' }).catch((err) => setError(err.message));
    loadEntries();
  }

  async function archive() {
    if (!(await confirmAction(`"${task.title}" vazifasini arxivlaysizmi?`))) return;
    await api(`tasks/${task.id}`, { method: 'DELETE' });
    onSaved();
  }

  const total = entries.reduce((s, x) => s + x.minutes, 0);
  return (
    <div className="form">
      <form onSubmit={save}>
        <label className="field"><span>Vazifa</span><input value={f.title} onChange={set('title')} required maxLength={200} /></label>
        <div className="field-row">
          <label className="field"><span>Muddat</span><input type="date" value={f.due_date} onChange={set('due_date')} /></label>
          <label className="field"><span>Bo'lim</span>
            <select value={f.space_id} onChange={set('space_id')}>
              <option value="">Umumiy</option>
              {spaces.map((sp) => <option key={sp.id} value={sp.id}>{sp.name}</option>)}
            </select>
          </label>
        </div>
        <label className="field"><span>Taxminiy vaqt, daq</span><input value={f.estimate_min} onChange={set('estimate_min')} inputMode="numeric" placeholder="Masalan 10 yoki 90" /></label>
        <More label="holat, maqsad, loyiha, izoh">
          <label className="field"><span>Maqsad</span>
            <select value={f.goal_id} onChange={set('goal_id')}>
              <option value="">Maqsadsiz</option>
              {goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
            </select>
          </label>
          <div className="field-row">
            <label className="field"><span>Holat</span>
              <select value={f.status} onChange={set('status')}>{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            </label>
            <label className="field"><span>Ustuvorlik</span>
              <select value={f.priority} onChange={set('priority')}>{PRIORITIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            </label>
          </div>
          <label className="field"><span>Turi</span>
            <select value={f.kind} onChange={set('kind')}>
              <option value="outcome">Natija — maqsadni oldinga suradi</option>
              <option value="maintenance">Qo'llab-quvvatlash — kundalik, zarur ish</option>
            </select>
          </label>
          {projects.length > 0 && (
            <label className="field"><span>Loyiha</span>
              <select value={f.project_id} onChange={set('project_id')}>
                <option value="">Loyihasiz</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
            </label>
          )}
          {areas.length > 0 && <label className="field"><span>Yo'nalish</span>
            <select value={f.area_id} onChange={set('area_id')}>
              <option value="">Tanlanmagan</option>
              {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>}
          <label className="field"><span>Izoh</span><textarea value={f.description} onChange={set('description')} maxLength={4000} /></label>
        </More>
        {error && <p className="error">{error}</p>}
        <button className="btn wide">Saqlash</button>
      </form>

      <More label={`ishlangan vaqt${total ? ` (${minutesLabel(total)})` : ''}`}>
      <section className="sub-section">
        <div className="row between"><h3>Ishlangan vaqt</h3><span className="muted small">{minutesLabel(total)}</span></div>
        <form className="row" onSubmit={addTime}>
          <input className="grow" value={minutes} onChange={(e) => setMinutes(e.target.value)} inputMode="numeric" placeholder="Daqiqa, bugun uchun" aria-label="Daqiqa" />
          <button className="btn ghost">Qo'shish</button>
        </form>
        <ul className="history">
          {entries.map((x) => (
            <li key={x.id}>
              <div className="grow"><b>{minutesLabel(x.minutes)}</b><span className="muted small"> · {longDate(x.day)}{x.started_at ? ' · taymer' : ''}</span>{x.note && <div className="muted small">{x.note}</div>}</div>
              <button className="link small" onClick={() => removeEntry(x.id)}>O'chirish</button>
            </li>
          ))}
        </ul>
      </section>

      </More>

      <div className="row between">
        <button className="link danger small" onClick={archive}>Vazifani arxivlash</button>
        <button className="link small" onClick={onClose}>Yopish</button>
      </div>
    </div>
  );
}
