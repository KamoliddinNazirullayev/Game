import { useCallback, useEffect, useState } from 'react';
import { api, confirmAction } from '../api.js';
import { IconBack } from '../icons.jsx';
import { dateWithYear } from '../format.js';
import Sheet from '../components/Sheet.jsx';
import GoalForm from '../components/GoalForm.jsx';
import GoalRow, { GOAL_STATUS } from '../components/GoalRow.jsx';
import GoalProgress from '../components/GoalProgress.jsx';
import GoalReadiness from '../components/GoalReadiness.jsx';
import { LEVELS } from '../components/GoalForm.jsx';
import ProjectForm, { PROJECT_STATUS } from '../components/ProjectForm.jsx';
import ValueForm from '../components/ValueForm.jsx';
import TaskRow from '../components/TaskRow.jsx';
import TaskForm from '../components/TaskForm.jsx';
import TaskQuickAdd from '../components/TaskQuickAdd.jsx';
import LineChart from '../components/LineChart.jsx';

const PRIORITY = { 1: 'Yuqori', 2: "O'rta", 3: 'Past' };

export default function GoalDetail({ id, areas = [] }) {
  const [data, setData] = useState(null);
  const [metric, setMetric] = useState(null);
  const [tasks, setTasks] = useState({ tasks: [] });
  const [openTask, setOpenTask] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const d = await api(`goals/${id}`);
      setData(d);
      setMetric(d.goal.metric_id ? await api(`metrics/${d.goal.metric_id}`) : null);
      setTasks(await api(`tasks?view=open&goal_id=${id}`));
    } catch (e) {
      setError(e.message);
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Yuklanmoqda…</p>;
  const { goal: g, children, projects } = data;
  const close = () => setSheet(null);

  async function setStatus(status) {
    await api(`goals/${g.id}`, { method: 'PATCH', body: { status } }).catch((e) => setError(e.message));
    load();
  }
  async function archive() {
    if (!(await confirmAction(`"${g.title}" maqsadini arxivlaysizmi? U ro'yxatlardan yo'qoladi, eksportda saqlanadi.`))) return;
    try {
      await api(`goals/${g.id}`, { method: 'DELETE' });
      window.location.hash = '/goals';
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <>
      <a className="back" href={g.parent_id ? `#/goals/${g.parent_id}` : '#/goals'}><IconBack /> {g.parent_title || 'Maqsadlar'}</a>
      <header className="page-head">
        <div className="row between">
          <h1>{g.title}</h1>
          <button className="link" onClick={() => setSheet('edit')}>Tahrirlash</button>
        </div>
        <p className="muted small">
          <a className="plain-link" href={`#/areas/${g.area_key}`}>{g.area_name}</a>
          {' · '}{LEVELS[g.level]} · {GOAL_STATUS[g.status]} · ustuvorlik: {PRIORITY[g.priority]}
          {g.target_date && <> · muddat {dateWithYear(g.target_date)}</>}
          {g.review_date && <> · ko'rib chiqish {dateWithYear(g.review_date)}</>}
        </p>
        {g.measure && <p className="muted small">O'lchov: {g.measure}</p>}
        {g.description && <p>{g.description}</p>}
      </header>

      {(['active', 'paused'].includes(g.status) || g.is_focus) && <GoalReadiness goal={g} onChanged={load} />}

      <section className="card">
        <GoalProgress goal={g} large />
        {g.metric_id ? (
          <>
            <p className="muted small">Joriy qiymat <a href={`#/metrics/${g.metric_id}`}>{g.metric_name}</a> metrikasidan olinadi.</p>
            {metric && <LineChart metric={{ ...metric.metric, target_value: g.target_value }} values={metric.values} height={150} />}
            {metric && <ValueForm metric={metric.metric} onSaved={load} compact />}
          </>
        ) : (
          g.target_value != null && <p className="muted small">Metrikaga bog'lanmagan: joriy qiymatni "Tahrirlash" orqali yangilaysiz.</p>
        )}
      </section>

      {!g.parent_id && (
        <section className="card">
          <div className="row between">
            <h2>Kichik maqsadlar</h2>
            <button className="link small" onClick={() => setSheet('child')}>+ Kichik maqsad</button>
          </div>
          {children.length === 0 ? <p className="muted small">Katta maqsadni o'lchanadigan qismlarga bo'lish mumkin. Masalan, "$10k/oy" uchun "15 ta faol mijoz".</p> : (
            <div className="list">{children.map((c) => <GoalRow key={c.id} goal={c} />)}</div>
          )}
        </section>
      )}

      <section className="card">
        <div className="row between">
          <h2>Loyihalar</h2>
          <button className="link small" onClick={() => setSheet('project')}>+ Loyiha</button>
        </div>
        {projects.length === 0 ? <p className="muted small">Bu maqsadga xizmat qiladigan loyiha yo'q.</p> : (
          <ul className="plain">
            {projects.map((p) => (
              <li key={p.id} className="row between">
                <button className="link-row" onClick={() => setSheet({ project: p })}>{p.title}</button>
                <span className="tag">{PROJECT_STATUS[p.status]}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Ochiq vazifalar</h2>
        <TaskQuickAdd context={{ goal_id: g.id }} onAdded={load} />
        <div className="list">
          {tasks.tasks.map((t) => <TaskRow key={t.id} task={t} today={tasks.today} onOpen={setOpenTask} onChanged={load} />)}
        </div>
      </section>

      <div className="actions status-actions">
        {g.status !== 'achieved' && <button className="btn ghost" onClick={() => setStatus('achieved')}>Erishildi</button>}
        {g.status === 'active' && <button className="btn ghost" onClick={() => setStatus('paused')}>To'xtatish</button>}
        {g.status !== 'active' && <button className="btn ghost" onClick={() => setStatus('active')}>Faollashtirish</button>}
        {g.status !== 'dropped' && <button className="btn ghost" onClick={() => setStatus('dropped')}>Voz kechish</button>}
      </div>
      <button className="link danger small" onClick={archive}>Maqsadni arxivlash</button>

      {openTask && <Sheet title="Vazifa" onClose={() => setOpenTask(null)}><TaskForm task={openTask} areas={areas} onSaved={() => { setOpenTask(null); load(); }} onClose={() => setOpenTask(null)} /></Sheet>}
      {sheet === 'edit' && <Sheet title="Maqsadni tahrirlash" onClose={close}><GoalForm areas={areas} goal={g} onSaved={() => { close(); load(); }} /></Sheet>}
      {sheet === 'child' && <Sheet title="Kichik maqsad" onClose={close}><GoalForm areas={areas} defaultAreaId={g.area_id} defaultParentId={g.id} onSaved={() => { close(); load(); }} /></Sheet>}
      {sheet === 'project' && <Sheet title="Yangi loyiha" onClose={close}><ProjectForm areas={areas} goals={[g]} defaultGoalId={g.id} onSaved={() => { close(); load(); }} /></Sheet>}
      {sheet?.project && <Sheet title="Loyiha" onClose={close}><ProjectForm areas={areas} goals={[g]} project={sheet.project} onSaved={() => { close(); load(); }} /></Sheet>}
    </>
  );
}
