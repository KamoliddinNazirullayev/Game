import { PROJECT_STATUS } from './ProjectForm.jsx';
import { dateWithYear } from '../format.js';

/** Loyiha qatori: maqsad, keyingi qadam yoki "to'xtab qolgan" belgisi. */
export default function ProjectRow({ project: p, onOpen, showGoal = true }) {
  return (
    <li className="project-row">
      <button className="link-row" onClick={() => onOpen(p)}>
        <div className="row between">
          <span className="grow">{p.priority === 1 && <span className="prio" title="Yuqori ustuvorlik">● </span>}{p.title}</span>
          {p.stalled ? <span className="tag bad">To'xtab qolgan</span> : <span className="tag">{PROJECT_STATUS[p.status]}</span>}
        </div>
        <div className="muted small">
          {[showGoal && (p.goal_title || p.area_name), p.review_date && `ko'rib chiqish ${dateWithYear(p.review_date)}`].filter(Boolean).join(' · ')}
        </div>
        {p.next_task_title
          ? <div className="small next-step">Keyingi qadam: <b>{p.next_task_title}</b></div>
          : p.stalled && <div className="small next-step missing">Keyingi qadam belgilanmagan</div>}
      </button>
    </li>
  );
}
