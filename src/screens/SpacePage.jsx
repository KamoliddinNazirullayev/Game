import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useSpaces, reloadSpaces, GROUPS } from '../spaces.js';
import Sheet from '../components/Sheet.jsx';
import Agency from './space/Agency.jsx';
import Product from './space/Product.jsx';
import Content from './space/Content.jsx';
import Launch from './space/Launch.jsx';
import Finance from './space/Finance.jsx';
import HabitsSpace from './space/HabitsSpace.jsx';
import GoalsSpace from './space/GoalsSpace.jsx';
import Tools from './space/Tools.jsx';
import Learning from './space/Learning.jsx';
import Basic from './space/Basic.jsx';
import Prayer from './space/Prayer.jsx';

const PAGES = { agency: Agency, product: Product, content: Content, launch: Launch, finance: Finance, habits: HabitsSpace, goals: GoalsSpace, tools: Tools, learning: Learning, basic: Basic, prayer: Prayer };

export default function SpacePage({ spaceKey, sub }) {
  const spaces = useSpaces();
  const [editing, setEditing] = useState(false);
  // Yopilgan loyiha menyuda yo'q, lekin manzili orqali tarixi bilan ochiladi
  const [closed, setClosed] = useState(undefined);
  const open = (spaces || []).find((s) => s.key === spaceKey)
    || (spaces && spaceKey === 'goals' ? spaces.find((s) => s.kind === 'goals') : null);
  const missing = Boolean(spaces) && !open;
  useEffect(() => {
    if (missing) api(`spaces/${encodeURIComponent(spaceKey)}`).then((d) => setClosed(d.space)).catch(() => setClosed(null));
  }, [missing, spaceKey]);
  const space = open || closed;
  if (!spaces || (missing && closed === undefined)) return <p className="muted">Yuklanmoqda…</p>;
  if (!space) return <div className="card"><p>Bo'lim topilmadi.</p><a href="#/today">Bugungi ishlarga ›</a></div>;
  const Page = PAGES[space.kind] || Basic;
  return (
    <div className="hub space-page" style={{ '--c': space.color }}>
      {open ? <button className="icon-btn space-edit" onClick={() => setEditing(true)} aria-label="Bo'limni tahrirlash" title="Bo'limni tahrirlash">✎</button> : <ClosedNote space={space} />}
      <Page space={space} sub={sub} />
      {editing && <SpaceEdit space={space} onClose={() => setEditing(false)} />}
    </div>
  );
}

function ClosedNote({ space }) {
  const [error, setError] = useState('');
  async function reopen() {
    try {
      await api(`spaces/${space.id}`, { method: 'PATCH', body: { archived: false } });
      await reloadSpaces();
    } catch (e) { setError(e.message); }
  }
  return (
    <div className="card row between closed-note" role="status">
      <span><b>Yopilgan.</b> <span className="muted">Tarixi saqlanadi, kundalik ro'yxat va hisoblarda ko'rinmaydi.</span>{error && <span className="error"> {error}</span>}</span>
      <button className="btn ghost sm" onClick={reopen}>Qayta ochish</button>
    </div>
  );
}

const COLORS = ['#4C8DF6', '#7C6CF2', '#E2559B', '#F5A524', '#EF4444', '#34C77B', '#2EC4B6', '#F97316', '#F472B6', '#64748B', '#9B7CF6', '#A3D93B'];

export function SpaceEdit({ space, onClose }) {
  const [f, setF] = useState({ name: space.name, icon: space.icon, color: space.color, grp: space.grp });
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    try {
      await api(`spaces/${space.id}`, { method: 'PATCH', body: f });
      await reloadSpaces();
      onClose();
    } catch (err) {
      setError(err.message);
    }
  }
  async function move(dir) {
    await api(`spaces/${space.id}/move`, { method: 'POST', body: { dir } });
    reloadSpaces();
  }
  async function archive() {
    if (!window.confirm(`"${space.name}" yopilsinmi? Menyu, Finance va vazifalardan ketadi. Ma'lumotlar o'chmaydi, Sozlamalardan qayta ochish mumkin.`)) return;
    await api(`spaces/${space.id}`, { method: 'PATCH', body: { archived: true } });
    await reloadSpaces();
    window.location.hash = '/today';
  }
  return (
    <Sheet title="Bo'lim" onClose={onClose}>
      <form onSubmit={save}>
        <div className="field-row">
          <label className="field"><span>Nomi</span><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={60} required /></label>
          <label className="field narrow"><span>Belgi</span><input value={f.icon} onChange={(e) => setF({ ...f, icon: e.target.value })} maxLength={2} required /></label>
        </div>
        <div className="field"><span>Rang</span>
          <div className="swatches">{COLORS.map((c) => <button type="button" key={c} className={`swatch ${f.color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setF({ ...f, color: c })} aria-label={c} />)}</div>
        </div>
        <label className="field"><span>Guruh</span>
          <select value={f.grp} onChange={(e) => setF({ ...f, grp: e.target.value })}>{GROUPS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
        {error && <p className="error">{error}</p>}
        <button className="btn wide">Saqlash</button>
      </form>
      <div className="row gap day-links">
        <button className="link-btn" onClick={() => move('up')}>↑ Menyuda yuqoriga</button>
        <button className="link-btn" onClick={() => move('down')}>↓ Pastga</button>
        <button className="link-btn danger-text" onClick={archive}>Yopish</button>
      </div>
    </Sheet>
  );
}

/** Bo'lim sozlamasini (raqam yoki matn) yangilash. */
export async function saveSetting(space, settings) {
  await api(`spaces/${space.id}`, { method: 'PATCH', body: { settings } });
  await reloadSpaces();
}
