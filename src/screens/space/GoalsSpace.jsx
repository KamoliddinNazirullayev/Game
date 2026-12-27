import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { dateWithYear } from '../../format.js';
import { useSpaces, num, changed } from '../../spaces.js';
import { SpaceHead, SpaceTag } from '../../components/ui.jsx';
import { goalPct } from '../Overview.jsx';
import Sheet from '../../components/Sheet.jsx';

/** Yil maqsadlari: har biri bo'limga va iloji bo'lsa avtomatik raqamga ulanadi, qo'lda yangilash kam bo'ladi. */
export default function GoalsSpace({ space }) {
  const spaces = useSpaces() || [];
  const [d, setD] = useState(null);
  const [form, setForm] = useState(null);
  const [value, setValue] = useState(null);
  const load = useCallback(() => api('overview/goals').then(setD).catch(() => setD({ goals: [], sources: {} })), []);
  useEffect(() => { load(); }, [load]);
  const goals = d?.goals || [];
  const onTrack = goals.filter((g) => (goalPct(g) ?? 0) > 0).length;
  const byId = Object.fromEntries(spaces.map((s) => [s.id, s]));

  return (
    <>
      <SpaceHead space={space} right={<><p className="head-num">{onTrack}<span className="muted"> / {goals.length} yo'lda</span></p><p className="muted small">ko'pi bilan 5–6 ta</p></>} />
      <div className="goal-grid">
        {goals.map((g) => {
          const pct = goalPct(g);
          const sp = byId[g.space_id];
          return (
            <section key={g.id} className="card goal-tile" style={{ '--c': sp?.color || space.color }}>
              <div className="row between">{sp ? <SpaceTag name={sp.name} color={sp.color} /> : <span />}<span className="muted small">{g.target_date ? dateWithYear(g.target_date) : ''}</span></div>
              <a className="goal-tile-title" href={`#/goals/${g.id}`}>{g.title}</a>
              <div className="row between"><span><b className="goal-num">{g.current_value !== null ? num(g.current_value) : '—'}</b>{g.target_value !== null && <span className="muted"> / {num(g.target_value)}{g.unit ? ` ${g.unit}` : ''}</span>}</span><span className="muted small">{pct === null ? '' : `${pct}%`}</span></div>
              <div className="bar"><i style={{ width: `${Math.max(pct || 0, 2)}%` }} /></div>
              <p className="muted small">{g.auto ? `Raqam: ${d.sources[g.auto_source]}, avtomatik` : <button className="link-btn" onClick={() => setValue(g)}>Raqamni yangilash</button>}</p>
            </section>
          );
        })}
        <button className="card goal-tile add" onClick={() => setForm({})}>＋<span>Maqsad qo'shish</span></button>
      </div>
      <p className="muted small">Har maqsad o'z bo'limidagi raqamga ulanishi mumkin: foyda, qoldiq, sotuvlar, Bilim bosqichlari, obunachilar. Shunda uni qo'lda yangilash shart emas. Batafsil tahrirlash uchun nomini bosing.</p>
      {form && <GoalNew spaces={spaces} sources={d?.sources || {}} onClose={() => setForm(null)} onSaved={() => { setForm(null); load(); changed(); }} />}
      {value && <ValueEdit goal={value} onClose={() => setValue(null)} onSaved={() => { setValue(null); load(); }} />}
    </>
  );
}

function GoalNew({ spaces, sources, onClose, onSaved }) {
  const [f, setF] = useState({ title: '', target_value: '', unit: '', current_value: '', target_date: `${new Date().getFullYear() + (new Date().getMonth() === 11 ? 1 : 0)}-12-31`, space_id: '', auto_source: '' });
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const needsSpace = ['sales', 'stages', 'youtube', 'instagram'].includes(f.auto_source);
  async function save(e) {
    e.preventDefault();
    try {
      await api('goals', { method: 'POST', body: {
        title: f.title, target_value: f.target_value === '' ? null : Number(f.target_value), unit: f.unit || null,
        current_value: f.current_value === '' ? null : Number(f.current_value), target_date: f.target_date || null,
        space_id: f.space_id ? Number(f.space_id) : null, auto_source: f.auto_source || null, status: 'active',
      } });
      onSaved();
    } catch (err) { setError(err.message); }
  }
  return (
    <Sheet title="Yangi maqsad" onClose={onClose}>
      <form onSubmit={save}>
        <label className="field"><span>Maqsad</span><input value={f.title} onChange={set('title')} required maxLength={160} autoFocus placeholder="Masalan: YouTube 10 000 obunachi" /></label>
        <div className="field-row">
          <label className="field"><span>Raqam</span><input inputMode="decimal" value={f.target_value} onChange={set('target_value')} placeholder="10000" /></label>
          <label className="field"><span>Birlik</span><input value={f.unit} onChange={set('unit')} placeholder="obunachi" maxLength={20} /></label>
          <label className="field"><span>Muddat</span><input type="date" value={f.target_date} onChange={set('target_date')} /></label>
        </div>
        <div className="field-row">
          <label className="field"><span>Bo'lim</span>
            <select value={f.space_id} onChange={set('space_id')}><option value="">Tanlanmagan</option>{spaces.filter((s) => s.kind !== 'goals').map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          </label>
          <label className="field"><span>Raqam qayerdan</span>
            <select value={f.auto_source} onChange={set('auto_source')}><option value="">Qo'lda yangilayman</option>{Object.entries(sources).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </label>
        </div>
        {needsSpace && !f.space_id && <p className="muted small">Bu manba uchun bo'limni tanlang.</p>}
        {!f.auto_source && <label className="field"><span>Hozir</span><input inputMode="decimal" value={f.current_value} onChange={set('current_value')} /></label>}
        {error && <p className="error">{error}</p>}
        <button className="btn wide" disabled={needsSpace && !f.space_id}>Saqlash</button>
      </form>
    </Sheet>
  );
}

function ValueEdit({ goal, onClose, onSaved }) {
  const [v, setV] = useState(goal.current_value ?? '');
  async function save(e) {
    e.preventDefault();
    await api(`goals/${goal.id}`, { method: 'PATCH', body: { current_value: v === '' ? null : Number(v) } });
    onSaved();
  }
  return (
    <Sheet title={goal.title} onClose={onClose}>
      <form onSubmit={save}>
        <label className="field"><span>Hozirgi raqam{goal.unit ? ` (${goal.unit})` : ''}</span><input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} autoFocus /></label>
        <button className="btn wide">Saqlash</button>
      </form>
    </Sheet>
  );
}
