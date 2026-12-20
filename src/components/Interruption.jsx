import { useState } from 'react';
import { api, haptic } from '../api.js';

const MINUTES = [5, 15, 30, 60];

/** "Chalg'idim": nima chalg'itdi va taxminan qancha vaqt ketdi. Hamma maydon ixtiyoriy. */
export default function Interruption({ day, taskId, onSaved }) {
  const [note, setNote] = useState('');
  const [minutes, setMinutes] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const d = await api('plan/interruptions', { method: 'POST', body: { day, note: note.trim() || null, minutes, task_id: taskId || null } });
      haptic();
      onSaved(d);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form" onSubmit={submit}>
      <p className="muted small">Faqat qayd uchun: haftalik tahlilda nima ko'p chalg'itishini ko'rasiz.</p>
      <label className="field"><span>Nima chalg'itdi (ixtiyoriy)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Telefon, mijoz qo'ng'irog'i, ijtimoiy tarmoq…" autoFocus />
      </label>
      <div className="field"><span>Taxminan qancha vaqt</span>
        <div className="chips">
          {MINUTES.map((m) => (
            <button type="button" key={m} className={`chip ${minutes === m ? 'on' : ''}`} onClick={() => setMinutes(minutes === m ? null : m)}>{m} daq</button>
          ))}
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      <button className="btn wide" disabled={busy}>Yozib qo'yish</button>
    </form>
  );
}
