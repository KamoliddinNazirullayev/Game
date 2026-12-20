import { useState } from 'react';

export default function Rewards({ s, run }) {
  const [title, setTitle] = useState('');
  const [cost, setCost] = useState('');
  const coins = s.player.coins;
  return (
    <>
      <section className="card">
        <h2>🎁 Mukofotlar do'koni</h2>
        <p className="muted small">Har bir XP = 1 tanga. Dam olishni oldindan "sotib oling", shunda u mehnat bilan bog'lanadi.</p>
        {!s.rewards.length && <p className="muted">Hali mukofot yo'q.</p>}
        {s.rewards.map((r) => (
          <div key={r.id} className="item">
            <span className="grow">{r.title}</span>
            <span className="xp">🪙 {r.cost}</span>
            <button className="btn sm" disabled={coins < r.cost} onClick={() => run('redeem', { id: r.id })}>Olish</button>
            <button className="del" onClick={() => run('delete_reward', { id: r.id })}>×</button>
          </div>
        ))}
      </section>
      <section className="card">
        <h2>Yangi mukofot</h2>
        <form className="metric-form" onSubmit={async (e) => { e.preventDefault(); if (!title.trim() || !cost) return; await run('add_reward', { title, cost: Number(cost) }); setTitle(''); setCost(''); }}>
          <input placeholder="Masalan: Kino kechasi" value={title} onChange={(e) => setTitle(e.target.value)} />
          <input type="number" inputMode="numeric" placeholder="Narxi" value={cost} onChange={(e) => setCost(e.target.value)} />
          <button className="btn sm" type="submit">Qo'shish</button>
        </form>
      </section>
    </>
  );
}
