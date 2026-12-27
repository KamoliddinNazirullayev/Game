import { useCallback, useEffect, useState } from 'react';
import { api, haptic, confirmAction } from '../../api.js';
import { shortDate, localToday, addDaysLocal } from '../../format.js';
import { num, money } from '../../spaces.js';
import { SpaceHead, Panel, SpaceTasks, MoneyPanel, Kpi, AddLine } from '../../components/ui.jsx';
import Sheet from '../../components/Sheet.jsx';
import { saveSetting } from '../SpacePage.jsx';

export const STAGES = [['idea', "G'oya"], ['script', 'Ssenariy'], ['shoot', 'Suratga olish'], ['edit', 'Montaj'], ['published', 'Chiqdi']];
const FORMATS = [['reels', 'Reels'], ['youtube', 'YouTube']];

/** Kontent shabloni (Shaxsiy Blog): g'oya → ssenariy → suratga olish → montaj → chiqdi; Reels va YouTube. */
export default function Content({ space }) {
  const [items, setItems] = useState(null);
  const [money_, setMoney] = useState(null);
  const [open, setOpen] = useState(null);
  const [stats, setStats] = useState(false);
  const load = useCallback(() => {
    api(`items?space_id=${space.id}&kind=content`).then((d) => setItems(d.items)).catch(() => setItems([]));
    api(`money?space_id=${space.id}`).then((d) => setMoney(d.summary)).catch(() => {});
  }, [space.id]);
  useEffect(() => { load(); }, [load]);

  const today = localToday();
  const weekAgo = addDaysLocal(today, -6);
  const monthStart = today.slice(0, 8) + '01';
  const published = (items || []).filter((x) => x.stage === 'published');
  const week = published.filter((x) => x.day && x.day >= weekAgo).length;
  const month = published.filter((x) => x.day && x.day >= monthStart).length;
  const plan = Number(space.settings?.weekly_plan) || 0;

  async function add(title, format = 'reels') {
    await api('items', { method: 'POST', body: { space_id: space.id, kind: 'content', title, format, stage: 'idea' } });
    load();
  }
  async function step(it, dir) {
    haptic();
    const i = STAGES.findIndex(([k]) => k === it.stage);
    const next = STAGES[Math.max(0, Math.min(STAGES.length - 1, i + dir))][0];
    await api(`items/${it.id}`, { method: 'PATCH', body: { stage: next, ...(next === 'published' && !it.day ? { day: today } : {}) } });
    load();
  }

  return (
    <>
      <SpaceHead space={space} sub="kontent (YouTube va Reels)" right={
        <button className="head-goal" onClick={() => setStats(true)}>
          <p className="head-num">{week}{plan ? <span className="muted"> / {plan} shu hafta</span> : <span className="muted"> shu hafta</span>}</p>
          <p className="muted small">chiqish rejasi va obunachilar ›</p>
        </button>
      } />
      <div className="kpis">
        <Kpi label="Instagram" value={space.settings?.instagram ? num(space.settings.instagram) : '—'} sub="obunachi" />
        <Kpi label="YouTube" value={space.settings?.youtube ? num(space.settings.youtube) : '—'} sub="obunachi" />
        <Kpi label="Chiqqan kontent" value={num(month)} sub="bu oy" />
        <Kpi label="Jarayonda" value={num((items || []).filter((x) => x.stage !== 'published' && x.stage !== 'idea').length)} sub={`${(items || []).filter((x) => x.stage === 'idea').length} ta g'oya`} />
        <Kpi label="Xarajat" value={money(money_?.expense)} sub="bu oy" />
      </div>
      <Panel title="Kontent yo'li" right="g'oya → chiqdi">
        <AddLine placeholder="Yangi g'oya… (YouTube bo'lsa oxiriga #yt yozing)" onSubmit={(v) => {
          const yt = /\s#yt\b/i.test(` ${v}`);
          return add(v.replace(/\s*#yt\b/i, '').trim(), yt ? 'youtube' : 'reels');
        }} />
        <div className="kanban">
          {STAGES.map(([k, l]) => {
            const list = (items || []).filter((x) => (x.stage || 'idea') === k);
            const shown = k === 'published' ? [...list].sort((a, b) => (b.day || '').localeCompare(a.day || '')).slice(0, 6) : list;
            return (
              <div key={k} className="kan-col">
                <p className="kan-title">{l} · {list.length}</p>
                {shown.map((it) => (
                  <div key={it.id} className={`kan-card fmt-${it.format || 'reels'}`}>
                    <button className="kan-text" onClick={() => setOpen(it)}>{it.title}</button>
                    <div className="row between">
                      <span className="kan-fmt">{it.format === 'youtube' ? 'YouTube' : 'Reels'}</span>
                      {it.day && <span className="muted small">{shortDate(it.day)}</span>}
                    </div>
                    <div className="row kan-move">
                      {k !== 'idea' && <button className="icon-btn" onClick={() => step(it, -1)} aria-label="Orqaga">‹</button>}
                      {k !== 'published' && <button className="link-btn" onClick={() => step(it, 1)}>Keyingi ›</button>}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </Panel>
      <div className="hub-grid">
        <SpaceTasks space={space} />
        <MoneyPanel space={space} />
      </div>
      {open && <ContentForm item={open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); load(); }} />}
      {stats && <StatsForm space={space} onClose={() => setStats(false)} />}
    </>
  );
}

function ContentForm({ item, onClose, onSaved }) {
  const [f, setF] = useState({ title: item.title, body: item.body || '', format: item.format || 'reels', stage: item.stage || 'idea', day: item.day || '', url: item.url || '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault();
    await api(`items/${item.id}`, { method: 'PATCH', body: { ...f, day: f.day || null } });
    onSaved();
  }
  async function remove() {
    if (!(await confirmAction("O'chirilsinmi?"))) return;
    await api(`items/${item.id}`, { method: 'DELETE' });
    onSaved();
  }
  return (
    <Sheet title="Kontent" onClose={onClose}>
      <form onSubmit={save}>
        <label className="field"><span>Mavzu</span><input value={f.title} onChange={set('title')} required maxLength={300} /></label>
        <div className="chips">{FORMATS.map(([k, l]) => <button type="button" key={k} className={`chip ${f.format === k ? 'on' : ''}`} onClick={() => setF({ ...f, format: k })}>{l}</button>)}</div>
        <div className="chips">{STAGES.map(([k, l]) => <button type="button" key={k} className={`chip ${f.stage === k ? 'on' : ''}`} onClick={() => setF({ ...f, stage: k })}>{l}</button>)}</div>
        <div className="field-row">
          <label className="field"><span>Sana (chiqish)</span><input type="date" value={f.day} onChange={set('day')} /></label>
          <label className="field"><span>Havola</span><input value={f.url} onChange={set('url')} placeholder="https://…" /></label>
        </div>
        <label className="field"><span>Ssenariy, qaydlar</span><textarea rows={6} value={f.body} onChange={set('body')} maxLength={4000} /></label>
        <button className="btn wide">Saqlash</button>
      </form>
      <button className="link-btn danger-text" onClick={remove}>O'chirish</button>
    </Sheet>
  );
}

function StatsForm({ space, onClose }) {
  const st = space.settings || {};
  const [f, setF] = useState({ weekly_plan: st.weekly_plan ?? '', instagram: st.instagram ?? '', youtube: st.youtube ?? '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault();
    const n = (v) => (v === '' ? null : Number(v));
    await saveSetting(space, { weekly_plan: n(f.weekly_plan), instagram: n(f.instagram), youtube: n(f.youtube) });
    onClose();
  }
  return (
    <Sheet title="Reja va obunachilar" onClose={onClose}>
      <form onSubmit={save}>
        <label className="field"><span>Haftasiga nechta kontent</span><input inputMode="numeric" value={f.weekly_plan} onChange={set('weekly_plan')} /></label>
        <div className="field-row">
          <label className="field"><span>Instagram obunachilari</span><input inputMode="numeric" value={f.instagram} onChange={set('instagram')} /></label>
          <label className="field"><span>YouTube obunachilari</span><input inputMode="numeric" value={f.youtube} onChange={set('youtube')} /></label>
        </div>
        <p className="muted small">Obunachilarni oyda bir marta yangilash yetarli.</p>
        <button className="btn wide">Saqlash</button>
      </form>
    </Sheet>
  );
}
