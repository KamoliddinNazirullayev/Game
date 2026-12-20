import { useEffect, useState } from 'react';
import { api, inTelegram, haptic } from './api.js';
import { IconToday, IconTasks, IconGoals, IconAreas, IconReview, IconSettings } from './icons.jsx';
import Login from './screens/Login.jsx';
import Today from './screens/Today.jsx';
import Areas from './screens/Areas.jsx';
import Settings from './screens/Settings.jsx';
import AreaDetail from './screens/AreaDetail.jsx';
import MetricDetail from './screens/MetricDetail.jsx';
import Goals from './screens/Goals.jsx';
import GoalDetail from './screens/GoalDetail.jsx';
import QuickAdd from './components/QuickAdd.jsx';
import TimerBar from './components/TimerBar.jsx';
import Tasks from './screens/Tasks.jsx';
import Habits from './screens/Habits.jsx';
import Review from './screens/Review.jsx';
import { refreshTimer } from './timer.js';

// Navigatsiya 4 bosqichli siklni takrorlaydi: Execution, Planning, Direction, Review
const TABS = [
  { key: 'today', label: 'Bugun', Icon: IconToday },
  { key: 'tasks', label: 'Vazifalar', Icon: IconTasks },
  { key: 'goals', label: 'Maqsadlar', Icon: IconGoals },
  { key: 'areas', label: "Yo'nalishlar", Icon: IconAreas },
  { key: 'review', label: 'Tahlil', Icon: IconReview },
];

const SCREENS = {
  today: (ctx) => <Today areas={ctx.areas || []} />,
  habits: (ctx) => <Habits areas={ctx.areas || []} />,
  tasks: (ctx) => <Tasks areas={ctx.areas || []} />,
  goals: (ctx) => (ctx.param ? <GoalDetail key={ctx.param} id={ctx.param} areas={ctx.areas || []} /> : <Goals areas={ctx.areas || []} />),
  areas: (ctx) => (ctx.param ? <AreaDetail key={ctx.param} areaKey={ctx.param} areas={ctx.areas || []} /> : <Areas areas={ctx.areas} reload={ctx.reloadAreas} />),
  metrics: (ctx) => <MetricDetail key={ctx.param} id={ctx.param} areas={ctx.areas || []} />,
  review: (ctx) => <Review key={ctx.param || 'daily'} mode={ctx.param} />,
  settings: (ctx) => <Settings {...ctx} />,
};

// Nav'da qaysi bo'lim belgilanadi (ichki sahifalar o'z bo'limiga tegishli)
const PARENT = { metrics: 'areas', habits: 'today' };

function currentRoute() {
  const [key, param] = window.location.hash.replace(/^#\/?/, '').split('/');
  return SCREENS[key] ? { key, param } : { key: 'today' };
}

export default function App() {
  const [auth, setAuth] = useState({ state: 'loading' });
  const [route, setRoute] = useState(currentRoute);
  const [areas, setAreas] = useState(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const onHash = () => {
      const r = currentRoute();
      setRoute(r);
      if (r.key === 'areas' && !r.param) reloadAreas();
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => { checkSession(); }, []);
  useEffect(() => { if (auth.state === 'in') { reloadAreas(); refreshTimer(); } }, [auth.state]);

  function reloadAreas() {
    return api('areas').then((d) => setAreas(d.areas)).catch(() => {});
  }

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

  const active = PARENT[route.key] || route.key;
  const tabIndex = TABS.findIndex((t) => t.key === active);
  return (
    <div className="layout">
      <nav className="nav" aria-label="Asosiy bo'limlar">
        <div className="nav-bar" style={{ '--i': Math.max(0, tabIndex) }}>
          <span className={`nav-pill ${tabIndex < 0 ? 'hidden' : ''}`} aria-hidden="true" />
          <div className="brand">Life OS</div>
          {TABS.map(({ key, label, Icon }) => (
            <button key={key} className={active === key ? 'on' : ''} onClick={() => go(key)} aria-current={active === key ? 'page' : undefined}>
              <Icon /><span>{label}</span>
            </button>
          ))}
          <button className={`nav-settings ${active === 'settings' ? 'on' : ''}`} onClick={() => go('settings')}>
            <IconSettings /><span>Sozlamalar</span>
          </button>
        </div>
      </nav>
      <main className="main">
        {active !== 'settings' && !route.param && (
          <button className="settings-btn glass" onClick={() => go('settings')} aria-label="Sozlamalar"><IconSettings /></button>
        )}
        <div key={`${route.key}/${route.param || ''}/${version}`} className="screen">
          {SCREENS[route.key]({
            param: route.param, areas, reloadAreas, via: auth.via,
            onLogout: () => setAuth({ state: 'out', browserLogin: true }),
          })}
        </div>
      </main>
      <TimerBar />
      <QuickAdd areas={areas || []} onChange={() => { setVersion((v) => v + 1); reloadAreas(); }} />
    </div>
  );
}
