import { useCallback, useEffect, useState } from 'react';
import { api, confirmAction, haptic } from '../api.js';
import { IconBack } from '../icons.jsx';
import { dateWithYear, localToday } from '../format.js';
import Sheet from '../components/Sheet.jsx';
import GoalForm from '../components/GoalForm.jsx';
import GoalProgress from '../components/GoalProgress.jsx';
import ValueForm from '../components/ValueForm.jsx';
import TaskRow from '../components/TaskRow.jsx';
import TaskForm from '../components/TaskForm.jsx';
import TaskQuickAdd from '../components/TaskQuickAdd.jsx';

const daysLeft = (iso) => Math.round((new Date(iso + 'T12:00:00') - new Date(localToday() + 'T12:00:00')) / 86400000);

/** Maqsad: raqam, muddat va ishlar. Qolgan maydonlar "Tahrirlash" ichida. */
export default function GoalDetail({ id, areas = [] }) {
  const [data, setData] = useState(null);
  const [metric, setMetric] = useState(null);
  const [tasks, setTasks] = useState({ tasks: [] });
  const [openTask, setOpenTask] = useState(null);
  const [editing, setEditing] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [value, setValue] = useState('');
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

  if (error && !data) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Yuklanmoqda…</p>;
  const g = data.goal;
  const left = g.target_date ? daysLeft(g.target_date) : null;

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
  async function saveValue(e) {
    e.preventDefault();
    const n = Number(String(value).replace(',', '.').replace(/\s/g, ''));
    if (String(value).trim() === '' || !Number.isFinite(n)) return setError("Raqam kiriting");
    try {
      await api(`goals/${g.id}`, { method: 'PATCH', body: { current_value: n } });
      haptic();
      setUpdating(false);
      setError('');
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <a className="back" href="#/goals"><IconBack /> Maqsadlar</a>
      <header className="page-head">
        <h1>{g.title}</h1>
        <p className="muted small">
          {g.target_date ? <>Muddat {dateWithYear(g.target_date)}{left !== null && (left >= 0 ? ` · ${left} kun qoldi` : ` · ${-left} kun o'tdi`)}</> : 'Muddat belgilanmagan'}
          {g.status !== 'active' && ` · ${g.status === 'achieved' ? 'erishilgan' : g.status === 'paused' ? "to'xtatilgan" : 'voz kechilgan'}`}
        </p>
      </header>

      <section className="card">
        {g.measure && <p className="label">{g.measure}</p>}
        {g.target_value != null ? <GoalProgress goal={g} large /> : <p className="muted small">Raqam belgilanmagan. "Tahrirlash" orqali qo'shing.</p>}
        {g.target_value != null && (g.metric_id ? (
          metric && <ValueForm metric={metric.metric} onSaved={load} compact />
        ) : updating ? (
          <form className="row" onSubmit={saveValue} style={{ marginTop: 10 }}>
            <input className="grow" value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" autoFocus aria-label="Hozirgi raqam" placeholder="Hozirgi raqam" />
            <button className="btn sm">Saqlash</button>
          </form>
        ) : (
          <button className="btn sm ghost" style={{ marginTop: 10 }} onClick={() => { setValue(g.current_value ?? ''); setUpdating(true); }}>Raqamni yangilash</button>
        ))}
        {error && <p className="error">{error}</p>}
      </section>

      <section className="card">
        <p className="label">Ishlar</p>
        {tasks.tasks.length === 0 && <p className="warn-text small">Keyingi qadam yo'q. Bitta aniq ish yozing.</p>}
        <div className="list">
          {tasks.tasks.map((t, i) => <TaskRow key={t.id} task={t} today={tasks.today} onOpen={setOpenTask} onChanged={load} compact mark={i === 0 ? '→' : null} />)}
        </div>
        <div style={{ marginTop: 10 }}><TaskQuickAdd context={{ goal_id: g.id }} onAdded={load} /></div>
      </section>

      <div className="day-links">
        <button className="link small" onClick={() => setEditing(true)}>Tahrirlash</button>
        {g.status !== 'achieved' && <button className="link small" onClick={() => setStatus('achieved')}>Erishildi</button>}
        {g.status === 'active' && <button className="link small" onClick={() => setStatus('paused')}>To'xtatish</button>}
        {g.status !== 'active' && <button className="link small" onClick={() => setStatus('active')}>Faollashtirish</button>}
        {g.status !== 'dropped' && <button className="link small" onClick={() => setStatus('dropped')}>Voz kechish</button>}
        <button className="link small danger-text" onClick={archive}>Arxivlash</button>
      </div>

      {openTask && <Sheet title="Vazifa" onClose={() => setOpenTask(null)}><TaskForm task={openTask} areas={areas} onSaved={() => { setOpenTask(null); load(); }} onClose={() => setOpenTask(null)} /></Sheet>}
      {editing && <Sheet title="Maqsadni tahrirlash" onClose={() => setEditing(false)}><GoalForm areas={areas} goal={g} onSaved={() => { setEditing(false); load(); }} /></Sheet>}
    </>
  );
}
