import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { formatValue } from '../format.js';
import Sheet from './Sheet.jsx';
import ValueForm from './ValueForm.jsx';
import TaskQuickAdd from './TaskQuickAdd.jsx';

/** "+" tugmasi: istalgan ekrandan vazifa yoki metrika qiymatini tez yozish. */
export default function QuickAdd({ onChange }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState('task');
  const [metrics, setMetrics] = useState(null);
  const [selected, setSelected] = useState('');
  const [q, setQ] = useState('');
  const [saved, setSaved] = useState('');

  useEffect(() => {
    if (open && mode === 'metric') api('metrics').then((d) => setMetrics(d.metrics)).catch(() => setMetrics([]));
  }, [open, mode]);

  const filtered = useMemo(
    () => (metrics || []).filter((m) => `${m.name} ${m.area_name}`.toLowerCase().includes(q.trim().toLowerCase())),
    [metrics, q],
  );
  const metric = metrics?.find((m) => String(m.id) === String(selected));

  function close() {
    setOpen(false);
    setSelected('');
    setQ('');
    setSaved('');
  }

  return (
    <>
      <button className="fab" onClick={() => setOpen(true)} aria-label="Tez kiritish">+</button>
      {open && (
        <Sheet title={metric ? metric.name : 'Tez kiritish'} onClose={close}>
          {!metric && (
            <div className="seg full" role="tablist">
              <button className={mode === 'task' ? 'on' : ''} onClick={() => { setMode('task'); setSaved(''); }}>Vazifa</button>
              <button className={mode === 'metric' ? 'on' : ''} onClick={() => { setMode('metric'); setSaved(''); }}>Metrika qiymati</button>
            </div>
          )}
          {mode === 'task' && (
            <TaskQuickAdd autoFocus onAdded={(t) => { setSaved(`"${t.title}" ${t.due_date ? 'rejaga' : "Inbox'ga"} qo'shildi.`); onChange?.(); }} />
          )}
          {mode === 'metric' && <>
          {!metrics && <p className="muted">Yuklanmoqda…</p>}
          {metrics && metrics.length === 0 && (
            <p className="muted">Hali metrika yo'q. Avval <a href="#/areas" onClick={close}>yo'nalish sahifasida</a> metrika yarating.</p>
          )}
          {metrics?.length > 0 && !metric && (
            <>
              {metrics.length > 6 && <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Qidirish" autoFocus />}
              <ul className="pick">
                {filtered.map((m) => (
                  <li key={m.id}>
                    <button onClick={() => setSelected(m.id)}>
                      <span className="grow">{m.name}<span className="muted small"> · {m.area_name}</span></span>
                      <span className="muted small">{formatValue(m, m.current_value)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {metric && (
            <>
              <p className="muted small">{metric.area_name} · hozir: {formatValue(metric, metric.current_value)}</p>
              <ValueForm metric={metric} onSaved={(m) => { setSaved(`${m.name}: ${formatValue(m, m.current_value)} yozildi.`); setSelected(''); onChange?.(); }} />
              <button className="link small" onClick={() => setSelected('')}>Boshqa metrika</button>
            </>
          )}
          </>}
          {saved && <p className="notice">{saved}</p>}
        </Sheet>
      )}
    </>
  );
}
