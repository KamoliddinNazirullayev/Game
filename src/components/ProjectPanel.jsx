import { useState } from 'react';
import { api } from '../api.js';
import ProjectForm from './ProjectForm.jsx';
import TaskQuickAdd from './TaskQuickAdd.jsx';

/** Loyiha oynasi: keyingi qadam (yo'q bo'lsa — qo'shish) va tahrirlash formasi. */
export default function ProjectPanel({ project, areas, goals, defaultGoalId, onSaved, onChanged }) {
  const [p, setP] = useState(project);
  async function refresh() {
    const d = await api(`projects/${p.id}`);
    setP(d.project);
    onChanged?.();
  }
  return (
    <>
      {p && (
        <section className={`next-box ${p.stalled ? 'stalled' : ''}`}>
          {p.outcome && <p className="small"><span className="muted">Natija:</span> {p.outcome}</p>}
          {p.next_task_title
            ? <p className="small"><span className="muted">Keyingi qadam:</span> <b>{p.next_task_title}</b>{p.open_tasks > 1 && <span className="muted"> · yana {p.open_tasks - 1} ta ochiq vazifa</span>}</p>
            : <p className="small">{p.stalled ? "Loyiha to'xtab qolgan: keyingi aniq qadam yo'q. Bitta jismoniy, aniq harakat yozing." : "Ochiq vazifa yo'q."}</p>}
          <TaskQuickAdd context={{ project_id: p.id }} onAdded={refresh} />
        </section>
      )}
      <ProjectForm areas={areas} goals={goals} project={p} defaultGoalId={defaultGoalId} onSaved={onSaved} />
    </>
  );
}
