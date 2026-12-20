import { useEffect, useState } from 'react';
import { api, inTelegram, haptic } from './api.js';
import { IconToday, IconTasks, IconGoals, IconAreas, IconReview, IconSettings } from './icons.jsx';
import Login from './screens/Login.jsx';
import Today from './screens/Today.jsx';
import Areas from './screens/Areas.jsx';
import Settings from './screens/Settings.jsx';
import Upcoming from './screens/Upcoming.jsx';

// Navigatsiya 4 bosqichli siklni takrorlaydi: Execution, Planning, Direction, Review
const TABS = [
  { key: 'today', label: 'Bugun', Icon: IconToday },
  { key: 'tasks', label: 'Vazifalar', Icon: IconTasks },
  { key: 'goals', label: 'Maqsadlar', Icon: IconGoals },
  { key: 'areas', label: "Yo'nalishlar", Icon: IconAreas },
  { key: 'review', label: 'Tahlil', Icon: IconReview },
];

const SCREENS = {
  today: () => <Today />,
  tasks: () => <Upcoming title="Vazifalar" stage={3} text="Inbox, bugungi va kelgusi vazifalar, loyihalar, filtr va qidiruv." />,
  goals: () => <Upcoming title="Maqsadlar" stage={2} text="Maqsadlar yo'nalishlar bo'yicha, metrikaga bog'langan progress, loyihalar." />,
  areas: () => <Areas />,
  review: () => <Upcoming title="Tahlil" stage={7} text="Kunlik va haftalik review'lar, metrika dinamikasi, haftalik statistika." />,
  settings: (ctx) => <Settings {...ctx} />,
};

function currentRoute() {
  const key = window.location.hash.replace(/^#\/?/, '').split('/')[0];
  return SCREENS[key] ? key : 'today';
}

export default function App() {
  const [auth, setAuth] = useState({ state: 'loading' });
  const [route, setRoute] = useState(currentRoute);

  useEffect(() => {
    const onHash = () => setRoute(currentRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => { checkSession(); }, []);

  async function checkSession() {
    try {
      const s = await api('session');
      setAuth({ state: 'in', via: s.via });
    } catch (e) {
      if (e.status === 401 || e.status === 403) setAuth({ state: 'out', browserLogin: e.data?.browserLogin, error: inTelegram ? e.message : '' });
      else setAuth({ state: 'error', error: e.message });
    }
  }

  function go(key) {
    haptic();
    window.location.hash = `/${key}`;
  }

  if (auth.state === 'loading') return <div className="center muted">Yuklanmoqda…</div>;
  if (auth.state === 'error') return <div className="center">{auth.error}</div>;
  if (auth.state === 'out') return <Login {...auth} onDone={checkSession} />;

  return (
    <div className="layout">
      <nav className="nav" aria-label="Asosiy bo'limlar">
        <div className="brand">Life OS</div>
        {TABS.map(({ key, label, Icon }) => (
          <button key={key} className={route === key ? 'on' : ''} onClick={() => go(key)} aria-current={route === key ? 'page' : undefined}>
            <Icon /><span>{label}</span>
          </button>
        ))}
        <button className={`nav-settings ${route === 'settings' ? 'on' : ''}`} onClick={() => go('settings')}>
          <IconSettings /><span>Sozlamalar</span>
        </button>
      </nav>
      <main className="main">
        {route !== 'settings' && (
          <button className="settings-btn" onClick={() => go('settings')} aria-label="Sozlamalar"><IconSettings /></button>
        )}
        {SCREENS[route]({ via: auth.via, onLogout: () => setAuth({ state: 'out', browserLogin: true }) })}
      </main>
    </div>
  );
}
