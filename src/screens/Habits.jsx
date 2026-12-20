import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { IconBack } from '../icons.jsx';
import Sheet from '../components/Sheet.jsx';
import HabitRow from '../components/HabitRow.jsx';
import HabitForm from '../components/HabitForm.jsx';
import HabitDetail from '../components/HabitDetail.jsx';

/** Barcha odatlar: bugun kerak bo'lganlar, bajarilganlar, bugun rejada yo'qlar va arxiv. */
export default function Habits({ areas = [] }) {
  const [data, setData] = useState(null);
  const [areaId, setAreaId] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [sheet, setSheet] = useState(null); // 'new' | habit
  const [error, setError] = useState('');

  const load = useCallback(() => {
    const p = new URLSearchParams();
    if (areaId) p.set('area_id', areaId);
    if (showArchived) p.set('archived', '1');
    return api(`habits?${p}`).then(setData).catch((e) => setError(e.message));
  }, [areaId, showArchived]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    window.addEventListener('lifeos:changed', load);
    return () => window.removeEventListener('lifeos:changed', load);
  }, [load]);

  const habits = data?.habits || [];
  const groups = showArchived
    ? [['Arxiv', habits]]
    : [
      ['Bugun', habits.filter((h) => h.due_today)],
      ['Bugun belgilangan', habits.filter((h) => h.today_status)],
      ['Bugun rejada emas', habits.filter((h) => !h.due_today && !h.today_status)],
    ];
  const row = (h) => <HabitRow key={h.id} habit={h} onOpen={setSheet} onChanged={load} />;

  return (
    <>
      <a className="back" href="#/today"><IconBack /> Bugun</a>
      <header className="page-head">
        <div className="row between">
          <h1>Odatlar</h1>
          <button className="btn sm" onClick={() => setSheet('new')}>Odat qo'shish</button>
        </div>
        <p className="muted small">Faqat fakt: bajarildimi yoki yo'q. Ball, streak va jazo yo'q. O'tkazilgan kun foizni tushirmaydi.</p>
      </header>

      <div className="filters">
        <select value={areaId} onChange={(e) => setAreaId(e.target.value)} aria-label="Yo'nalish">
          <option value="">Barcha yo'nalishlar</option>
          {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <label className="check small"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Arxiv</label>
      </div>

      {error && <p className="error">{error}</p>}
      {!data ? <p className="muted">Yuklanmoqda…</p> : habits.length === 0 ? (
        <section className="card">
          <p className="muted">{showArchived ? "Arxivda odat yo'q." : "Hali odat yo'q. Har kuni yoki haftada bir necha marta qilinadigan bitta kichik harakatdan boshlang."}</p>
        </section>
      ) : groups.filter(([, items]) => items.length).map(([title, items]) => (
        <section className="card" key={title}>
          <div className="row between"><h2>{title}</h2><span className="muted small">{items.length}</span></div>
          <div className="list">{items.map(row)}</div>
        </section>
      ))}

      {sheet === 'new' && (
        <Sheet title="Yangi odat" onClose={() => setSheet(null)}>
          <HabitForm areas={areas} defaultAreaId={areaId ? Number(areaId) : undefined} onSaved={() => { setSheet(null); load(); }} />
        </Sheet>
      )}
      {sheet && sheet !== 'new' && (
        <Sheet title={sheet.name} onClose={() => setSheet(null)}>
          <HabitDetail habit={sheet} areas={areas} onChanged={load} onClose={() => setSheet(null)} />
        </Sheet>
      )}
    </>
  );
}
