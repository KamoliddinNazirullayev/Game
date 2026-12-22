import { useState } from 'react';
import { api } from '../api.js';
import Sheet from '../components/Sheet.jsx';
import AuditNumbers from '../components/AuditNumbers.jsx';
import { IconBack } from '../icons.jsx';

export default function Areas({ areas, reload }) {
  const [adding, setAdding] = useState(false);

  return (
    <>
      <a className="back" href="#/settings"><IconBack /> Sozlamalar</a>
      <header className="page-head">
        <h1>Yo'nalishlar</h1>
        <p className="muted">Har bir maqsad, vazifa, odat va metrika shu yo'nalishlardan biriga bog'lanadi.</p>
      </header>
      {!areas && <p className="muted">Yuklanmoqda…</p>}
      {areas && (
        <div className="card area-list">
          {areas.map((a) => {
            const counts = [a.goals && `${a.goals} maqsad`, a.metrics && `${a.metrics} metrika`, a.habits && `${a.habits} odat`].filter(Boolean);
            return (
              <a key={a.id} className="area-item" href={`#/areas/${a.key}`}>
                <div className="grow">
                  <div style={{ fontWeight: 500 }}>{a.name}</div>
                  <div className="muted small">{counts.length ? counts.join(' · ') : "Hali bog'langan narsa yo'q"}</div>
                </div>
                {!a.audited && <span className="tag">Audit qilinmagan</span>}
                <span className="chev" aria-hidden="true">›</span>
              </a>
            );
          })}
        </div>
      )}
      {areas && <AuditNumbers areas={areas} onChanged={reload} />}
      {areas && <button className="link add-area" onClick={() => setAdding(true)}>+ Yangi yo'nalish</button>}
      {adding && (
        <Sheet title="Yangi yo'nalish" onClose={() => setAdding(false)}>
          <NewArea onSaved={(a) => { setAdding(false); reload(); window.location.hash = `/areas/${a.key}`; }} />
        </Sheet>
      )}
    </>
  );
}

function NewArea({ onSaved }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    try {
      const r = await api('areas', { method: 'POST', body: { name, description } });
      onSaved(r.area);
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <form onSubmit={submit} className="form">
      <label className="field"><span>Nomi</span><input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} autoFocus /></label>
      <label className="field"><span>Tavsif (ixtiyoriy)</span><textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} /></label>
      {error && <p className="error">{error}</p>}
      <button className="btn wide">Qo'shish</button>
    </form>
  );
}
