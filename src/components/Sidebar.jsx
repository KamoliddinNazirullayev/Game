import { useSpaces, GROUPS, spaceTotals } from '../spaces.js';
import { SpaceChip } from './ui.jsx';
import { IconSettings } from '../icons.jsx';

const TOP = [
  ['dashboard', 'Dashboard', '▦'],
  ['today', 'Bugungi ishlar', '☀'],
  ['all', 'Umumiy vazifalar', '≡'],
];

/** Chap menyu: kompyuterda doim ochiq, telefonda chapdan chiqadigan panel. */
export default function Sidebar({ active, open, onClose }) {
  const spaces = useSpaces() || [];
  const tot = spaceTotals();
  const counts = { today: tot.today || '', all: tot.open || '' };
  const go = (href) => { window.location.hash = href; onClose?.(); };

  const item = (href, key, label, icon, count) => (
    <a key={key} href={`#/${href}`} className={`side-item ${active === key ? 'on' : ''}`} aria-current={active === key ? 'page' : undefined}
      onClick={(e) => { e.preventDefault(); go(`/${href}`); }}>
      {icon}<span className="grow ellipsis">{label}</span>{count ? <span className="side-count">{count}</span> : null}
    </a>
  );

  return (
    <>
      {open && <div className="side-scrim" onClick={onClose} aria-hidden="true" />}
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Bo'limlar">
        <div className="side-brand">
          <span>Life OS</span>
          <button className="icon-btn side-close" onClick={onClose} aria-label="Menyuni yopish">✕</button>
        </div>
        <nav className="side-scroll">
          {TOP.map(([k, l, g]) => item(k, k, l, <span className="space-chip neutral" style={{ '--s': '24px' }} aria-hidden="true">{g}</span>, counts[k]))}
          {GROUPS.map(([g, label]) => {
            const list = spaces.filter((s) => s.grp === g);
            if (!list.length) return null;
            return (
              <div key={g} className="side-group">
                <p className="side-group-title">{label}</p>
                {list.map((s) => item(`s/${s.key}`, `s/${s.key}`, s.name, <SpaceChip space={s} />, s.open_tasks || ''))}
              </div>
            );
          })}
        </nav>
        <div className="side-foot">
          {item('settings', 'settings', 'Sozlamalar', <span className="space-chip neutral" style={{ '--s': '24px' }} aria-hidden="true"><IconSettings /></span>)}
        </div>
      </aside>
    </>
  );
}
