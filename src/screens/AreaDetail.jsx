import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { IconBack } from '../icons.jsx';
import Sheet from '../components/Sheet.jsx';
import MetricForm from '../components/MetricForm.jsx';
import MetricRow from '../components/MetricRow.jsx';
import GoalRow from '../components/GoalRow.jsx';
import GoalForm from '../components/GoalForm.jsx';
import HabitRow from '../components/HabitRow.jsx';
import HabitForm from '../components/HabitForm.jsx';
import HabitDetail from '../components/HabitDetail.jsx';

export default function AreaDetail({ areaKey, areas }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [sheet, setSheet] = useState(null); // 'metric' | 'edit'

  const [habits, setHabits] = useState([]);
  const load = useCallback(() => api(`areas/${areaKey}`).then((d) => {
    setData(d);
    return api(`habits?area_id=${d.area.id}`).then((h) => setHabits(h.habits));
  }).catch((e) => setError(e.message)), [areaKey]);
  useEffect(() => { load(); }, [load]);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Yuklanmoqda…</p>;
  const { area, metrics, goals = [] } = data;

  return (
    <>
      <a className="back" href="#/areas"><IconBack /> Yo'nalishlar</a>
      <header className="page-head">
        <div className="row between">
          <h1>{area.name}</h1>
          <button className="link" onClick={() => setSheet('edit')}>Tahrirlash</button>
        </div>
        {area.description && <p className="muted">{area.description}</p>}
        {!area.audited && <p className="muted small">Bu yo'nalish hali audit qilinmagan. Taxminiy maqsadlar yaratilmaydi.</p>}
      </header>

      <section className="card">
        <div className="row between">
          <h2>Maqsadlar</h2>
          <button className="link small" onClick={() => setSheet('goal')}>+ Maqsad</button>
        </div>
        {goals.length === 0 ? (
          <p className="muted small">Bu yo'nalishda faol maqsad yo'q.</p>
        ) : (
          <div className="list">{goals.map((g) => <GoalRow key={g.id} goal={g} />)}</div>
        )}
      </section>

      <section className="card">
        <div className="row between">
          <h2>Metrikalar</h2>
          <button className="btn sm" onClick={() => setSheet('metric')}>Metrika qo'shish</button>
        </div>
        {metrics.length === 0 ? (
          <p className="muted small">Hali metrika yo'q. Haqiqiy holatni o'lchaydigan ko'rsatkich qo'shing: masalan, oylik daromad, vazn yoki qoniqish bahosi.</p>
        ) : (
          <div className="list">{metrics.map((m) => <MetricRow key={m.id} metric={m} />)}</div>
        )}
      </section>

      <section className="card">
        <div className="row between">
          <h2>Odatlar</h2>
          <button className="link small" onClick={() => setSheet('habit')}>+ Odat</button>
        </div>
        {habits.length === 0 ? (
          <p className="muted small">Bu yo'nalishda faol odat yo'q.</p>
        ) : (
          <div className="list">{habits.map((h) => <HabitRow key={h.id} habit={h} onOpen={(x) => setSheet({ habit: x })} onChanged={load} />)}</div>
        )}
      </section>

      {sheet === 'metric' && (
        <Sheet title="Yangi metrika" onClose={() => setSheet(null)}>
          <MetricForm areas={areas} defaultAreaId={area.id} onSaved={(m) => { setSheet(null); window.location.hash = `/metrics/${m.id}`; }} />
        </Sheet>
      )}
      {sheet === 'goal' && (
        <Sheet title="Yangi maqsad" onClose={() => setSheet(null)}>
          <GoalForm areas={areas} defaultAreaId={area.id} onSaved={(g) => { setSheet(null); window.location.hash = `/goals/${g.id}`; }} />
        </Sheet>
      )}
      {sheet === 'habit' && (
        <Sheet title="Yangi odat" onClose={() => setSheet(null)}>
          <HabitForm areas={areas} defaultAreaId={area.id} onSaved={() => { setSheet(null); load(); }} />
        </Sheet>
      )}
      {sheet?.habit && (
        <Sheet title={sheet.habit.name} onClose={() => setSheet(null)}>
          <HabitDetail habit={sheet.habit} areas={areas} onChanged={load} onClose={() => setSheet(null)} />
        </Sheet>
      )}
      {sheet === 'edit' && (
        <Sheet title="Yo'nalishni tahrirlash" onClose={() => setSheet(null)}>
          <AreaForm area={area} onSaved={() => { setSheet(null); load(); }} />
        </Sheet>
      )}
    </>
  );
}

function AreaForm({ area, onSaved }) {
  const [name, setName] = useState(area.name);
  const [description, setDescription] = useState(area.description || '');
  const [audited, setAudited] = useState(area.audited);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    try {
      await api(`areas/${area.key}`, { method: 'PATCH', body: { name, description, audited } });
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <form onSubmit={submit} className="form">
      <label className="field"><span>Nomi</span><input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} /></label>
      <label className="field"><span>Tavsif</span><textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} /></label>
      <label className="check"><input type="checkbox" checked={audited} onChange={(e) => setAudited(e.target.checked)} /> Audit qilingan</label>
      {error && <p className="error">{error}</p>}
      <button className="btn wide">Saqlash</button>
    </form>
  );
}
