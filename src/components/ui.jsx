import { useCallback, useEffect, useRef, useState } from 'react';
import { api, haptic, confirmAction } from '../api.js';
import { localToday, addDaysLocal, shortDate } from '../format.js';
import { useSpaces, parseQuick, changed, money, suffix, KIND_LABEL, som, usd, usd as usdFmt, METHOD_LABEL } from '../spaces.js';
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

/** Katta so'm summasini KPI kartasiga sig'diradi: "−2 100 000 so'm" → "−2,1 mln so'm". */
function shortKpi(value) {
  const m = typeof value === 'string' && value.match(/^([\u2212+]?)([\d ]+) so'm$/);
  if (!m) return value;
  const n = Number(m[2].replace(/ /g, ''));
  if (n < 1e6) return value;
  return `${m[1]}${(n / 1e6).toFixed(1).replace('.', ',').replace(',0', '')} mln so'm`;
}

export function Kpi({ label, value: raw, sub, tone }) {
  const value = shortKpi(raw);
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
export function useAddTask({ spaceId, defaultWhen = null, itemId, clientId } = {}) {
  const spaces = useSpaces();
  return useCallback(async (line) => {
    const p = parseQuick(line, spaces);
    if (!p.title) throw new Error('Vazifa nomini yozing');
    const when = p.when || defaultWhen;
    const due = when === 'today' ? localToday() : when === 'tomorrow' ? addDaysLocal(localToday(), 1) : null;
    const r = await api('tasks', {
      method: 'POST',
      body: { title: p.title, due_date: due, estimate_min: p.estimate_min, space_id: p.space?.id || spaceId || null, item_id: itemId && itemId !== 'none' ? itemId : null, client_id: clientId && clientId !== 'none' ? clientId : null },
    });
    changed();
    return r.task;
  }, [spaces, spaceId, defaultWhen, itemId, clientId]);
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
export function SpaceTasks({ space, itemId, clientId, title = 'Vazifalar', limit, placeholder, showDone = true, bare = false, onChanged }) {
  const [tasks, setTasks] = useState(null);
  const [done, setDone] = useState(null);
  const [today, setToday] = useState(localToday());
  const q = `space_id=${space.id}${itemId ? `&item_id=${itemId}` : ''}${clientId ? `&client_id=${clientId}` : ''}`;
  const load = useCallback(() => {
    api(`tasks?view=open&${q}`).then((d) => { setTasks(d.tasks); setToday(d.today); }).catch(() => setTasks([]));
    if (showDone) api(`tasks?view=done&${q}`).then((d) => setDone(d.tasks.slice(0, 3))).catch(() => {});
  }, [q, showDone]);
  useEffect(() => { load(); }, [load]);
  const add = useAddTask({ spaceId: space.id, itemId, clientId });
  const reload = () => { load(); onChanged?.(); };
  const shown = limit ? (tasks || []).slice(0, limit) : tasks;
  const body = (
    <>
      <AddLine placeholder={placeholder || `${space.name} uchun yangi vazifa…`} onSubmit={async (v) => { await add(v); reload(); }} />
      <TaskList tasks={shown} today={today} onChanged={reload} empty="Ochiq vazifa yo'q." />
      {done?.length > 0 && <TaskList tasks={done} today={today} onChanged={reload} />}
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

const KIND_TEXT = { income: 'Tushum', expense: 'Xarajat', transfer_in: "O'tkazma keldi", transfer_out: "O'tkazma ketdi", debt_in: 'Qarz: pul keldi', debt_out: 'Qarz: pul ketdi' };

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
        const plus = e.kind === 'income' || e.kind === 'transfer_in' || e.kind === 'debt_in';
        const peer = e.peer_space_name ? suffix(e.peer_space_name, plus ? 'dan' : 'ga') : '';
        return (
          <li key={e.id}>
            <span className="grow">
              {e.client_name || e.note || e.category || KIND_TEXT[e.kind]}{peer && <span className="muted"> · {peer}</span>}{showSpace && <span className="muted"> · {e.space_name}</span>}
              <span className="muted small"> · {shortDate(e.day)}{e.client_name && e.period && e.period !== String(e.day).slice(0, 7) ? ` · ${monthShort(e.period)} uchun` : ''}{e.client_name && e.note ? ` · ${e.note}` : ''}{!e.client_name && e.category && e.note ? ` · ${e.category}` : ''}{e.qty ? ` · ${e.qty} ta` : ''} · {METHOD_LABEL[e.method] || 'naqdsiz'}</span>
            </span>
            <span className="entry-amt">
              <b className={e.kind === 'income' ? 'pos' : e.kind.startsWith('transfer') || e.kind.startsWith('debt') ? 'muted' : ''}>{plus ? '+' : '\u2212'}{e.currency === 'uzs' ? som(e.amount_orig) : usd(e.amount_orig ?? e.amount).replace('\u2212', '')}</b>
              {e.currency === 'uzs' && <span className="muted small">≈ {usd(e.amount)}</span>}
            </span>
            <button className="icon-btn small-x" onClick={() => remove(e)} aria-label="Bekor qilish">✕</button>
          </li>
        );
      })}
    </ul>
  );
}

const MONTHS_SHORT = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
export function monthShort(period) {
  const [, m] = String(period).split('-').map(Number);
  return MONTHS_SHORT[m - 1] || period;
}
function shiftMonth(month, k) {
  const [y, m] = month.split('-').map(Number);
  const t = y * 12 + (m - 1) + k;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

/** Valyuta ($ / so'm), usul (naqd / naqdsiz) va so'mda kurs. */
export function AmountFields({ f, setF, rate, label = 'Summa' }) {
  const usd = f.currency === 'uzs' && Number(f.rate) > 0 && Number(f.amount) > 0 ? Number(f.amount) / Number(f.rate) : null;
  return (
    <>
      <div className="row gap amount-segs">
        <div className="seg" role="group" aria-label="Valyuta">
          {[['usd', '$ dollar'], ['uzs', "so'm"]].map(([k, l]) => <button type="button" key={k} className={f.currency === k ? 'on' : ''} onClick={() => setF({ ...f, currency: k, rate: k === 'uzs' ? (f.rate || rate || '') : f.rate })}>{l}</button>)}
        </div>
        <div className="seg" role="group" aria-label="Usul">
          {[['cash', 'Naqd'], ['bank', 'Naqdsiz']].map(([k, l]) => <button type="button" key={k} className={f.method === k ? 'on' : ''} onClick={() => setF({ ...f, method: k })}>{l}</button>)}
        </div>
      </div>
      <div className="field-row">
        <label className="field"><span>{label} ({f.currency === 'uzs' ? "so'm" : '$'})</span><input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/\s/g, '') })} required autoFocus /></label>
        {f.currency === 'uzs' && <label className="field"><span>Kurs: 1 $ = … so'm</span><input inputMode="decimal" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value.replace(/\s/g, '') })} required /></label>}
      </div>
      {usd !== null && <p className="muted small">≈ {usdFmt(usd)}. Hisobotlarda shu kurs bilan dollarga aylantiriladi, keyin kurs o'zgarsa ham eski summa o'zgarmaydi.</p>}
    </>
  );
}

/** Shaxsiy xarajat turlari (jadvalda haqiqatda ishlatilganlari). */
export const PERSONAL_EXPENSE = ['Ovqat', 'Taksi', 'Kiyim', 'Uchrashuv', 'Uy', 'Oila', 'Xarid', 'Sport', "Ta'lim", 'Dam olish', 'Obunalar', 'Shaxsiy', 'Boshqa'];
/** Agentlik xarajat turlari. "Dividend" foydaga kirmaydi, alohida ko'rsatiladi. */
export const AGENCY_EXPENSE = ['Obunalar', 'Oyliklar', 'Marketing', "Ta'lim", 'Taksi', 'Mijoz xarajatlari', 'Arenda', 'Dividend', 'Boshqa'];

export function MoneyForm({ space, kind: initKind = 'income', product = false, clients, client, defaultClientId, onClose, onSaved }) {
  const thisMonth = localToday().slice(0, 7);
  const [rate, setRate] = useState('');
  const [f, setF] = useState({
    kind: initKind, amount: client ? String(client.left_orig || client.monthly_fee || '') : '', category: client ? "Mijoz to'lovi" : '', note: '', qty: '', day: localToday(),
    currency: client?.currency || 'usd', method: client?.method || 'bank', rate: '',
    client_id: client ? String(client.id) : defaultClientId ? String(defaultClientId) : '', period: client?.due_period || thisMonth,
  });
  const [error, setError] = useState('');
  useEffect(() => {
    api('money?month=' + thisMonth).then((d) => { if (d.rate) { setRate(String(d.rate)); setF((x) => (x.currency === 'uzs' && !x.rate ? { ...x, rate: String(d.rate) } : x)); } }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const agency = !!clients;
  const personal = space.kind === 'finance';
  const cats = f.kind === 'income'
    ? (product ? ['Sotuv'] : personal ? ['Maosh', 'Dividend', 'Boshqa'] : ["Mijoz to'lovi", 'Bir martalik ish', 'Boshqa'])
    : (personal ? PERSONAL_EXPENSE : space.kind === 'agency' ? AGENCY_EXPENSE : ['Reklama', 'Xodim', 'Servislar', 'Kreativ', 'Ofis', 'Soliq', 'Boshqa']);
  async function save(e) {
    e.preventDefault();
    setError('');
    try {
      const body = { space_id: space.id, kind: f.kind, amount: f.amount, currency: f.currency, method: f.method, rate: f.currency === 'uzs' ? f.rate : undefined, category: f.category, note: f.note, day: f.day, qty: f.qty ? Number(f.qty) : null };
      if (f.client_id) { body.client_id = Number(f.client_id); if (f.kind === 'income') body.period = f.period; }
      await api('money', { method: 'POST', body });
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  }
  const pickClient = (id) => {
    const c = (clients || []).find((x) => String(x.id) === id);
    setF({ ...f, client_id: id, category: id ? "Mijoz to'lovi" : f.category, currency: c?.currency || f.currency, method: c?.method || f.method, amount: c ? String(c.left_orig || c.monthly_fee || '') : f.amount, rate: (c?.currency || f.currency) === 'uzs' ? (f.rate || rate) : f.rate, period: c?.due_period || f.period });
  };
  return (
    <Sheet title={client ? `${client.name}: to'lov qabul qilish` : `${space.name}: pul yozuvi`} onClose={onClose}>
      <form onSubmit={save}>
        {!client && (
          <div className="seg wide-seg" role="tablist">
            {[['income', 'Tushum'], ['expense', 'Xarajat']].map(([k, l]) => (
              <button type="button" key={k} className={f.kind === k ? 'on' : ''} onClick={() => setF({ ...f, kind: k, category: '' })}>{l}</button>
            ))}
          </div>
        )}
        {agency && !client && (
          <label className="field"><span>Loyiha</span>
            <select value={f.client_id} onChange={(e) => (f.kind === 'income' ? pickClient(e.target.value) : setF({ ...f, client_id: e.target.value }))}>
              <option value="">{f.kind === 'income' ? 'Loyihasiz tushum' : 'Agentlikning umumiy xarajati'}</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        <AmountFields f={f} setF={setF} rate={rate} />
        {f.kind === 'income' && f.client_id && (
          <div className="chips" aria-label="Qaysi oy uchun">
            {[-1, 0, 1].map((k) => { const m = shiftMonth(thisMonth, k); return <button type="button" key={m} className={`chip ${f.period === m ? 'on' : ''}`} onClick={() => setF({ ...f, period: m })}>{monthShort(m)} uchun</button>; })}
          </div>
        )}
        {!(f.kind === 'income' && f.client_id) && (
          <div className="chips">
            {cats.map((c) => <button type="button" key={c} className={`chip ${f.category === c ? 'on' : ''}`} onClick={() => setF({ ...f, category: c })}>{c}</button>)}
          </div>
        )}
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
  const parent = extra.parent_id || '';
  const load = useCallback(() => api(`items?space_id=${space.id}&kind=${kind}${parent ? `&parent_id=${parent}` : ''}`).then((d) => setItems(orderRef.current ? [...d.items].sort(orderRef.current) : d.items)).catch(() => setItems([])), [space.id, kind, parent]);
  useEffect(() => { load(); }, [load]);
  async function add(title) {
    await api('items', { method: 'POST', body: { space_id: space.id, kind, title, position: (items?.length || 0) + 1, ...extra } });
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

/** Kassa: valyuta va usul bo'yicha qoldiq (naqd $, naqdsiz $, naqd so'm, naqdsiz so'm). */
export function CashLines({ cash }) {
  if (!cash?.length) return <p className="muted small">Hali pul yozuvi yo'q.</p>;
  return (
    <div className="cash-grid">
      {cash.map((c) => (
        <div key={`${c.currency}-${c.method}`} className="cash-cell">
          <span className="muted small">{c.method === 'cash' ? 'Naqd' : 'Naqdsiz'} {c.currency === 'uzs' ? "so'm" : 'dollar'}</span>
          <b className={c.balance < 0 ? 'neg' : ''}>{c.currency === 'uzs' ? som(c.balance) : usd(c.balance)}</b>
        </div>
      ))}
    </div>
  );
}
