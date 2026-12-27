import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { shortDate, localToday } from '../../format.js';
import { SpaceHead, Panel, SpaceTasks, ItemList, AddLine } from '../../components/ui.jsx';
import { upcomingDate } from '../TodayHub.jsx';
import Sheet from '../../components/Sheet.jsx';

/** Oila: metrika yo'q. Muhim sanalar, va'dalar (vazifalar) va haftasiga bitta oilaviy reja. */
export default function Family({ space }) {
  const [adding, setAdding] = useState(false);
  const [v, setV] = useState(0);
  const today = localToday();
  return (
    <>
      <SpaceHead space={space} right={<p className="muted small">Faqat eslab qolish kerak bo'lganlar.</p>} />
      <div className="hub-grid three">
        <ItemList key={v} space={space} kind="date" title="Muhim sanalar" right={<button className="link-btn" onClick={() => setAdding(true)}>+ sana</button>}
          empty="Tug'ilgan kunlar, yilliklar. 14 kun qolganda Bugungi ishlarda ko'rinadi."
          order={(a, b) => (daysLeft(a, today) ?? 999) - (daysLeft(b, today) ?? 999)}
          render={(it) => {
            const n = daysLeft(it, today);
            return <><span className="grow">{it.title}</span><span className="muted small">{shortDate(it.day)}{n !== null && n <= 30 ? ` · ${n === 0 ? 'bugun' : `${n} kun`}` : ''}</span></>;
          }} />
        <SpaceTasks space={space} title="Va'dalar" placeholder="Kimga nima va'da berdingiz…" />
        <WeekPlan space={space} />
      </div>
      {adding && <DateForm space={space} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); setV((x) => x + 1); }} />}
    </>
  );
}

function daysLeft(it, today) {
  const r = upcomingDate([{ ...it }], today);
  if (r) return r.days;
  if (!it.day) return null;
  const t = new Date(today + 'T12:00:00Z');
  const [, m, d] = it.day.split('-').map(Number);
  let next = new Date(Date.UTC(t.getUTCFullYear(), m - 1, d, 12));
  if (next < t) next = new Date(Date.UTC(t.getUTCFullYear() + 1, m - 1, d, 12));
  return Math.round((next - t) / 86400000);
}

function WeekPlan({ space }) {
  const [plans, setPlans] = useState(null);
  const load = () => api(`items?space_id=${space.id}&kind=plan`).then((d) => setPlans(d.items)).catch(() => setPlans([]));
  useEffect(() => { load(); }, [space.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const latest = [...(plans || [])].sort((a, b) => b.id - a.id)[0];
  async function add(title) {
    if (latest) await api(`items/${latest.id}`, { method: 'DELETE' });
    await api('items', { method: 'POST', body: { space_id: space.id, kind: 'plan', title, day: localToday() } });
    load();
  }
  async function done() {
    await api(`items/${latest.id}`, { method: 'PATCH', body: { done: !latest.done_at } });
    load();
  }
  return (
    <Panel title="Shu hafta oila bilan" right="1 ta">
      {latest ? (
        <div className="family-plan">
          <p className={`plan-text ${latest.done_at ? 'done' : ''}`}>{latest.title}</p>
          <button className="btn sm ghost" onClick={done}>{latest.done_at ? 'Qaytarish' : 'Bo\u2018ldi ✓'}</button>
        </div>
      ) : <p className="muted small">Haftasiga bitta reja. Masalan: yakshanba hammamiz tog'ga.</p>}
      <AddLine placeholder={latest ? 'Yangi haftalik reja…' : 'Shu haftaning rejasi…'} onSubmit={add} />
    </Panel>
  );
}

function DateForm({ space, onClose, onSaved }) {
  const [f, setF] = useState({ title: '', day: '', once: false });
  async function save(e) {
    e.preventDefault();
    await api('items', { method: 'POST', body: { space_id: space.id, kind: 'date', title: f.title, day: f.day, format: f.once ? 'once' : 'yearly' } });
    onSaved();
  }
  return (
    <Sheet title="Muhim sana" onClose={onClose}>
      <form onSubmit={save}>
        <label className="field"><span>Nima</span><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required maxLength={300} autoFocus placeholder="Masalan: onamning tug'ilgan kuni" /></label>
        <label className="field"><span>Sana</span><input type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} required /></label>
        <label className="row small"><input type="checkbox" checked={f.once} onChange={(e) => setF({ ...f, once: e.target.checked })} /> Bir martalik (har yili takrorlanmaydi)</label>
        <button className="btn wide">Saqlash</button>
      </form>
    </Sheet>
  );
}
