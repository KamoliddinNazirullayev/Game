import { useCallback, useEffect, useRef, useState } from 'react';
import { api, haptic, confirmAction } from '../api.js';
import { localToday, addDaysLocal, shortDate } from '../format.js';
import { useSpaces, parseQuick, changed, money, suffix, KIND_LABEL } from '../spaces.js';
import TaskRow from './TaskRow.jsx';
import TaskForm from './TaskForm.jsx';
import Sheet from './Sheet.jsx';

export function SpaceChip({ space, size = 24 }) {
  if (!space) return <span className="space-chip" style={{ '--c': 'var(--faint)', '--s': `${size}px` }}>·</span>;
  return <span className="space-chip" style={{ '--c': space.color || space.space_color, '--s': `${size}px` }} aria-hidden="true">{space.icon || space.space_icon}</span>;
}

export function SpaceTag({ name, color }) {
  return <span className="space-tag"><i style={{ background: color || 'var(--faint)' }} />{name || 'Umumiy'}</span>;
}

/** Bo'lim sahifasi sarlavhasi: rangli belgi, guruh va nom, o'ngda asosiy raqam. */
export function SpaceHead({ space, sub, right }) {
  const group = { ish: 'Ish', hayot: 'Hayot', baza: 'Baza' }[space.grp];
  return (
    <header className="space-head" style={{ '--c': space.color }}>
      <SpaceChip space={space} size={56} />
      <div className="grow">
        <p className="eyebrow">{group} · {sub || KIND_LABEL[space.kind]}</p>
        <h1>{space.name}</h1>
      </div>
      {right && <div className="space-head-right">{right}</div>}
    </header>
  );
}

export function Kpi({ label, value, sub, tone }) {
  return (
    <div className="card kpi">
      <p className="kpi-label">{label}</p>
      <p className={`kpi-value ${tone || ''}`}>{value}</p>
      {sub && <p className="kpi-sub">{sub}</p>}
    </div>
  );
}

export function Panel({ title, right, children, className = '' }) {
  return (
    <section className={`card panel ${className}`}>
      {(title || right) && <div className="panel-head"><h2>{title}</h2>{right && <span className="panel-right">{right}</span>}</div>}
      {children}
    </section>
  );
}

/** Bir qatorli kiritish: yozib Enter. */
export function AddLine({ placeholder, onSubmit, hint, autoFocus }) {
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    if (!v.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await onSubmit(v.trim());
      setV('');
      haptic();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="add-line card" onSubmit={submit}>
      <span className="add-plus" aria-hidden="true">＋</span>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} aria-label={placeholder} maxLength={300} autoFocus={autoFocus} />
      {v.trim() && <button className="btn sm" disabled={busy}>Qo'shish</button>}
      {error && <p className="error add-error">{error}</p>}
      {hint && !v && <span className="add-hint">{hint}</span>}
    </form>
  );
}

/** Vazifa qo'shish: matndan teg (#bo'lim), vaqt (10 daq, 2 soat) va kun (bugun, ertaga) ajratiladi. */
export function useAddTask({ spaceId, defaultWhen = null, itemId } = {}) {
  const spaces = useSpaces();
  return useCallback(async (line) => {
    const p = parseQuick(line, spaces);
    if (!p.title) throw new Error('Vazifa nomini yozing');
    const when = p.when || defaultWhen;
    const due = when === 'today' ? localToday() : when === 'tomorrow' ? addDaysLocal(localToday(), 1) : null;
    const r = await api('tasks', {
      method: 'POST',
      body: { title: p.title, due_date: due, estimate_min: p.estimate_min, space_id: p.space?.id || spaceId || null, item_id: itemId && itemId !== 'none' ? itemId : null },
    });
    changed();
    return r.task;
  }, [spaces, spaceId, defaultWhen, itemId]);
}

/** Vazifalar ro'yxati + tahrirlash oynasi. */
export function TaskList({ tasks, today, onChanged, showSpace = false, empty }) {
  const [open, setOpen] = useState(null);
  if (!tasks) return <p className="muted small">Yuklanmoqda…</p>;
  return (
    <>
      {tasks.length === 0 && empty && <p className="muted small empty-line">{empty}</p>}
      {tasks.map((t) => (
        <TaskRow key={t.id} task={t} today={today} onOpen={setOpen} onChanged={() => { onChanged?.(); changed(); }} showContext={false}
          actions={showSpace && t.space_id ? <SpaceTag name={t.space_name} color={t.space_color} /> : null} />
      ))}
      {open && (
        <Sheet title="Vazifa" onClose={() => setOpen(null)}>
          <TaskForm task={open} areas={[]} onSaved={() => { setOpen(null); onChanged?.(); changed(); }} onClose={() => setOpen(null)} />
        </Sheet>
      )}
    </>
  );
}

/** Bo'limning ochiq vazifalari (qo'shish maydoni bilan). */
export function SpaceTasks({ space, itemId, title = 'Vazifalar', limit, placeholder, showDone = true, bare = false }) {
  const [tasks, setTasks] = useState(null);
  const [done, setDone] = useState(null);
  const [today, setToday] = useState(localToday());
  const q = `space_id=${space.id}${itemId ? `&item_id=${itemId}` : ''}`;
  const load = useCallback(() => {
    api(`tasks?view=open&${q}`).then((d) => { setTasks(d.tasks); setToday(d.today); }).catch(() => setTasks([]));
    if (showDone) api(`tasks?view=done&${q}`).then((d) => setDone(d.tasks.slice(0, 3))).catch(() => {});
  }, [q, showDone]);
  useEffect(() => { load(); }, [load]);
  const add = useAddTask({ spaceId: space.id, itemId });
  const shown = limit ? (tasks || []).slice(0, limit) : tasks;
  const body = (
    <>
      <AddLine placeholder={placeholder || `${space.name} uchun yangi vazifa…`} onSubmit={async (v) => { await add(v); load(); }} />
      <TaskList tasks={shown} today={today} onChanged={load} empty="Ochiq vazifa yo'q." />
      {done?.length > 0 && <TaskList tasks={done} today={today} onChanged={load} />}
    </>
  );
  if (bare) return body;
  return <Panel title={title} right={tasks ? `${tasks.length} ochiq` : ''}>{body}</Panel>;
}

const MONTH_NOW = () => localToday().slice(0, 7);

/** Bo'lim moliyasi: oy yig'indisi, yozuv qo'shish, oxirgi yozuvlar. O'tkazmalar foydaga kirmaydi. */
export function MoneyPanel({ space, product = false, onChange, title }) {
  const [d, setD] = useState(null);
  const [adding, setAdding] = useState(null);
  const load = useCallback(() => api(`money?space_id=${space.id}&month=${MONTH_NOW()}`).then(setD).catch(() => setD({ entries: [], summary: {} })), [space.id]);
  useEffect(() => { load(); }, [load]);
  const s = d?.summary || {};
  const reload = () => { load(); onChange?.(); changed(); };
  return (
    <Panel title={title || 'Moliya · bu oy'} right={<button className="link-btn" onClick={() => setAdding('income')}>+ yozuv</button>}>
      <div className="money-line"><span>Tushum</span><b className="pos">{money(s.income, { sign: true })}</b></div>
      <div className="money-line"><span>Xarajat</span><b>{s.expense ? money(-s.expense) : money(0)}</b></div>
      <div className="money-line total"><span>Foyda</span><b className={s.profit < 0 ? 'neg' : 'pos'}>{money(s.profit, { sign: true })}</b></div>
      {(s.transfer_in > 0 || s.transfer_out > 0) && (
        <p className="muted small">O'tkazmalar: {s.transfer_in > 0 && `+${money(s.transfer_in)} keldi`}{s.transfer_in > 0 && s.transfer_out > 0 && ', '}{s.transfer_out > 0 && `${money(s.transfer_out)} ketdi`}. Foydaga qo'shilmaydi.</p>
      )}
      <EntryList entries={(d?.entries || []).slice(0, 5)} onChanged={reload} />
      {adding && <MoneyForm space={space} kind={adding} product={product} onClose={() => setAdding(null)} onSaved={() => { setAdding(null); reload(); }} />}
    </Panel>
  );
}

const KIND_TEXT = { income: 'Tushum', expense: 'Xarajat', transfer_in: "O'tkazma keldi", transfer_out: "O'tkazma ketdi" };

export function EntryList({ entries, onChanged, showSpace = false }) {
  async function remove(e) {
    if (!(await confirmAction("Yozuv bekor qilinsinmi? O'tkazma bo'lsa, ikkala tomoni ham."))) return;
    await api(`money/${e.id}`, { method: 'DELETE' });
    onChanged?.();
  }
  if (!entries?.length) return null;
  return (
    <ul className="entries">
      {entries.map((e) => {
        const plus = e.kind === 'income' || e.kind === 'transfer_in';
        const peer = e.peer_space_name ? suffix(e.peer_space_name, plus ? 'dan' : 'ga') : '';
        return (
          <li key={e.id}>
            <span className="grow">
              {e.note || e.category || KIND_TEXT[e.kind]}{peer && <span className="muted"> · {peer}</span>}{showSpace && <span className="muted"> · {e.space_name}</span>}
              <span className="muted small"> · {shortDate(e.day)}{e.qty ? ` · ${e.qty} ta` : ''}</span>
            </span>
            <b className={e.kind === 'income' ? 'pos' : e.kind.startsWith('transfer') ? 'muted' : ''}>{plus ? '+' : '\u2212'}{money(e.amount).replace('\u2212', '')}</b>
            <button className="icon-btn small-x" onClick={() => remove(e)} aria-label="Bekor qilish">✕</button>
          </li>
        );
      })}
    </ul>
  );
}

export function MoneyForm({ space, kind: initKind = 'income', product = false, onClose, onSaved }) {
  const [f, setF] = useState({ kind: initKind, amount: '', category: '', note: '', qty: '', day: localToday() });
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const cats = f.kind === 'income' ? (product ? ['Sotuv'] : ["Mijoz to'lovi", 'Boshqa']) : ['Reklama', 'Xodim', 'Servislar', 'Kreativ', 'Boshqa'];
  async function save(e) {
    e.preventDefault();
    setError('');
    try {
      await api('money', { method: 'POST', body: { space_id: space.id, ...f, qty: f.qty ? Number(f.qty) : null } });
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <Sheet title={`${space.name}: pul yozuvi`} onClose={onClose}>
      <form onSubmit={save}>
        <div className="seg wide-seg" role="tablist">
          {[['income', 'Tushum'], ['expense', 'Xarajat']].map(([k, l]) => (
            <button type="button" key={k} className={f.kind === k ? 'on' : ''} onClick={() => setF({ ...f, kind: k, category: '' })}>{l}</button>
          ))}
        </div>
        <label className="field"><span>Summa ($)</span><input inputMode="decimal" value={f.amount} onChange={set('amount')} autoFocus required /></label>
        <div className="chips">
          {cats.map((c) => <button type="button" key={c} className={`chip ${f.category === c ? 'on' : ''}`} onClick={() => setF({ ...f, category: c })}>{c}</button>)}
        </div>
        {product && f.kind === 'income' && <label className="field"><span>Nechta sotuv</span><input inputMode="numeric" value={f.qty} onChange={set('qty')} /></label>}
        <div className="field-row">
          <label className="field"><span>Izoh</span><input value={f.note} onChange={set('note')} maxLength={300} /></label>
          <label className="field"><span>Sana</span><input type="date" value={f.day} onChange={set('day')} /></label>
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn wide">Saqlash</button>
      </form>
    </Sheet>
  );
}

/** Oddiy elementlar ro'yxati (mavzu, qayd, kurs, sana...): qo'shish va o'chirish. */
export function ItemList({ space, kind, title, placeholder, right, render, extra = {}, empty, onChanged, order }) {
  const [items, setItems] = useState(null);
  const orderRef = useRef(order);
  orderRef.current = order;
  const load = useCallback(() => api(`items?space_id=${space.id}&kind=${kind}`).then((d) => setItems(orderRef.current ? [...d.items].sort(orderRef.current) : d.items)).catch(() => setItems([])), [space.id, kind]);
  useEffect(() => { load(); }, [load]);
  async function add(title) {
    await api('items', { method: 'POST', body: { space_id: space.id, kind, title, ...extra } });
    load();
    onChanged?.();
  }
  async function remove(it) {
    if (!(await confirmAction(`"${it.title}" o'chirilsinmi?`))) return;
    await api(`items/${it.id}`, { method: 'DELETE' });
    load();
    onChanged?.();
  }
  async function patch(it, body) {
    await api(`items/${it.id}`, { method: 'PATCH', body });
    load();
    onChanged?.();
  }
  return (
    <Panel title={title} right={right}>
      {placeholder && <AddLine placeholder={placeholder} onSubmit={add} />}
      {items === null ? <p className="muted small">Yuklanmoqda…</p> : items.length === 0 ? (empty && <p className="muted small empty-line">{empty}</p>) : (
        <ul className="item-list">
          {items.map((it) => (
            <li key={it.id}>
              {render ? render(it, { patch: (b) => patch(it, b), remove: () => remove(it) }) : <span className="grow">{it.title}</span>}
              <button className="icon-btn small-x" onClick={() => remove(it)} aria-label="O'chirish">✕</button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
