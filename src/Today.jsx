import { useState } from 'react';
import AddForm from './AddForm.jsx';

const icon = (s, k) => s.areas.find((a) => a.key === k)?.icon;
const DIFF = { 10: 'Oson', 25: "O'rta", 50: 'Qiyin', 100: 'Epik' };

export default function Today({ s, run }) {
  const [edit, setEdit] = useState(false);
  const [adding, setAdding] = useState(false);
  const done = s.habits.filter((h) => h.done).length;

  return (
    <>
      <section className="card">
        <div className="row between">
          <h2>Odatlar <span className="muted">{done}/{s.habits.length}</span></h2>
          <button className="link" onClick={() => setEdit(!edit)}>{edit ? 'Tayyor' : 'Tahrirlash'}</button>
        </div>
        {!s.habits.length && <p className="muted">Hali odat yo'q. Pastdagi "+" bilan qo'shing.</p>}
        {s.habits.map((h) => (
          <div key={h.id} className={`item ${h.done ? 'done' : ''}`} onClick={() => !edit && run('toggle_habit', { id: h.id })}>
            <span className="check">{h.done ? '✓' : ''}</span>
            <span className="grow">{icon(s, h.area)} {h.title}</span>
            {h.streak > 0 && <span className="streak">🔥{h.streak}</span>}
            <span className="xp">+{h.xp}</span>
            {edit && <button className="del" onClick={(e) => { e.stopPropagation(); run('archive_habit', { id: h.id }); }}>×</button>}
          </div>
        ))}
      </section>

      <section className="card">
        <h2>Kvestlar</h2>
        {!s.quests.length && <p className="muted">Ochiq kvest yo'q.</p>}
        {s.quests.map((q) => (
          <div key={q.id} className="item">
            <span className="grow">{icon(s, q.area)} {q.title}</span>
            <span className={`badge d${q.xp}`}>{DIFF[q.xp]} +{q.xp}</span>
            {edit
              ? <button className="del" onClick={() => run('delete_quest', { id: q.id })}>×</button>
              : <button className="btn sm" onClick={() => run('complete_quest', { id: q.id })}>Bajardim</button>}
          </div>
        ))}
        {s.doneQuests.length > 0 && (
          <details>
            <summary className="muted small">Shu hafta bajarilgan: {s.doneQuests.length}</summary>
            {s.doneQuests.map((q) => <div key={q.id} className="item done small">✓ {icon(s, q.area)} {q.title} <span className="muted">+{q.xp}</span></div>)}
          </details>
        )}
      </section>

      <Checkin s={s} run={run} />

      {adding && <AddForm s={s} run={run} close={() => setAdding(false)} />}
      <button className="fab" onClick={() => setAdding(true)}>+</button>
    </>
  );
}

function Checkin({ s, run }) {
  const [mood, setMood] = useState(s.checkin?.mood || 0);
  const [note, setNote] = useState(s.checkin?.note || '');
  return (
    <section className="card">
      <h2>🧠 Kun check-in {s.checkin ? <span className="muted small">✓ saqlangan</span> : <span className="muted small">+15 XP</span>}</h2>
      <div className="row gap">
        {['😞', '😕', '😐', '🙂', '🤩'].map((m, i) => (
          <button key={i} className={`mood ${mood === i + 1 ? 'on' : ''}`} onClick={() => setMood(i + 1)}>{m}</button>
        ))}
      </div>
      <textarea placeholder="Bugungi asosiy xulosa: nimani o'rgandim, nimani boshqacha qilaman?" value={note} onChange={(e) => setNote(e.target.value)} />
      <button className="btn" disabled={!mood} onClick={() => run('checkin', { mood, note })}>Saqlash</button>
    </section>
  );
}
