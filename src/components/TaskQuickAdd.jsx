import { useState } from 'react';
import { api, haptic } from '../api.js';
import { localToday, addDaysLocal } from '../format.js';

const WHEN = [['', 'Inbox'], ['today', 'Bugun'], ['tomorrow', 'Ertaga']];

/** Bir qatorda vazifa qo'shish: nom yozib Enter. Muddat tugmasi bilan bugun/ertaga. */
export default function TaskQuickAdd({ defaultWhen = '', context = {}, onAdded, autoFocus = false, showWhen = true }) {
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState(defaultWhen);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setError('');
    const due = when === 'today' ? localToday() : when === 'tomorrow' ? addDaysLocal(localToday(), 1) : null;
    try {
      const r = await api('tasks', { method: 'POST', body: { title, due_date: due, ...context } });
      haptic();
      setTitle('');
      onAdded?.(r.task);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="quick-task" onSubmit={submit}>
      <div className="row">
        <input className="grow" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Yangi vazifa…" maxLength={200} autoFocus={autoFocus} aria-label="Yangi vazifa" />
        <button className="btn" disabled={busy || !title.trim()}>Qo'shish</button>
      </div>
      {showWhen && <div className="chips">
        {WHEN.map(([k, l]) => (
          <button type="button" key={k} className={`chip ${when === k ? 'on' : ''}`} onClick={() => setWhen(k)}>{l}</button>
        ))}
      </div>}
      {error && <p className="error">{error}</p>}
    </form>
  );
}
