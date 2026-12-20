import { dateWithYear } from '../format.js';
import GoalProgress from './GoalProgress.jsx';

export const GOAL_STATUS = { active: 'Faol', paused: "To'xtatilgan", achieved: 'Erishildi', dropped: 'Voz kechildi' };

export default function GoalRow({ goal: g, showArea = false }) {
  return (
    <a className="goal-row" href={`#/goals/${g.id}`}>
      <div className="row between">
        <div className="goal-title">
          {g.priority === 1 && <span className="prio" title="Yuqori ustuvorlik">●</span>}
          {g.title}
        </div>
        {g.status !== 'active' ? <span className="tag">{GOAL_STATUS[g.status]}</span>
          : g.is_focus ? <span className="tag ok">Fokus</span>
          : g.readiness && !g.readiness.ready ? <span className="tag" title="Fokusga olish uchun ma'lumot yetishmaydi">To'liq emas · {g.readiness.missing.length}</span> : null}
      </div>
      <p className="muted small meta">
        {[showArea && g.area_name, g.parent_title && `↳ ${g.parent_title}`, g.target_date && `muddat ${dateWithYear(g.target_date)}`, g.open_projects ? `${g.open_projects} ta loyiha` : null]
          .filter(Boolean).join(' · ')}
      </p>
      <GoalProgress goal={g} />
    </a>
  );
}
