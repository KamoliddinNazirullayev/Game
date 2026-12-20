import { useEffect, useRef, useState } from 'react';
import { loadState, act, haptic, notify, tg } from './api.js';
import Today from './Today.jsx';
import Areas from './Areas.jsx';
import Rewards from './Rewards.jsx';
import Stats from './Stats.jsx';

const TABS = [
  { key: 'today', label: 'Bugun', icon: '🎯' },
  { key: 'areas', label: 'Sohalar', icon: '🗺️' },
  { key: 'rewards', label: 'Mukofot', icon: '🎁' },
  { key: 'stats', label: 'Statistika', icon: '📊' },
];

export default function App() {
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('today');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const prev = useRef(null);

  useEffect(() => {
    if (!tg?.initData) { setError("Bu ilovani Telegram bot orqali oching."); return; }
    loadState().then(apply).catch((e) => setError(e.message));
  }, []);

  function apply(s) {
    const p = prev.current;
    if (p) {
      if (s.player.level > p.player.level) show(`🏆 Umumiy level ${s.player.level}!`);
      else {
        const up = s.areas.find((a, i) => a.level > p.areas[i].level);
        if (up) show(`🎉 ${up.icon} ${up.name}: level ${up.level}!`);
      }
    }
    prev.current = s;
    setState(s);
  }

  function show(msg) {
    notify('success');
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  }

  async function run(type, data) {
    if (busy) return;
    setBusy(true);
    haptic();
    try { apply(await act(type, data)); }
    catch (e) { notify('error'); setToast(`⚠️ ${e.message}`); setTimeout(() => setToast(''), 2500); }
    finally { setBusy(false); }
  }

  if (error) return <div className="center">{error}</div>;
  if (!state) return <div className="center">Yuklanmoqda…</div>;

  const p = state.player;
  return (
    <div className="app">
      <header className="hero">
        <div className="row between">
          <div>
            <div className="muted small">O'yinchi</div>
            <div className="big">Level {p.level}</div>
          </div>
          <div className="coins">🪙 {p.coins}</div>
        </div>
        <Bar value={p.progress} />
        <div className="muted small">{p.xp - p.from} / {p.to - p.from} XP keyingi levelgacha</div>
      </header>

      <main>
        {tab === 'today' && <Today s={state} run={run} />}
        {tab === 'areas' && <Areas s={state} run={run} />}
        {tab === 'rewards' && <Rewards s={state} run={run} />}
        {tab === 'stats' && <Stats s={state} />}
      </main>

      {toast && <div className="toast">{toast}</div>}

      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.key} className={tab === t.key ? 'on' : ''} onClick={() => { haptic(); setTab(t.key); }}>
            <span>{t.icon}</span>{t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

export function Bar({ value }) {
  return <div className="bar"><div style={{ width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%` }} /></div>;
}
