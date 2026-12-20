import { useEffect, useState } from 'react';
import { api } from '../api.js';

export default function Areas() {
  const [areas, setAreas] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('areas').then((d) => setAreas(d.areas)).catch((e) => setError(e.message));
  }, []);

  return (
    <>
      <header className="page-head">
        <h1>Yo'nalishlar</h1>
        <p className="muted">Hayotning 7 ta asosiy yo'nalishi. Har bir maqsad, vazifa, odat va metrika shulardan biriga bog'lanadi.</p>
      </header>
      {error && <p className="error">{error}</p>}
      {!areas && !error && <p className="muted">Yuklanmoqda…</p>}
      <div className="grid">
        {areas?.map((a) => (
          <article key={a.id} className="card area">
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
            {!a.audited && a.goals + a.metrics + a.habits === 0 && (
              <p className="muted small">Hali ma'lumot yo'q. Taxminiy maqsadlar yaratilmaydi.</p>
            )}
          </article>
        ))}
      </div>
    </>
  );
}
