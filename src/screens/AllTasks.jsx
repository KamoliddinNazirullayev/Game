import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useSpaces } from '../spaces.js';
import { AddLine, useAddTask, TaskList, Panel, SpaceChip } from '../components/ui.jsx';

const MODES = [['space', "Yo'nalish bo'yicha"], ['date', "Sana bo'yicha"], ['done', 'Bajarilgan']];

export default function AllTasks() {
  const spaces = useSpaces() || [];
  const [mode, setMode] = useState('space');
  const [tasks, setTasks] = useState(null);
  const [today, setToday] = useState(null);
  const load = useCallback(() => {
    api(`tasks?view=${mode === 'done' ? 'done' : 'open'}`).then((d) => { setTasks(d.tasks); setToday(d.today); }).catch(() => setTasks([]));
  }, [mode]);
  useEffect(() => { load(); }, [load]);
  const add = useAddTask();

  let sections = [];
  if (tasks && mode === 'space') {
    for (const s of spaces) {
      const list = tasks.filter((t) => t.space_id === s.id);
      if (list.length) sections.push({ key: s.id, title: s.name, space: s, list });
    }
    const loose = tasks.filter((t) => !t.space_id || !spaces.some((s) => s.id === t.space_id));
    if (loose.length) sections.push({ key: 'none', title: 'Umumiy', list: loose });
  } else if (tasks && mode === 'date') {
    const by = (f) => tasks.filter(f).sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''));
    sections = [
      { key: 'over', title: "Muddati o'tgan", list: by((t) => t.due_date && t.due_date < today) },
      { key: 'today', title: 'Bugun', list: by((t) => t.due_date === today || t.status === 'in_progress') },
      { key: 'later', title: 'Keyin', list: by((t) => t.due_date && t.due_date > today && t.status !== 'in_progress') },
      { key: 'nodate', title: 'Sanasiz', list: by((t) => !t.due_date && t.status !== 'in_progress') },
    ].filter((s) => s.list.length);
  } else if (tasks) {
    sections = [{ key: 'done', title: 'Oxirgi bajarilganlar', list: tasks }];
  }
  const half = Math.ceil(sections.length / 2);
  const cols = mode === 'space' && sections.length > 2 ? [sections.slice(0, half), sections.slice(half)] : [sections];

  return (
    <div className="hub">
      <header className="hub-head">
        <div>
          <p className="eyebrow">Hamma yo'nalishlar{tasks && mode !== 'done' ? ` · ${tasks.length} ochiq` : ''}</p>
          <h1>Umumiy vazifalar</h1>
        </div>
        <div className="seg" role="tablist">
          {MODES.map(([k, l]) => <button key={k} role="tab" aria-selected={mode === k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{l}</button>)}
        </div>
      </header>
      <AddLine placeholder="Yangi vazifa… #bo'lim yozsangiz, o'sha bo'limga tushadi" onSubmit={async (v) => { await add(v); load(); }} />
      {tasks === null ? <p className="muted">Yuklanmoqda…</p> : sections.length === 0 ? <div className="card"><p className="muted">Ochiq vazifa yo'q.</p></div> : (
        <div className={`hub-grid ${cols.length > 1 ? 'even' : 'single'}`}>
          {cols.map((col, i) => (
            <div key={i} className="hub-col">
              {col.map((s) => (
                <Panel key={s.key} title={<span className="row">{s.space && <SpaceChip space={s.space} size={20} />}{s.title}</span>} right={`${s.list.length} ta`}>
                  <TaskList tasks={s.list} today={today} onChanged={load} showSpace={mode !== 'space'} />
                </Panel>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
