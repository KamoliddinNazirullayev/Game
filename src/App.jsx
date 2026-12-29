import { useEffect, useState } from 'react';
import { api, inTelegram } from './api.js';
import Login from './screens/Login.jsx';
import Areas from './screens/Areas.jsx';
import Settings from './screens/Settings.jsx';
import AreaDetail from './screens/AreaDetail.jsx';
import MetricDetail from './screens/MetricDetail.jsx';
import GoalDetail from './screens/GoalDetail.jsx';
import QuickAdd from './components/QuickAdd.jsx';
import TimerBar from './components/TimerBar.jsx';
import Habits from './screens/Habits.jsx';
import Review from './screens/Review.jsx';
import TodayHub from './screens/TodayHub.jsx';
import AllTasks from './screens/AllTasks.jsx';
import Overview from './screens/Overview.jsx';
import SpacePage from './screens/SpacePage.jsx';
import Sidebar from './components/Sidebar.jsx';
import { refreshTimer } from './timer.js';
import { reloadSpaces } from './spaces.js';

// Tuzilma: chap menyu (Dashboard, Bugungi ishlar, Umumiy vazifalar, keyin Ish · Hayot · Baza bo'limlari).
const SCREENS = {
  today: () => <TodayHub />,
  dashboard: () => <Overview />,
  all: () => <AllTasks />,
  s: (ctx) => <SpacePage key={ctx.param} spaceKey={ctx.param} sub={ctx.sub} />,
  habits: (ctx) => <Habits areas={ctx.areas || []} />,
  goals: (ctx) => (ctx.param ? <GoalDetail key={ctx.param} id={ctx.param} areas={ctx.areas || []} /> : <SpacePage key="goals" spaceKey="goals" />),
  areas: (ctx) => (ctx.param ? <AreaDetail key={ctx.param} areaKey={ctx.param} areas={ctx.areas || []} /> : <Areas areas={ctx.areas} reload={ctx.reloadAreas} />),
  metrics: (ctx) => <MetricDetail key={ctx.param} id={ctx.param} areas={ctx.areas || []} />,
  review: (ctx) => <Review key={ctx.param || 'daily'} mode={ctx.param} />,
  settings: (ctx) => <Settings {...ctx} />,
};

// Eski manzillar yangi bo'limlarga
const ALIAS = { tasks: 'all', upcoming: 'all' };
// Menyuda qaysi qator belgilanadi
const PARENT = { metrics: 'settings', areas: 'settings', habits: 's/habits', review: 'today', goals: 's/goals' };

// Kompyuterda menyu yig'ilganmi: shu brauzerda eslab qolinadi
const RAIL_KEY = 'lifeos:menu-rail';
const savedRail = () => { try { return localStorage.getItem(RAIL_KEY) === '1'; } catch { return false; } };

function currentRoute() {
  let [key, param, sub] = window.location.hash.replace(/^#\/?/, '').split('/');
  key = ALIAS[key] || key;
  return SCREENS[key] ? { key, param: param ? decodeURIComponent(param) : param, sub: sub ? decodeURIComponent(sub) : undefined } : { key: 'today' };
}

export default function App() {
  const [auth, setAuth] = useState({ state: 'loading' });
  const [route, setRoute] = useState(currentRoute);
  const [areas, setAreas] = useState(null);
  const [version, setVersion] = useState(0);
  const [menu, setMenu] = useState(false);
  const [rail, setRail] = useState(savedRail);

  useEffect(() => {
    const onHash = () => {
      const r = currentRoute();
      setRoute(r);
      setMenu(false);
      if (r.key === 'areas' && !r.param) reloadAreas();
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => { checkSession(); }, []);
  useEffect(() => { if (auth.state === 'in') { reloadAreas(); refreshTimer(); reloadSpaces(); } }, [auth.state]);

  function toggleRail() {
    const next = !rail;
    setRail(next);
    try { localStorage.setItem(RAIL_KEY, next ? '1' : '0'); } catch { /* xotira yopiq bo'lsa, faqat shu safar */ }
  }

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

  if (auth.state === 'loading') return <div className="center muted">Yuklanmoqda…</div>;
  if (auth.state === 'error') return <div className="center">{auth.error}</div>;
  if (auth.state === 'out') return <Login {...auth} onDone={checkSession} />;

  const active = route.key === 's' ? `s/${route.param}` : (route.key === 'goals' && route.param ? 's/goals' : PARENT[route.key] || route.key);
  return (
    <div className={`layout ${rail ? 'rail' : ''}`}>
      <Sidebar active={active} open={menu} onClose={() => setMenu(false)} rail={rail} onToggleRail={toggleRail} />
      <div className="topbar">
        <button className="icon-btn menu-btn" onClick={() => setMenu(true)} aria-label="Menyuni ochish" aria-expanded={menu}>☰</button>
        <span className="topbar-title">Life OS</span>
      </div>
      <main className="main">
        <div key={`${route.key}/${route.param || ''}/${route.sub || ''}/${version}`} className="screen">
          {SCREENS[route.key]({
            param: route.param, sub: route.sub, areas, reloadAreas, via: auth.via,
            onLogout: () => setAuth({ state: 'out', browserLogin: true }),
          })}
        </div>
      </main>
      <TimerBar />
      <QuickAdd areas={areas || []} onChange={() => { setVersion((v) => v + 1); reloadAreas(); reloadSpaces(); }} />
    </div>
  );
}
