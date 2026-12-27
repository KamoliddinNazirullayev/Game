import { useState } from 'react';
import { api, haptic } from '../api.js';
import { localToday, addDaysLocal } from '../format.js';
import { useSpaces, parseQuick, changed, TASK_KINDS } from '../spaces.js';
import Sheet from './Sheet.jsx';

const WHEN = [['', 'Sanasiz'], ['today', 'Bugun'], ['tomorrow', 'Ertaga']];

/** "+" tugmasi: istalgan ekrandan bitta ishni tez yozish. Bo'lim va kun bir bosishda. */
export default function QuickAdd({ onChange }) {
  const spaces = (useSpaces() || []).filter((s) => TASK_KINDS.includes(s.kind));
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState('');
  const [title, setTitle] = useState('');
  const [space, setSpace] = useState('');
  const [when, setWhen] = useState('today');
  const [error, setError] = useState('');

  function close() {
    setOpen(false);
    setSaved('');
    setError('');
  }

  async function submit(e) {
    e.preventDefault();
    const p = parseQuick(title, spaces);
    if (!p.title) return;
    const w = p.when || when;
    const due = w === 'today' ? localToday() : w === 'tomorrow' ? addDaysLocal(localToday(), 1) : null;
    try {
      const sid = p.space?.id || (space ? Number(space) : null);
      await api('tasks', { method: 'POST', body: { title: p.title, due_date: due, estimate_min: p.estimate_min, space_id: sid } });
      haptic();
      const sp = spaces.find((s) => s.id === sid);
      setSaved(`"${p.title}" ${sp ? `${sp.name} bo'limiga` : 'Umumiy vazifalarga'} qo'shildi.`);
      setTitle('');
      changed();
      onChange?.();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <button className="fab" onClick={() => setOpen(true)} aria-label="Yangi ish">+</button>
      {open && (
        <Sheet title="Yangi ish" onClose={close}>
          <form className="quick-task" onSubmit={submit}>
            <div className="row">
              <input className="grow" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Nima qilish kerak… (10 daq, #daraja)" maxLength={200} autoFocus aria-label="Yangi ish" />
              <button className="btn" disabled={!title.trim()}>Qo'shish</button>
            </div>
            <div className="chips">
              {WHEN.map(([k, l]) => <button type="button" key={k} className={`chip ${when === k ? 'on' : ''}`} onClick={() => setWhen(k)}>{l}</button>)}
            </div>
            <div className="chips">
              <button type="button" className={`chip ${!space ? 'on' : ''}`} onClick={() => setSpace('')}>Umumiy</button>
              {spaces.map((s) => <button type="button" key={s.id} className={`chip ${space === String(s.id) ? 'on' : ''}`} onClick={() => setSpace(String(s.id))}>{s.name}</button>)}
            </div>
            {error && <p className="error">{error}</p>}
          </form>
          {saved && <p className="notice">{saved}</p>}
        </Sheet>
      )}
    </>
  );
}
