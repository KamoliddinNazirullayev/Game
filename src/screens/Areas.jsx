import { useState } from 'react';
import { api } from '../api.js';
import Sheet from '../components/Sheet.jsx';

export default function Areas({ areas, reload }) {
  const [adding, setAdding] = useState(false);

  return (
    <>
      <header className="page-head">
        <h1>Yo'nalishlar</h1>
        <p className="muted">Har bir maqsad, vazifa, odat va metrika shu yo'nalishlardan biriga bog'lanadi.</p>
      </header>
      {!areas && <p className="muted">Yuklanmoqda…</p>}
      <div className="grid">
        {areas?.map((a) => (
          <a key={a.id} className="card area" href={`#/areas/${a.key}`}>
            <div className="row between">
              <h2>{a.name}</h2>
              {!a.audited && <span className="tag">Audit qilinmagan</span>}
            </div>
            <p className="muted small">{a.description}</p>
            <dl className="counts">
              <div><dt>Maqsad</dt><dd>{a.goals}</dd></div>
              <div><dt>Metrika</dt><dd>{a.metrics}</dd></div>
              <div><dt>Odat</dt><dd>{a.habits}</dd></div>
            </dl>
          </a>
        ))}
      </div>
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
