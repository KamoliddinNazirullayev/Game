import { useCallback, useEffect, useState } from 'react';
import { api, haptic, confirmAction } from '../../api.js';
import { localToday } from '../../format.js';
import { useSpaces, money, som, changed } from '../../spaces.js';
import { SpaceHead, Panel, Kpi, EntryList, MoneyForm, CashLines, AmountFields, PERSONAL_EXPENSE } from '../../components/ui.jsx';
import Sheet from '../../components/Sheet.jsx';
import { saveSetting } from '../SpacePage.jsx';

/**
 * Shaxsiy hamyon. Asosiy amal: tez xarajat yozish. Ko'rinish so'mda (sozlamada $ ham bor).
 * Qarzlar alohida: qarz olish/qaytarish kirim yoki xarajat hisoblanmaydi, faqat kassani o'zgartiradi.
 * Loyihaga o'tkazma va loyihadan dividend bitta yozuv bo'lib ikkala tomonda ko'rinadi.
 */
const LAST_KEY = 'lifeos.lastExpense';
const lastPick = () => { try { return JSON.parse(localStorage.getItem(LAST_KEY)) || {}; } catch { return {}; } };

export function debtLeft(x) {
  return x.direction === 'owe' ? Number(x.start_orig) + Number(x.moved) : Number(x.start_orig) - Number(x.moved);
}
/** Xarajat turlari va oylik limitlar (so'mda) Finance sozlamasida: "Ovqat;Taksi" va "Ovqat:3000000;Taksi:500000". */
export function expTypes(space) {
  const s = space.settings?.exp_types;
  return s ? s.split(';').map((x) => x.trim()).filter(Boolean) : PERSONAL_EXPENSE;
}
export function expLimits(space) {
  const out = {};
  for (const p of String(space.settings?.limits || '').split(';')) {
    const i = p.lastIndexOf(':');
    if (i > 0 && Number(p.slice(i + 1)) > 0) out[p.slice(0, i)] = Number(p.slice(i + 1));
  }
  return out;
}
const limitTone = (spent, limit) => (spent > limit ? 'over' : spent >= limit * 0.8 ? 'warn' : '');

const amt = (v, currency) => (currency === 'uzs' ? som(v) : money(v));

export default function Finance({ space }) {
  const spaces = useSpaces() || [];
  const [d, setD] = useState(null);
  const [debts, setDebts] = useState([]);
  const [planned, setPlanned] = useState([]);
  const [sheet, setSheet] = useState(null);
  const load = useCallback(() => {
    api(`money?space_id=${space.id}`).then(setD).catch(() => setD({ entries: [], summary: {} }));
    api(`debts?space_id=${space.id}`).then((r) => setDebts(r.debts)).catch(() => setDebts([]));
    api(`planned?space_id=${space.id}`).then((r) => setPlanned(r.planned)).catch(() => setPlanned([]));
  }, [space.id]);
  useEffect(() => { load(); }, [load]);
  const reload = () => { load(); changed(); };
  const others = spaces.filter((x) => x.id !== space.id && x.grp === 'ish');

  // Ko'rinish valyutasi: so'm (kurs bo'lsa), aks holda dollar
  const u = (space.settings?.currency || 'uzs') === 'uzs' && d?.uzs ? d.uzs : null;
  const s = d?.summary || {};
  const v = u || { income: s.income || 0, expense: s.expense || 0, transfer_in: s.transfer_in || 0, transfer_out: s.transfer_out || 0, balance: d?.balance, by_category: d?.by_category || [] };
  const fmt = (x, o) => (u ? (o?.sign && x > 0 ? '+' : x < 0 ? '\u2212' : '') + som(Math.abs(x)) : money(x, o));
  // KPI uchun qisqa: 2,1 mln so'm
  const short = (x, o) => {
    if (!u || Math.abs(x) < 1e5) return fmt(x, o);
    const a = Math.abs(x);
    const t = a >= 1e6 ? `${(a / 1e6).toFixed(1).replace('.', ',').replace(',0', '')} mln` : `${Math.round(a / 1e3)} ming`;
    return `${x < 0 ? '\u2212' : o?.sign && x > 0 ? '+' : ''}${t}`;
  };
  const inc = v.income + v.transfer_in;
  const out = v.expense + v.transfer_out;
  const openDebts = debts.filter((x) => debtLeft(x) > 0.004);
  const closedDebts = debts.length - openDebts.length;
  const owe = openDebts.filter((x) => x.direction === 'owe');
  const cats = v.by_category || [];
  const catMax = Math.max(1, ...cats.map((c) => c.amount));
  // Limitlar so'mda: faqat so'm ko'rinishida solishtiriladi
  const types = expTypes(space);
  const limits = u ? expLimits(space) : {};
  const spentBy = Object.fromEntries(cats.map((c) => [c.category, c.amount]));
  const limited = types.filter((t) => limits[t]);
  const rows = [
    ...limited.map((t) => ({ category: t, amount: spentBy[t] || 0, n: cats.find((c) => c.category === t)?.n || 0, limit: limits[t] })),
    ...cats.filter((c) => !limits[c.category]),
  ];
  const limitLeft = limited.reduce((a, t) => a + Math.max(0, limits[t] - (spentBy[t] || 0)), 0);
  const plannedSum = planned.reduce((a, p) => a + (Number(p.amount_orig) || 0) * (p.currency === 'usd' ? (u?.rate || 0) : 1), 0);
  const hasOpening = space.settings?.opening_uzs != null || space.settings?.opening_balance != null;
  const free = u && hasOpening && limited.length ? v.balance - plannedSum - limitLeft : null;

  return (
    <>
      <SpaceHead space={space} sub="shaxsiy hamyon" right={
        <button className="head-goal" onClick={() => setSheet({ t: 'opening' })}>
          <p className="head-num big">{d ? fmt(v.balance) : '—'}</p><p className="muted small">qoldiq ›</p>
        </button>
      } />
      <div className="kpis">
        <Kpi label="Kirim · bu oy" value={short(inc, { sign: true })} tone="pos" sub={v.transfer_in ? `${fmt(v.transfer_in)} loyihalardan` : 'maosh, dividend, boshqa'} />
        <Kpi label="Xarajat · bu oy" value={short(-v.expense)} sub={cats[0] ? `ko'pi: ${cats[0].category}` : 'hali yozilmagan'} />
        {free !== null
          ? <Kpi label="Erkin pul" value={short(free)} tone={free < 0 ? 'neg' : ''} sub="qoldiq − to'lovlar − limit qoldig'i" />
          : <Kpi label="Oy natijasi" value={short(inc - out, { sign: true })} sub={v.transfer_out ? `${fmt(v.transfer_out)} loyihalarga o'tdi` : 'kirim − chiqim'} />}
        <Kpi label="Qarzim" value={owe.length ? owe.map((x) => (x.currency === 'uzs' && debtLeft(x) >= 1e6 ? `${(debtLeft(x) / 1e6).toFixed(1).replace('.', ',').replace(',0', '')} mln` : amt(debtLeft(x), x.currency))).join(' · ') : '0'} sub={owe.length ? `${owe.length} ta qarz` : 'qarz yo\u2018q'} />
      </div>
      <div className="row gap fin-actions">
        <button className="btn" onClick={() => setSheet({ t: 'expense' })}>− Xarajat</button>
        <button className="btn ghost" onClick={() => setSheet({ t: 'income' })}>+ Kirim</button>
        <button className="btn ghost" onClick={() => setSheet({ t: 'transfer', dir: 'out' })}>↗ Loyihaga</button>
        <button className="btn ghost" onClick={() => setSheet({ t: 'transfer', dir: 'in' })}>↙ Loyihadan</button>
      </div>
      <div className="hub-grid">
        <div className="hub-col">
          <Panel title="Bu oy pul nimaga ketdi" right={<button className="link-btn" onClick={() => setSheet({ t: 'types' })}>turlar va limitlar</button>}>
            {rows.length ? (
              <ul className="cat-bars">
                {rows.map((c) => {
                  const tone = c.limit ? limitTone(c.amount, c.limit) : '';
                  return (
                    <li key={c.category} className={tone}>
                      <span className="grow">{c.category}<span className="muted small"> · {c.n} ta</span>
                        {c.limit && <span className={`small lim-left ${tone}`}> · {c.amount > c.limit ? `${fmt(c.amount - c.limit)} oshdi` : `${fmt(c.limit - c.amount)} qoldi`}</span>}
                      </span>
                      <b>{fmt(c.amount)}{c.limit && <span className="muted small"> / {fmt(c.limit)}</span>}</b>
                      <i style={{ width: `${Math.min(100, Math.round((c.amount / (c.limit || catMax)) * 100))}%` }} />
                    </li>
                  );
                })}
              </ul>
            ) : <p className="muted small">Bu oy xarajat yozilmagan. "− Xarajat" bilan summa va turini yozing.</p>}
            {v.expense > 0 && <p className="muted small">Jami: {fmt(v.expense)}{limited.length ? ` · limitlardan ${fmt(limitLeft)} qoldi` : ''}</p>}
            {!u && Object.keys(expLimits(space)).length > 0 && <p className="muted small">Limitlar so'mda: ko'rish uchun "qoldiq"da so'mni tanlang.</p>}
          </Panel>
          <Panel title="Oxirgi yozuvlar">
            {d?.entries?.length ? <EntryList entries={d.entries.slice(0, 12)} onChanged={reload} /> : <p className="muted small">Hali yozuv yo'q.</p>}
          </Panel>
        </div>
        <div className="hub-col side">
          <Panel title="Kassa" right="naqd va naqdsiz">
            <CashLines cash={d?.cash} />
          </Panel>
          <Panel title="Qarzlar" right={<button className="link-btn" onClick={() => setSheet({ t: 'debt' })}>+ qarz</button>}>
            {openDebts.length ? (
              <ul className="item-list">
                {openDebts.map((x) => (
                  <li key={x.id} className="click" onClick={() => setSheet({ t: 'debtMove', debt: x })}>
                    <span className="grow">{x.person}<span className="muted small"> · {x.direction === 'owe' ? 'men qarzdorman' : 'menga qaytaradi'}</span></span>
                    <b className={x.direction === 'owe' ? 'neg' : ''}>{amt(debtLeft(x), x.currency)}</b>
                  </li>
                ))}
              </ul>
            ) : <p className="muted small">Ochiq qarz yo'q. Qarz olish va qaytarish kirim/xarajatga qo'shilmaydi.</p>}
            {closedDebts > 0 && <p className="muted small">Yopilgan: {closedDebts}</p>}
          </Panel>
          <Panel title="To'lanishi kerak" right={<button className="link-btn" onClick={() => setSheet({ t: 'plan' })}>+ to'lov</button>}>
            {planned.length ? (
              <ul className="item-list">
                {planned.map((p) => (
                  <li key={p.id}>
                    <span className="grow">{p.title}{p.due_day && <span className="muted small"> · {String(p.due_day).slice(5, 10).split('-').reverse().join('.')}</span>}</span>
                    {p.amount_orig && <span className="muted">{amt(p.amount_orig, p.currency)}</span>}
                    <button className="pill pay-btn" onClick={() => setSheet({ t: 'expense', plan: p })}>to'landi</button>
                  </li>
                ))}
              </ul>
            ) : <p className="muted small">Kelgusi to'lovlarni shu yerga yozing: to'langanda bir bosishda xarajatga o'tadi.</p>}
          </Panel>
        </div>
      </div>
      {sheet?.t === 'types' && <TypesForm space={space} onClose={() => setSheet(null)} />}
      {sheet?.t === 'expense' && <QuickExpense space={space} rate={d?.rate} plan={sheet.plan} types={types} limits={limits} spentBy={spentBy} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); reload(); }} />}
      {sheet?.t === 'income' && <MoneyForm space={space} kind="income" onClose={() => setSheet(null)} onSaved={() => { setSheet(null); reload(); }} />}
      {sheet?.t === 'transfer' && <TransferForm finance={space} projects={others} dir={sheet.dir} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); reload(); }} />}
      {sheet?.t === 'opening' && <OpeningForm space={space} onClose={() => { setSheet(null); load(); }} />}
      {sheet?.t === 'debt' && <DebtForm space={space} rate={d?.rate} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); reload(); }} />}
      {sheet?.t === 'debtMove' && <DebtMove space={space} debt={sheet.debt} rate={d?.rate} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); reload(); }} />}
      {sheet?.t === 'plan' && <PlanForm space={space} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); load(); }} />}
    </>
  );
}

/** Tez xarajat: summa va tur. Valyuta va naqd/naqdsiz oxirgi tanlovdan olinadi. */
function QuickExpense({ space, rate, plan, types, limits, spentBy, onClose, onSaved }) {
  const last = lastPick();
  const [f, setF] = useState({
    amount: plan?.amount_orig ? String(Number(plan.amount_orig)) : '', category: plan?.category || '', note: plan?.title || '', day: localToday(),
    currency: plan?.currency || last.currency || 'uzs', method: last.method || 'cash', rate: rate ? String(rate) : '',
  });
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    setError('');
    try {
      await api('money', { method: 'POST', body: { space_id: space.id, kind: 'expense', amount: f.amount, currency: f.currency, method: f.method, rate: f.currency === 'uzs' ? f.rate : undefined, category: f.category || 'Boshqa', note: f.note, day: f.day } });
      if (plan) await api(`planned/${plan.id}`, { method: 'PATCH', body: { done: true } });
      localStorage.setItem(LAST_KEY, JSON.stringify({ currency: f.currency, method: f.method }));
      haptic();
      onSaved();
    } catch (err) { setError(err.message); }
  }
  const needRate = f.currency === 'uzs' && !rate;
  return (
    <Sheet title={plan ? `To'landi: ${plan.title}` : 'Xarajat'} onClose={onClose}>
      <form onSubmit={save}>
        <label className="field"><span>Summa ({f.currency === 'uzs' ? "so'm" : '$'})</span><input className="big-input" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/\s/g, '') })} required autoFocus /></label>
        <div className="chips">
          {types.map((c) => <button type="button" key={c} className={`chip ${f.category === c ? 'on' : ''}`} onClick={() => setF({ ...f, category: f.category === c ? '' : c })}>{c}</button>)}
        </div>
        {limits[f.category] && (() => {
          const now = Number(f.amount) > 0 ? Number(f.amount) * (f.currency === 'usd' ? Number(f.rate || rate || 0) : 1) : 0;
          const leftNow = limits[f.category] - (spentBy[f.category] || 0);
          const after = leftNow - now;
          return (
            <p className={`small lim-left ${limitTone(limits[f.category] - after, limits[f.category])}`}>
              {f.category}: bu oy {leftNow >= 0 ? `${som(leftNow)} qoldi` : `limitdan ${som(-leftNow)} oshgan`}{now > 0 ? ` · shu bilan ${after >= 0 ? `${som(after)} qoladi` : `${som(-after)} oshadi`}` : ''}
            </p>
          );
        })()}
        <div className="row gap amount-segs">
          <div className="seg" role="group" aria-label="Valyuta">
            {[['uzs', "so'm"], ['usd', '$']].map(([k, l]) => <button type="button" key={k} className={f.currency === k ? 'on' : ''} onClick={() => setF({ ...f, currency: k })}>{l}</button>)}
          </div>
          <div className="seg" role="group" aria-label="Usul">
            {[['cash', 'Naqd'], ['bank', 'Karta']].map(([k, l]) => <button type="button" key={k} className={f.method === k ? 'on' : ''} onClick={() => setF({ ...f, method: k })}>{l}</button>)}
          </div>
          {!more && <button type="button" className="link-btn small" onClick={() => setMore(true)}>izoh, sana ▾</button>}
        </div>
        {(needRate || (more && f.currency === 'uzs')) && <label className="field"><span>Kurs: 1 $ = … so'm</span><input inputMode="decimal" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value.replace(/\s/g, '') })} required /></label>}
        {more && (
          <div className="field-row">
            <label className="field"><span>Izoh</span><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={300} /></label>
            <label className="field"><span>Sana</span><input type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} /></label>
          </div>
        )}
        {error && <p className="error">{error}</p>}
        <button className="btn wide">Saqlash</button>
      </form>
    </Sheet>
  );
}

/** Xarajat turlari: qo'shish, nomini o'zgartirish, olib tashlash va oylik limit (ixtiyoriy). Eski yozuvlar o'z turini saqlaydi. */
function TypesForm({ space, onClose }) {
  const lim = expLimits(space);
  const [rows, setRows] = useState(expTypes(space).map((name) => ({ name, limit: lim[name] ? String(lim[name]) : '' })));
  const set = (i, k, val) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: val } : r)));
  async function save(e) {
    e.preventDefault();
    const clean = rows.map((r) => ({ name: r.name.trim().replace(/[:;]/g, ' '), limit: Number(String(r.limit).replace(/\s/g, '')) || 0 })).filter((r) => r.name);
    const names = [...new Set(clean.map((r) => r.name))];
    await saveSetting(space, {
      exp_types: names.join(';') || null,
      limits: clean.filter((r) => r.limit > 0).map((r) => `${r.name}:${r.limit}`).join(';') || null,
    });
    onClose();
  }
  return (
    <Sheet title="Xarajat turlari va oylik limit" onClose={onClose}>
      <form onSubmit={save}>
        <p className="muted small">Limit ixtiyoriy, so'mda. 80% ga yetganda sariq, oshsa qizil bo'ladi. Xarajat yozishni hech qachon to'xtatmaydi.</p>
        {rows.map((r, i) => (
          <div key={i} className="field-row split-row">
            <label className="field"><span>Tur</span><input value={r.name} onChange={(e) => set(i, 'name', e.target.value)} maxLength={40} /></label>
            <label className="field"><span>Oylik limit</span><input inputMode="numeric" value={r.limit} onChange={(e) => set(i, 'limit', e.target.value.replace(/[^\d]/g, ''))} placeholder="yo'q" /></label>
            <button type="button" className="icon-btn small-x" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Olib tashlash">✕</button>
          </div>
        ))}
        <button type="button" className="link-btn small" onClick={() => setRows([...rows, { name: '', limit: '' }])}>+ tur</button>
        <button className="btn wide">Saqlash</button>
      </form>
    </Sheet>
  );
}

function DebtForm({ space, rate, onClose, onSaved }) {
  const last = lastPick();
  const [f, setF] = useState({ person: '', direction: 'owe', amount: '', currency: 'uzs', method: last.method || 'cash', rate: rate ? String(rate) : '', moveCash: true, note: '' });
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    setError('');
    try {
      const { item } = await api('debts', { method: 'POST', body: { space_id: space.id, person: f.person, direction: f.direction, currency: f.currency, start_orig: f.moveCash ? 0 : f.amount, note: f.note } });
      if (f.moveCash) {
        await api('money', { method: 'POST', body: { space_id: space.id, kind: f.direction === 'owe' ? 'debt_in' : 'debt_out', debt_id: item.id, amount: f.amount, method: f.method, rate: f.currency === 'uzs' ? f.rate : undefined, note: f.person } });
      }
      onSaved();
    } catch (err) { setError(err.message); }
  }
  return (
    <Sheet title="Yangi qarz" onClose={onClose}>
      <form onSubmit={save}>
        <div className="seg wide-seg" role="tablist">
          {[['owe', 'Men qarz oldim'], ['lent', 'Men qarz berdim']].map(([k, l]) => <button type="button" key={k} className={f.direction === k ? 'on' : ''} onClick={() => setF({ ...f, direction: k })}>{l}</button>)}
        </div>
        <label className="field"><span>{f.direction === 'owe' ? 'Kimdan (bank, odam)' : 'Kimga'}</span><input value={f.person} onChange={(e) => setF({ ...f, person: e.target.value })} required maxLength={120} autoFocus /></label>
        <AmountFields f={f} setF={setF} rate={rate} label="Qarz summasi" />
        <label className="check-line"><input type="checkbox" checked={f.moveCash} onChange={(e) => setF({ ...f, moveCash: e.target.checked })} /> Pul hozir {f.direction === 'owe' ? 'kassaga kirdi' : 'kassadan chiqdi'}</label>
        <p className="muted small">{f.moveCash ? "Kassa o'zgaradi, lekin kirim yoki xarajat hisoblanmaydi." : "Eski qarz: kassaga tegmaydi, faqat qoldig'i yoziladi."}</p>
        {error && <p className="error">{error}</p>}
        <button className="btn wide">Saqlash</button>
      </form>
    </Sheet>
  );
}

function DebtMove({ space, debt, rate, onClose, onSaved }) {
  const owe = debt.direction === 'owe';
  const left = debtLeft(debt);
  const [kind, setKind] = useState(owe ? 'debt_out' : 'debt_in');
  const [f, setF] = useState({ amount: String(left), method: lastPick().method || 'cash', rate: rate ? String(rate) : '' });
  const [error, setError] = useState('');
  const repay = owe ? kind === 'debt_out' : kind === 'debt_in';
  async function save(e) {
    e.preventDefault();
    setError('');
    try {
      await api('money', { method: 'POST', body: { space_id: space.id, kind, debt_id: debt.id, amount: f.amount, method: f.method, rate: debt.currency === 'uzs' ? f.rate : undefined, note: debt.person } });
      onSaved();
    } catch (err) { setError(err.message); }
  }
  async function remove() {
    if (!(await confirmAction("Qarz ro'yxatdan olib tashlansinmi? Kassadagi yozuvlar qoladi."))) return;
    await api(`debts/${debt.id}`, { method: 'DELETE' });
    onSaved();
  }
  return (
    <Sheet title={`${debt.person}: ${amt(left, debt.currency)} qoldi`} onClose={onClose}>
      <form onSubmit={save}>
        <div className="seg wide-seg" role="tablist">
          {(owe ? [['debt_out', 'Qaytardim'], ['debt_in', 'Yana oldim']] : [['debt_in', 'Qaytarib berdi'], ['debt_out', 'Yana berdim']]).map(([k, l]) => (
            <button type="button" key={k} className={kind === k ? 'on' : ''} onClick={() => { setKind(k); setF({ ...f, amount: (owe ? k === 'debt_out' : k === 'debt_in') ? String(left) : '' }); }}>{l}</button>
          ))}
        </div>
        <div className="field-row">
          <label className="field"><span>Summa ({debt.currency === 'uzs' ? "so'm" : '$'})</span><input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/\s/g, '') })} required autoFocus /></label>
          {debt.currency === 'uzs' && <label className="field"><span>Kurs: 1 $ = … so'm</span><input inputMode="decimal" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value.replace(/\s/g, '') })} required /></label>}
        </div>
        <div className="seg" role="group" aria-label="Usul">
          {[['cash', 'Naqd'], ['bank', 'Karta']].map(([k, l]) => <button type="button" key={k} className={f.method === k ? 'on' : ''} onClick={() => setF({ ...f, method: k })}>{l}</button>)}
        </div>
        <p className="muted small">{repay ? "Qarz qoldig'i kamayadi." : "Qarz qoldig'i oshadi."} Kirim yoki xarajat hisoblanmaydi.</p>
        {error && <p className="error">{error}</p>}
        <button className="btn wide">Saqlash</button>
        <button type="button" className="link-btn small danger" onClick={remove}>Qarzni o'chirish</button>
      </form>
    </Sheet>
  );
}

function PlanForm({ space, onClose, onSaved }) {
  const types = expTypes(space);
  const [f, setF] = useState({ title: '', amount_orig: '', currency: 'uzs', due_day: '', category: '' });
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    setError('');
    try {
      await api('planned', { method: 'POST', body: { space_id: space.id, ...f } });
      onSaved();
    } catch (err) { setError(err.message); }
  }
  return (
    <Sheet title="To'lanishi kerak" onClose={onClose}>
      <form onSubmit={save}>
        <label className="field"><span>Nima uchun</span><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required maxLength={160} autoFocus placeholder="Masalan: haydovchilik guvohnomasi" /></label>
        <div className="field-row">
          <label className="field"><span>Summa (ixtiyoriy)</span><input inputMode="decimal" value={f.amount_orig} onChange={(e) => setF({ ...f, amount_orig: e.target.value.replace(/\s/g, '') })} /></label>
          <label className="field"><span>Qachongacha</span><input type="date" value={f.due_day} onChange={(e) => setF({ ...f, due_day: e.target.value })} /></label>
        </div>
        <div className="seg" role="group" aria-label="Valyuta">
          {[['uzs', "so'm"], ['usd', '$']].map(([k, l]) => <button type="button" key={k} className={f.currency === k ? 'on' : ''} onClick={() => setF({ ...f, currency: k })}>{l}</button>)}
        </div>
        <div className="chips">
          {types.map((c) => <button type="button" key={c} className={`chip ${f.category === c ? 'on' : ''}`} onClick={() => setF({ ...f, category: f.category === c ? '' : c })}>{c}</button>)}
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn wide">Saqlash</button>
      </form>
    </Sheet>
  );
}

function TransferForm({ finance, projects, dir, onClose, onSaved }) {
  const last = lastPick();
  const [f, setF] = useState({ project: String(projects[0]?.id || ''), amount: '', note: '', day: localToday(), currency: last.currency || 'uzs', method: 'bank', rate: '' });
  const [rate, setRate] = useState('');
  useEffect(() => { api('money?month=' + localToday().slice(0, 7)).then((d) => { if (d.rate) { setRate(String(d.rate)); setF((x) => (x.rate ? x : { ...x, rate: String(d.rate) })); } }).catch(() => {}); }, []);
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    setError('');
    const pid = Number(f.project);
    try {
      await api('money/transfer', { method: 'POST', body: { from_space_id: dir === 'out' ? finance.id : pid, to_space_id: dir === 'out' ? pid : finance.id, amount: f.amount, currency: f.currency, method: f.method, rate: f.currency === 'uzs' ? f.rate : undefined, note: f.note, day: f.day } });
      onSaved();
    } catch (err) { setError(err.message); }
  }
  return (
    <Sheet title={dir === 'out' ? "Loyihaga o'tkazish" : 'Loyihadan olish (dividend)'} onClose={onClose}>
      <form onSubmit={save}>
        <div className="chips">
          {projects.map((p) => <button type="button" key={p.id} className={`chip ${f.project === String(p.id) ? 'on' : ''}`} onClick={() => setF({ ...f, project: String(p.id) })}>{p.name}</button>)}
        </div>
        <AmountFields f={f} setF={setF} rate={rate} />
        <label className="field"><span>Sana</span><input type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} /></label>
        <label className="field"><span>Nima uchun</span><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={dir === 'out' ? 'Masalan: reklama boshlash uchun' : 'Masalan: dekabr foydasi'} maxLength={300} /></label>
        <p className="muted small">{dir === 'out' ? "Finance'da chiqim, loyihada kirim bo'lib yoziladi." : "Loyihada chiqim, Finance'da kirim bo'lib yoziladi."} Loyiha foydasiga ta'sir qilmaydi.</p>
        {error && <p className="error">{error}</p>}
        <button className="btn wide">O'tkazish</button>
      </form>
    </Sheet>
  );
}

function OpeningForm({ space, onClose }) {
  const cur = space.settings?.currency || 'uzs';
  const [c, setC] = useState(cur);
  const [v, setV] = useState(cur === 'uzs' ? (space.settings?.opening_uzs ?? '') : (space.settings?.opening_balance ?? ''));
  async function save(e) {
    e.preventDefault();
    const val = v === '' ? null : Number(String(v).replace(/\s/g, ''));
    await saveSetting(space, c === 'uzs' ? { currency: 'uzs', opening_uzs: val, opening_balance: null } : { currency: 'usd', opening_balance: val, opening_uzs: null });
    onClose();
  }
  return (
    <Sheet title="Qoldiq va valyuta" onClose={onClose}>
      <form onSubmit={save}>
        <div className="seg" role="group" aria-label="Ko'rsatish valyutasi">
          {[['uzs', "So'mda ko'rsatish"], ['usd', 'Dollarda']].map(([k, l]) => <button type="button" key={k} className={c === k ? 'on' : ''} onClick={() => setC(k)}>{l}</button>)}
        </div>
        <label className="field"><span>Yozuvlardan oldin qo'lingizda qancha pul bor edi ({c === 'uzs' ? "so'm" : '$'})</span><input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} /></label>
        <p className="muted small">Qoldiq o'zi keyingi oyga o'tadi: boshlang'ich qoldiq + barcha kirimlar − barcha chiqimlar. Dollardagi yozuvlar so'mga oxirgi kurs bilan aylantiriladi.</p>
        <button className="btn wide">Saqlash</button>
      </form>
    </Sheet>
  );
}
