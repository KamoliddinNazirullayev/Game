import { useState } from 'react';
import { api } from '../api.js';

export const PROJECT_STATUS = { planned: 'Rejada', active: 'Faol', on_hold: "To'xtatilgan", done: 'Tugallangan', dropped: 'Bekor qilingan' };

export default function ProjectForm({ areas, goals = [], project, defaultGoalId, defaultAreaId, onSaved }) {
  const [f, setF] = useState(() => ({
    title: project?.title || '',
    description: project?.description || '',
    goal_id: String(project?.goal_id ?? defaultGoalId ?? ''),
    area_id: String(project?.area_id ?? defaultAreaId ?? areas[0]?.id ?? ''),
    status: project?.status || 'active',
    start_date: project?.start_date || '',
    target_date: project?.target_date || '',
  }));
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const goal = goals.find((g) => String(g.id) === f.goal_id);

  async function submit(e) {
    e.preventDefault();
    setError('');
    const body = {
      title: f.title, description: f.description, status: f.status,
      goal_id: f.goal_id ? Number(f.goal_id) : null,
      area_id: goal ? goal.area_id : Number(f.area_id),
      start_date: f.start_date || null, target_date: f.target_date || null,
    };
    try {
      const r = project ? await api(`projects/${project.id}`, { method: 'PATCH', body }) : await api('projects', { method: 'POST', body });
      onSaved(r.project);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <form onSubmit={submit} className="form">
      <label className="field"><span>Loyiha</span><input value={f.title} onChange={set('title')} required maxLength={160} autoFocus /></label>
      <label className="field"><span>Qaysi maqsadga xizmat qiladi</span>
        <select value={f.goal_id} onChange={set('goal_id')}>
          <option value="">Maqsadga bog'lanmagan</option>
          {goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
        </select>
      </label>
      {!goal && (
        <label className="field"><span>Yo'nalish</span>
          <select value={f.area_id} onChange={set('area_id')}>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        </label>
      )}
      <div className="field-row">
        <label className="field"><span>Holat</span>
          <select value={f.status} onChange={set('status')}>{Object.entries(PROJECT_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
        <label className="field"><span>Muddat</span><input type="date" value={f.target_date} onChange={set('target_date')} /></label>
      </div>
      <label className="field"><span>Tavsif (ixtiyoriy)</span><textarea value={f.description} onChange={set('description')} maxLength={2000} /></label>
      {error && <p className="error">{error}</p>}
      <button className="btn wide">{project ? 'Saqlash' : "Loyiha qo'shish"}</button>
    </form>
  );
}
