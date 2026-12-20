import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { minutesLabel, dueLabel } from '../format.js';
import Sheet from '../components/Sheet.jsx';
import TaskRow from '../components/TaskRow.jsx';
import TaskForm from '../components/TaskForm.jsx';
import TaskQuickAdd from '../components/TaskQuickAdd.jsx';

const VIEWS = [
  ['today', 'Bugun'], ['inbox', 'Inbox'], ['upcoming', 'Kelgusi'], ['projects', 'Loyihalar'], ['done', 'Bajarilgan'],
];
const EMPTY = {
  today: "Bugunga vazifa yo'q. Inbox'dan tanlang yoki yangisini qo'shing.",
  inbox: "Inbox bo'sh. Xayolga kelgan ishni shu yerga tez yozib qo'ying, keyin saralaysiz.",
  upcoming: "Kelgusi kunlarga muddat qo'yilgan vazifa yo'q.",
  done: "Hali bajarilgan vazifa yo'q.",
  projects: "Ochiq loyihalarda vazifa yo'q.",
};

export default function Tasks({ areas = [] }) {
  const [view, setView] = useState(() => sessionStorage.getItem('tasks.view') || 'today');
  const [q, setQ] = useState('');
  const [areaId, setAreaId] = useState('');
  const [data, setData] = useState(null);
  const [totals, setTotals] = useState(null);
  const [open, setOpen] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    const params = new URLSearchParams({ view: view === 'projects' ? 'open' : view });
    if (q.trim()) params.set('q', q.trim());
    if (areaId) params.set('area_id', areaId);
    api(`tasks?${params}`).then(setData).catch((e) => setError(e.message));
    api('time').then((d) => setTotals(d.totals)).catch(() => {});
  }, [view, q, areaId]);

  useEffect(() => {
    const id = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(id);
  }, [load, q]);
  useEffect(() => {
    window.addEventListener('lifeos:changed', load);
    return () => window.removeEventListener('lifeos:changed', load);
  }, [load]);

  function choose(v) {
    setView(v);
    sessionStorage.setItem('tasks.view', v);
  }

  const tasks = data?.tasks || [];
  const today = data?.today;
  const row = (t, extra = {}) => <TaskRow key={t.id} task={t} today={today} onOpen={setOpen} onChanged={load} {...extra} />;

  let body;
  if (view === 'upcoming') {
    const groups = [];
    for (const t of tasks) {
      const g = groups.at(-1);
      if (g?.day === t.due_date) g.items.push(t);
      else groups.push({ day: t.due_date, items: [t] });
    }
    body = groups.map((g) => (
      <section key={g.day} className="card">
        <h2>{dueLabel(g.day, today)}</h2>
        <div className="list">{g.items.map((t) => row(t))}</div>
      </section>
    ));
  } else if (view === 'projects') {
    const groups = new Map();
    for (const t of tasks.filter((x) => x.project_id)) {
      if (!groups.has(t.project_id)) groups.set(t.project_id, { title: t.project_title, goal: t.goal_title, items: [] });
      groups.get(t.project_id).items.push(t);
    }
    body = [...groups.entries()].map(([id, g]) => (
      <section key={id} className="card">
        <h2>{g.title}</h2>
        {g.goal && <p className="muted small">{g.goal}</p>}
        <div className="list">{g.items.map((t) => row(t, { showContext: false }))}</div>
      </section>
    ));
  } else if (tasks.length) {
    body = <section className="card"><div className="list">{tasks.map((t) => row(t))}</div></section>;
  }
  const empty = data && (view === 'projects' ? !tasks.some((t) => t.project_id) : !tasks.length);

  return (
    <>
      <header className="page-head">
        <h1>Vazifalar</h1>
        {totals && <p className="muted small">Bugun ishlangan vaqt: {minutesLabel(totals.total)}</p>}
      </header>

      <div className="seg scroll" role="tablist">
        {VIEWS.map(([k, l]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => choose(k)} role="tab" aria-selected={view === k}>{l}</button>)}
      </div>

      {(view === 'today' || view === 'inbox') && (
        <section className="card">
          <TaskQuickAdd key={view} defaultWhen={view === 'today' ? 'today' : ''} onAdded={load} />
        </section>
      )}

      <div className="row filters">
        <input className="grow search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Qidirish" aria-label="Vazifalarni qidirish" />
        <select value={areaId} onChange={(e) => setAreaId(e.target.value)} aria-label="Yo'nalish bo'yicha filtr">
          <option value="">Barcha yo'nalishlar</option>
          {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </div>

      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="muted">Yuklanmoqda…</p>}
      {empty && <section className="card empty"><p className="muted">{q || areaId ? 'Filtr bo\u2018yicha vazifa topilmadi.' : EMPTY[view]}</p></section>}
      {body}

      {open && (
        <Sheet title="Vazifa" onClose={() => setOpen(null)}>
          <TaskForm task={open} areas={areas} onSaved={() => { setOpen(null); load(); }} onClose={() => setOpen(null)} />
        </Sheet>
      )}
    </>
  );
}
