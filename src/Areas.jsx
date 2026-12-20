import { useState } from 'react';
import { Bar } from './App.jsx';

export default function Areas({ s, run }) {
  const [open, setOpen] = useState(null);
  return (
    <>
      <section className="card">
        <h2>Balans</h2>
        <Radar areas={s.areas} />
      </section>
      {s.areas.map((a) => {
        const ms = latestMetrics(s.metrics, a.key);
        return (
          <section key={a.key} className="card">
            <div className="row between" onClick={() => setOpen(open === a.key ? null : a.key)}>
              <h2>{a.icon} {a.name}</h2>
              <span className="lvl">L{a.level}</span>
            </div>
            <Bar value={a.progress} />
            <div className="muted small">{a.xp} XP · keyingi levelgacha {a.to - a.xp}</div>
            {ms.map((m) => (
              <div key={m.name} className="metric">
                <span className="grow">📏 {m.name}</span>
                <b>{fmt(m.value)}</b>
                {m.prev != null && <span className={m.value >= m.prev ? 'up' : 'down'}>{m.value >= m.prev ? '▲' : '▼'} {fmt(Math.abs(m.value - m.prev))}</span>}
              </div>
            ))}
            {open === a.key
              ? <MetricForm area={a.key} names={ms.map((m) => m.name)} run={run} close={() => setOpen(null)} />
              : <button className="link small" onClick={() => setOpen(a.key)}>+ Metrika kiritish</button>}
          </section>
        );
      })}
    </>
  );
}

const fmt = (v) => (Math.round(v * 100) / 100).toLocaleString('ru-RU');

function latestMetrics(all, area) {
  const out = {};
  for (const m of all) {
    if (m.area !== area) continue;
    if (!out[m.name]) out[m.name] = { name: m.name, value: m.value, prev: null };
    else if (out[m.name].prev == null) out[m.name].prev = m.value;
  }
  return Object.values(out);
}

function MetricForm({ area, names, run, close }) {
  const [name, setName] = useState(names[0] || '');
  const [value, setValue] = useState('');
  return (
    <form className="metric-form" onSubmit={async (e) => { e.preventDefault(); if (!name || value === '') return; await run('add_metric', { area, name, value: Number(value) }); close(); }}>
      <input list={`m-${area}`} placeholder="Nomi (masalan: Jamg'arma %)" value={name} onChange={(e) => setName(e.target.value)} />
      <datalist id={`m-${area}`}>{names.map((n) => <option key={n} value={n} />)}</datalist>
      <input type="number" step="any" inputMode="decimal" placeholder="Qiymat" value={value} onChange={(e) => setValue(e.target.value)} />
      <button className="btn sm" type="submit">Saqlash</button>
    </form>
  );
}

function Radar({ areas }) {
  const size = 260, c = size / 2, r = 95;
  const max = Math.max(3, ...areas.map((a) => a.level + a.progress));
  const pt = (i, k) => {
    const ang = (Math.PI * 2 * i) / areas.length - Math.PI / 2;
    return [c + Math.cos(ang) * r * k, c + Math.sin(ang) * r * k];
  };
  const poly = areas.map((a, i) => pt(i, (a.level + a.progress) / max).join(',')).join(' ');
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="radar">
      {[0.25, 0.5, 0.75, 1].map((k) => (
        <polygon key={k} points={areas.map((_, i) => pt(i, k).join(',')).join(' ')} className="grid" />
      ))}
      {areas.map((_, i) => <line key={i} x1={c} y1={c} x2={pt(i, 1)[0]} y2={pt(i, 1)[1]} className="grid" />)}
      <polygon points={poly} className="shape" />
      {areas.map((a, i) => {
        const [x, y] = pt(i, 1.2);
        return <text key={a.key} x={x} y={y} textAnchor="middle" dominantBaseline="middle">{a.icon} {a.level}</text>;
      })}
    </svg>
  );
}
