import { useState } from 'react';

export default function AddForm({ s, run, close }) {
  const [kind, setKind] = useState('habit');
  const [area, setArea] = useState(s.areas[0].key);
  const [title, setTitle] = useState('');
  const [xp, setXp] = useState(10);
  const [difficulty, setDifficulty] = useState(2);

  async function submit(e) {
    e.preventDefault();
    if (!title.trim()) return;
    await run(kind === 'habit' ? 'add_habit' : 'add_quest', { area, title, xp, difficulty });
    close();
  }

  return (
    <div className="modal" onClick={close}>
      <form className="sheet" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="seg">
          <button type="button" className={kind === 'habit' ? 'on' : ''} onClick={() => setKind('habit')}>Odat</button>
          <button type="button" className={kind === 'quest' ? 'on' : ''} onClick={() => setKind('quest')}>Kvest</button>
        </div>
        <div className="areas-pick">
          {s.areas.map((a) => (
            <button type="button" key={a.key} className={area === a.key ? 'on' : ''} onClick={() => setArea(a.key)}>{a.icon} {a.name}</button>
          ))}
        </div>
        <input autoFocus placeholder={kind === 'habit' ? 'Masalan: 20 daqiqa kitob' : 'Masalan: Moliyaviy rejani yozish'} value={title} onChange={(e) => setTitle(e.target.value)} />
        {kind === 'habit' ? (
          <label className="row between">XP har safar
            <select value={xp} onChange={(e) => setXp(Number(e.target.value))}>
              {[5, 10, 15, 20, 30].map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </label>
        ) : (
          <div className="seg">
            {[['Oson', 1], ["O'rta", 2], ['Qiyin', 3], ['Epik', 4]].map(([l, d]) => (
              <button type="button" key={d} className={difficulty === d ? 'on' : ''} onClick={() => setDifficulty(d)}>{l}</button>
            ))}
          </div>
        )}
        <button className="btn" type="submit">Qo'shish</button>
      </form>
    </div>
  );
}
