import { Fragment, useCallback, useEffect, useState } from 'react';
import { api, haptic, confirmAction } from '../../api.js';
import { localToday, addDaysLocal, shortDate, isoDay } from '../../format.js';
import { useSpaces, money, som, usd, num, suffix, changed, METHOD_LABEL } from '../../spaces.js';
import { MoneyForm, AmountFields, monthShort, PERSONAL_EXPENSE } from '../../components/ui.jsx';
import { IconMoney, entryIcon } from '../../icons.jsx';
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
/** Hisobdagi yoki yozuvdagi asl summa: dollar so'mga aylantirilmaydi. */
const amtExact = (v, currency) => (currency === 'uzs' ? som(v).replace('-', '\u2212') : usd(v));

export default function Finance({ space }) {
  const spaces = useSpaces() || [];
  const [d, setD] = useState(null);
  const [debts, setDebts] = useState([]);
  const [planned, setPlanned] = useState([]);
  const [expected, setExpected] = useState([]);
  const [projects, setProjects] = useState(null);
  const [sheet, setSheet] = useState(null);
  const load = useCallback(() => {
    api(`money?space_id=${space.id}`).then(setD).catch(() => setD({ entries: [], summary: {} }));
    api(`debts?space_id=${space.id}`).then((r) => setDebts(r.debts)).catch(() => setDebts([]));
    api(`planned?space_id=${space.id}`).then((r) => setPlanned(r.planned)).catch(() => setPlanned([]));
    api(`planned?space_id=${space.id}&direction=in`).then((r) => setExpected(r.planned)).catch(() => setExpected([]));
    api('money/projects').then((r) => setProjects(r.projects)).catch(() => setProjects([]));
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
  // To'lovlar ko'rinish valyutasida: so'mda dollar to'lov, dollarda so'm to'lov oxirgi kurs bilan
  const rate = Number(d?.rate) || 0;
  const plannedIn = (p) => (Number(p.amount_orig) || 0) * (u ? (p.currency === 'usd' ? rate : 1) : p.currency === 'usd' ? 1 : rate ? 1 / rate : 0);
  const plannedSum = planned.reduce((a, p) => a + plannedIn(p), 0);
  const expectedSum = expected.reduce((a, p) => a + plannedIn(p), 0);
  const forecast = v.balance - plannedSum + expectedSum;
  const jump = (sel) => document.querySelector(sel)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const afterPay = v.balance - plannedSum;
  const hasOpening = space.settings?.opening_uzs != null || space.settings?.opening_balance != null;
  const free = u && hasOpening && limited.length ? v.balance - plannedSum - limitLeft : null;

  const month = localToday().slice(0, 7);
  const flow = inc + v.expense;
  const opening = Number(u ? space.settings?.opening_uzs : space.settings?.opening_balance) || 0;

  return (
    <div className="wallet">
      <header className="wallet-head"><h1>{space.name}</h1><span className="muted small">shaxsiy hamyon</span></header>
      <section className="card w-key">
        <div className="w-kpis">
          <div className="w-kpi bal">
            <p className="w-kpi-name">Hozirgi balans<button className="w-dots" onClick={() => setSheet({ t: 'opening' })} aria-label="Qoldiq va valyuta sozlamasi" title="Qoldiq va valyuta">⋮</button></p>
            <p className={`w-sum ${d && v.balance < 0 ? 'neg' : ''}`}>{d ? <Sum v={v.balance} uzs={!!u} /> : '—'}</p>
            <p className="muted small">{monthShort(month)} natijasi {short(inc - out, { sign: true })}</p>
          </div>
          <button className="w-kpi" onClick={() => jump('.w-planned')}>
            <p className="w-kpi-name">Kutilayotgan chiqim</p>
            <p className="w-sum"><Sum v={plannedSum} uzs={!!u} /></p>
            <DueHint list={planned} valueOf={plannedIn} fmt={fmt} none="to'lov yo'q" />
          </button>
          <button className="w-kpi" onClick={() => jump('.w-expected')}>
            <p className="w-kpi-name">Kutilayotgan kirim</p>
            <p className={`w-sum ${expectedSum > 0 ? 'pos' : ''}`}><Sum v={expectedSum} uzs={!!u} /></p>
            <DueHint list={expected} valueOf={plannedIn} fmt={fmt} none="hali yozilmagan" />
          </button>
          <div className="w-kpi">
            <p className="w-kpi-name">Prognoz</p>
            <p className={`w-sum ${d && forecast < 0 ? 'neg' : ''}`}>{d ? <Sum v={forecast} uzs={!!u} /> : '—'}</p>
            <p className="muted small">balans − chiqim + kirim</p>
          </div>
        </div>
        <div className="w-actions">
          {[['in', 'Kirim', { t: 'income' }], ['out', 'Loyihaga', { t: 'transfer', dir: 'out' }], ['swap', 'Loyihadan', { t: 'transfer', dir: 'in' }], ['debt', 'Qarz', { t: 'debt' }]].map(([icon, label, to]) => (
            <button key={label} onClick={() => setSheet(to)}><span><IconMoney name={icon} /></span>{label}</button>
          ))}
          <button className="go" onClick={() => setSheet({ t: 'expense' })}><span><IconMoney name="minus" /></span>Xarajat</button>
        </div>
      </section>
      <div className="wallet-grid">
        <div className="wallet-col">
          <PlannedCard cls="w-planned" title="Kutilayotgan chiqim" add="+ to'lov" done="To'landi" unit="to'lov" kind="expense"
            empty="Kelgusi to'lovlarni shu yerga yozing: to'langanda bir bosishda xarajatga o'tadi."
            list={planned} valueOf={plannedIn} fmt={fmt}
            after={d && plannedSum > 0 && (afterPay < 0 ? <span className="neg">qoldiqdan {fmt(-afterPay)} yetmaydi</span> : `hammasi to'langach ${fmt(afterPay)} qoladi`)}
            onEdit={(plan) => setSheet({ t: 'plan', dir: 'out', plan })} onDone={(plan) => setSheet({ t: 'expense', plan })} />
          <PlannedCard cls="w-expected" title="Kutilayotgan kirim" add="+ kirim" done="Keldi" unit="kirim" kind="income"
            empty="Sizga kelishi kerak bo'lgan pulni yozing: kimdan, qancha, qachon. Kelganda bir bosishda kirimga o'tadi."
            list={expected} valueOf={plannedIn} fmt={fmt}
            onEdit={(plan) => setSheet({ t: 'plan', dir: 'in', plan })} onDone={(plan) => setSheet({ t: 'receive', plan })} />
          <section className="card w-debts">
            <div className="w-top"><h2>Qarzlar</h2><button className="link-btn" onClick={() => setSheet({ t: 'debt' })}>+ qarz</button></div>
            {openDebts.length ? (
              <ul className="w-rows">
                {openDebts.map((x) => (
                  <li key={x.id}>
                    <button className="w-row" onClick={() => setSheet({ t: 'debtMove', debt: x })}>
                      <span className="w-ico"><IconMoney name={x.direction === 'owe' ? 'out' : 'in'} /></span>
                      <span className="w-row-main"><b>{x.person}</b><small>{x.direction === 'owe' ? 'men qarzdorman' : 'menga qaytaradi'}</small></span>
                      <span className={`w-row-sum ${x.direction === 'owe' ? 'neg' : ''}`}>{amt(debtLeft(x), x.currency)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="muted small">Ochiq qarz yo'q. Qarz olish va qaytarish kirim/xarajatga qo'shilmaydi.</p>}
            {closedDebts > 0 && <p className="muted small">Yopilgan: {closedDebts}</p>}
          </section>
        </div>
        <div className="wallet-col">
          <CashCards cash={d?.cash} opening={opening ? fmt(opening) : ''} />
          <section className="card w-flow">
            <div className="w-top"><h2>Kirim va xarajat</h2><span className="muted small">{monthShort(month)}</span></div>
            <div className="w-flowbar" aria-hidden="true">
              {inc > 0 && <i className="in" style={{ flexGrow: inc / flow }} />}
              {v.expense > 0 && <i className="out" style={{ flexGrow: v.expense / flow }} />}
            </div>
            <div className="w-pair">
              <div><b className="pos">{short(inc, { sign: true })}</b><span>Kirim</span></div>
              <div><b>{short(-v.expense)}</b><span>Xarajat</span></div>
            </div>
            {v.transfer_in > 0 && <div className="w-line"><span>Kirimning loyihalardan kelgani</span><b>{fmt(v.transfer_in)}</b></div>}
            {v.transfer_out > 0 && <div className="w-line"><span>Loyihalarga o'tkazilgan</span><b>{fmt(v.transfer_out)}</b></div>}
            {free !== null
              ? <div className="w-line"><span>Erkin pul<small>qoldiq − to'lovlar − limit qoldig'i</small></span><b className={free < 0 ? 'neg' : ''}>{fmt(free)}</b></div>
              : <div className="w-line"><span>Oy natijasi</span><b className={inc - out < 0 ? 'neg' : ''}>{fmt(inc - out, { sign: true })}</b></div>}
          </section>
          <section className="card w-limits">
            <div className="w-top"><h2>Bu oy pul nimaga ketdi</h2><button className="link-btn" onClick={() => setSheet({ t: 'types' })}>limitlar</button></div>
            <p className="w-sum lg"><Sum v={v.expense} uzs={!!u} /></p>
            {limited.length > 0 && <p className="muted small w-under">limitlardan {fmt(limitLeft)} qoldi</p>}
            {rows.length ? (
              <ul className="w-cats">
                {rows.map((c) => {
                  const tone = c.limit ? limitTone(c.amount, c.limit) : '';
                  return (
                    <li key={c.category} className={tone}>
                      <div><span>{c.category} <small>{c.n} ta</small></span><b>{fmt(c.amount)}</b></div>
                      <Segments share={c.amount / (c.limit || catMax)} plain={!c.limit} />
                      {c.limit && <small className={`lim-left ${tone}`}>{c.amount > c.limit ? `limitdan ${fmt(c.amount - c.limit)} oshdi` : `${fmt(c.limit)} dan ${fmt(c.limit - c.amount)} qoldi`}</small>}
                    </li>
                  );
                })}
              </ul>
            ) : <p className="muted small">Bu oy xarajat yozilmagan. "Xarajat" tugmasi bilan summa va turini yozing.</p>}
            {!u && Object.keys(expLimits(space)).length > 0 && <p className="muted small">Limitlar so'mda: ko'rish uchun qoldiq sozlamasida so'mni tanlang.</p>}
          </section>
        </div>
        <div className="wallet-col last">
          <ProjectsCard projects={projects} uzs={!!u} month={month} fmt={fmt} short={short} />
          <Transactions entries={d?.entries} onEdit={(entry) => setSheet({ t: 'entry', entry })} />
        </div>
      </div>
      {sheet?.t === 'types' && <TypesForm space={space} onClose={() => setSheet(null)} />}
      {sheet?.t === 'expense' && <QuickExpense space={space} rate={d?.rate} plan={sheet.plan} types={types} limits={limits} spentBy={spentBy} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); reload(); }} />}
      {sheet?.t === 'income' && <MoneyForm space={space} kind="income" onClose={() => setSheet(null)} onSaved={() => { setSheet(null); reload(); }} />}
      {sheet?.t === 'transfer' && <TransferForm finance={space} projects={others} dir={sheet.dir} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); reload(); }} />}
      {sheet?.t === 'opening' && <OpeningForm space={space} onClose={() => { setSheet(null); load(); }} />}
      {sheet?.t === 'debt' && <DebtForm space={space} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); reload(); }} />}
      {sheet?.t === 'debtMove' && <DebtMove space={space} debt={sheet.debt} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); reload(); }} />}
      {sheet?.t === 'receive' && <ReceiveForm space={space} plan={sheet.plan} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); reload(); }} />}
      {sheet?.t === 'entry' && <EntryForm entry={sheet.entry} expenseTypes={types} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); reload(); }} />}
      {sheet?.t === 'plan' && <PlanForm space={space} dir={sheet.dir} plan={sheet.plan} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); load(); }} />}
    </div>
  );
}

/** Rejadagi pul: to'lanishi kerak yoki kutilayotgan. Jami, muddat guruhlari va har biri bo'yicha bir bosishli amal. */
function PlannedCard({ cls, title, add, done, unit, kind, empty, list, valueOf, after, fmt, onEdit, onDone }) {
  const noAmount = list.filter((p) => !p.amount_orig).length;
  return (
    <section className={`card ${cls}`}>
      <div className="w-top"><h2>{title}</h2><button className="link-btn" onClick={() => onEdit(null)}>{add}</button></div>
      {!list.length ? <p className="muted small">{empty}</p> : (
        <>
          <p className="muted small">{list.length} ta {unit}{noAmount > 0 && `, ${noAmount} tasida summa yo'q`}{after && <> · {after}</>}</p>
          <div className="w-due">
            {dueBuckets(list).map((b) => (
              <div key={b.label} className="w-line"><span className={b.late ? 'neg' : ''}>{b.label} <small>{b.list.length} ta</small></span><b className={b.late ? 'neg' : ''}>{fmt(b.list.reduce((a, p) => a + valueOf(p), 0))}</b></div>
            ))}
          </div>
          <ul className="w-tiles">
            {list.map((p) => (
              <li key={p.id}>
                <div className="w-tile-top">
                  <span className="w-ico"><IconMoney name={entryIcon({ kind, category: p.category })} /></span>
                  <button className="w-tile-edit" onClick={() => onEdit(p)} aria-label={`Tahrirlash: ${p.title}`} title="Tahrirlash">✎</button>
                </div>
                <span className="w-tile-name">{p.title}</span>
                <b>{p.amount_orig ? amt(p.amount_orig, p.currency) : 'summa yo\u2018q'}</b>
                <DueLabel day={p.due_day} />
                <button className="w-pay" onClick={() => onDone(p)}>{done}</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** Asosiy raqam ostidagi izoh: muddati o'tgani bo'lsa o'sha, bo'lmasa eng yaqin sana. */
function DueHint({ list, valueOf, fmt, none }) {
  const today = localToday();
  const late = list.filter((p) => p.due_day && isoDay(p.due_day) < today);
  if (late.length) return <p className="small neg">{fmt(late.reduce((a, p) => a + valueOf(p), 0))} muddati o'tgan</p>;
  const next = list.map((p) => p.due_day && isoDay(p.due_day)).filter(Boolean).sort()[0];
  return <p className="muted small">{next ? `eng yaqini: ${dayLabel(next).toLowerCase()}` : list.length ? 'sana belgilanmagan' : none}</p>;
}

/** To'lovlar muddat bo'yicha: o'tib ketgan, 7 kun, 30 kun, keyinroq, muddatsiz. Bo'sh guruh ko'rsatilmaydi. */
function dueBuckets(planned) {
  const today = localToday();
  const week = addDaysLocal(today, 7), month = addDaysLocal(today, 30);
  const out = [
    { label: "Muddati o'tgan", late: true, list: [] }, { label: '7 kun ichida', list: [] }, { label: '8–30 kun ichida', list: [] },
    { label: '30 kundan keyin', list: [] }, { label: 'Muddatsiz', list: [] },
  ];
  for (const p of planned) {
    const day = p.due_day && isoDay(p.due_day);
    out[!day ? 4 : day < today ? 0 : day <= week ? 1 : day <= month ? 2 : 3].list.push(p);
  }
  return out.filter((b) => b.list.length);
}

function DueLabel({ day }) {
  if (!day) return <span className="muted small">muddatsiz</span>;
  const late = Math.round((new Date(localToday() + 'T12:00:00Z') - new Date(isoDay(day) + 'T12:00:00Z')) / 86400000);
  return <span className={`small ${late > 0 ? 'neg' : 'muted'}`}>{late > 1 ? `${shortDate(isoDay(day))} · ${late} kun o'tdi` : dayLabel(day)}</span>;
}

/** Loyihalar puli: shaxsiy qoldiqqa qo'shilmaydi. Foyda = tushum − xarajat, o'tkazma va dividend kirmaydi. */
function ProjectsCard({ projects, uzs, month, fmt, short }) {
  const rows = (projects || []).map((p) => ({ ...p, m: (uzs && p.uzs) || p.usd }));
  const sum = (pick) => rows.reduce((a, p) => a + pick(p.m), 0);
  const late = sum((m) => m.late.amount), due = sum((m) => m.due.amount);
  return (
    <section className="card w-projects">
      <div className="w-top"><h2>Loyihalar</h2><span className="muted small">{monthShort(month)}</span></div>
      {projects === null ? <p className="muted small">Yuklanmoqda…</p> : !rows.length ? <p className="muted small">Loyihalarni yuklab bo'lmadi yoki faol loyiha yo'q.</p> : (
        <>
          <p className={`w-sum lg ${sum((m) => m.profit) < 0 ? 'neg' : ''}`}><Sum v={sum((m) => m.profit)} uzs={uzs} /></p>
          <p className="muted small w-under">bu oy jami foyda, shaxsiy qoldiqqa kirmaydi</p>
          <div className="w-due">
            <div className="w-line"><span>Loyihalar hisobida</span><b className={sum((m) => m.balance) < 0 ? 'neg' : ''}>{fmt(sum((m) => m.balance))}</b></div>
            {due > 0 && <div className="w-line"><span>Mijozlar to'laydi</span><b>{fmt(due)}</b></div>}
            {late > 0 && <div className="w-line"><span className="neg">Mijozlar kechiktirgan</span><b className="neg">{fmt(late)}</b></div>}
          </div>
          <ul className="w-rows">
            {rows.map(({ m, ...p }) => (
              <li key={p.id}>
                <a className="w-row w-project" href={`#/s/${p.key}`}>
                  <span className="w-ico" style={{ background: p.color }}>{p.icon}</span>
                  <span className="w-row-main">
                    <span className="w-project-top"><b>{p.name}</b><span className={`w-row-sum ${m.profit > 0 ? 'pos' : m.profit < 0 ? 'neg' : ''}`}>{fmt(m.profit, { sign: true })}</span></span>
                    <small>{m.income || m.expense ? `tushum ${short(m.income)} · xarajat ${short(m.expense)}` : "bu oy pul yozuvi yo'q"}</small>
                    <small>hisobida {short(m.balance)}</small>
                    {m.due.amount > 0 && <small>kutilmoqda {short(m.due.amount)} · {shortDate(m.due.by)}gacha</small>}
                    {m.late.amount > 0 && <small className="neg">kechikkan {short(m.late.amount)} · {m.late.n} ta mijoz</small>}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** Katta summa: raqam yirik, valyuta belgisi kichik va xira. */
function Sum({ v, uzs }) {
  const n = `${v < 0 ? '\u2212' : ''}${num(Math.abs(v))}`;
  return uzs ? <>{n} <small>so'm</small></> : <><small>$</small>{n}</>;
}

/** 10 bo'lakli chiziq: limit bo'lsa limitdan, bo'lmasa eng katta turga nisbatan ulush. */
function Segments({ share, plain }) {
  const full = Math.min(1, share) * 10;
  return <div className={`w-segs ${plain ? 'plain' : ''}`} aria-hidden="true">{Array.from({ length: 10 }, (_, i) => <i key={i} style={{ '--p': `${Math.round(Math.max(0, Math.min(1, full - i)) * 100)}%` }} />)}</div>;
}

function dayLabel(iso) {
  const day = isoDay(iso);
  const today = localToday();
  if (day === today) return 'Bugun';
  if (day === addDaysLocal(today, -1)) return 'Kecha';
  if (day === addDaysLocal(today, 1)) return 'Ertaga';
  return shortDate(day);
}

const accountName = (c) => `${c.method === 'cash' ? 'Naqd' : 'Karta'} ${c.currency === 'uzs' ? "so'm" : 'dollar'}`;

/** Kassa karta ko'rinishida: tanlangan hisob oldinda, qolganlari pastda ro'yxatda. */
function CashCards({ cash, opening }) {
  const [i, setI] = useState(0);
  if (!cash?.length) return <section className="card w-cash"><div className="w-top"><h2>Hisoblar</h2></div><p className="muted small">Hali pul yozuvi yo'q.</p></section>;
  const at = Math.min(i, cash.length - 1);
  const c = cash[at];
  const go = (k) => { setI((at + k + cash.length) % cash.length); haptic(); };
  const tone = (x) => `t-${x.currency}-${x.method}`;
  return (
    <section className="card w-cash">
      <div className="w-deck">
        {cash.length > 1 && <div className={`w-plastic back ${tone(cash[(at + 1) % cash.length])}`} aria-hidden="true" />}
        <div key={at} className={`w-plastic ${tone(c)}`} aria-hidden="true">
          <div className="w-plastic-top"><b>Life OS</b>{c.method === 'bank' && <svg width="34" height="26" viewBox="0 0 34 26" fill="none" stroke="currentColor"><rect x=".5" y=".5" width="33" height="25" rx="5" /><path d="M12 .5v25M22 .5v25M0 9h12M0 17h12M22 9h12M22 17h12" /></svg>}</div>
          <div><span>Hisob</span><b>{c.method === 'cash' ? 'Naqd pul' : 'Karta'}</b><span>Valyuta</span><b>{c.currency === 'uzs' ? "So'm" : 'Dollar'}</b></div>
        </div>
      </div>
      <div className="w-cash-now">
        <div><p className="muted small">{accountName(c)}</p><p className={`w-sum lg ${c.balance < 0 ? 'neg' : ''}`}><Sum v={c.balance} uzs={c.currency === 'uzs'} /></p></div>
        {cash.length > 1 && <div className="w-arrows"><button onClick={() => go(-1)} aria-label="Oldingi hisob">‹</button><button onClick={() => go(1)} aria-label="Keyingi hisob">›</button></div>}
      </div>
      {cash.length > 1 && (
        <ul className="w-accounts">
          {cash.map((x, k) => k !== at && (
            <li key={accountName(x)}><button onClick={() => { setI(k); haptic(); }}><i className={tone(x)} />{accountName(x)}<b className={x.balance < 0 ? 'neg' : ''}>{amtExact(x.balance, x.currency)}</b></button></li>
          ))}
        </ul>
      )}
      {opening && <p className="muted small">Boshlang'ich qoldiq ({opening}) hisoblarga bo'linmagan.</p>}
    </section>
  );
}

const PLUS = ['income', 'transfer_in', 'debt_in'];
const KIND_TITLE = { income: 'Kirim', expense: 'Xarajat', transfer_in: "O'tkazma", transfer_out: "O'tkazma", debt_in: 'Qarz: pul keldi', debt_out: 'Qarz: pul ketdi' };
const PAGE = 9;

/** Bu oyning yozuvlari: kunlar bo'yicha, kirim/chiqim filtri bilan. */
function Transactions({ entries, onEdit }) {
  const [filter, setFilter] = useState('all');
  const [all, setAll] = useState(false);
  const list = (entries || []).filter((e) => filter === 'all' || PLUS.includes(e.kind) === (filter === 'in'));
  const shown = all ? list : list.slice(0, PAGE);
  return (
    <section className="card w-tx">
      <div className="w-top"><h2>Yozuvlar</h2>{list.length > PAGE && <button className="link-btn" onClick={() => setAll(!all)}>{all ? 'kamroq' : `hammasi (${list.length})`}</button>}</div>
      <div className="w-filter" role="group" aria-label="Yozuvlar filtri">
        {[['all', 'Hammasi'], ['in', 'Kirim'], ['out', 'Chiqim']].map(([k, l]) => <button key={k} className={filter === k ? 'on' : ''} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}
      </div>
      {entries && !list.length && <p className="muted small">Bu oy yozuv yo'q.</p>}
      <ul className="w-rows">
        {shown.map((e, i) => {
          const plus = PLUS.includes(e.kind);
          const peer = e.peer_space_name ? suffix(e.peer_space_name, plus ? 'dan' : 'ga') : '';
          const title = e.note || e.category || KIND_TITLE[e.kind];
          const sub = [peer, e.note && e.category, METHOD_LABEL[e.method] || 'karta', e.currency === 'uzs' && `≈ ${usd(e.amount)}`].filter(Boolean).join(' · ');
          return (
            <Fragment key={e.id}>
              {(i === 0 || isoDay(shown[i - 1].day) !== isoDay(e.day)) && <li className="w-day">{dayLabel(e.day)}</li>}
              <li className="w-row">
                <span className="w-ico"><IconMoney name={entryIcon(e)} /></span>
                <span className="w-row-main"><b>{title}</b><small>{sub}</small></span>
                <span className={`w-row-sum ${plus ? 'pos' : ''}`}>{plus ? '+' : '\u2212'}{amtExact(e.amount_orig ?? e.amount, e.currency)}</span>
                <button className="w-x" onClick={() => onEdit(e)} aria-label={`Tahrirlash: ${title}`} title="Tahrirlash">✎</button>
              </li>
            </Fragment>
          );
        })}
      </ul>
    </section>
  );
}

const INCOME_TYPES = ['Maosh', 'Dividend', 'Boshqa'];

/** Yozuvni tahrirlash yoki o'chirish. O'tkazmada ikkala tomon birga o'zgaradi, qarzda valyuta qarznikicha qoladi. */
function EntryForm({ entry, expenseTypes, onClose, onSaved }) {
  const plain = entry.kind === 'income' || entry.kind === 'expense';
  const transfer = entry.kind.startsWith('transfer');
  const debt = entry.kind.startsWith('debt');
  const [f, setF] = useState({
    kind: entry.kind, amount: String(Number(entry.amount_orig ?? entry.amount)), currency: entry.currency, method: entry.method,
    category: entry.category || '', note: entry.note || '', day: isoDay(entry.day),
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const base = f.kind === 'income' ? INCOME_TYPES : expenseTypes;
  const cats = f.category && !base.includes(f.category) ? [f.category, ...base] : base;
  const run = async (opts) => {
    setError('');
    setBusy(true);
    try {
      await api(`money/${entry.id}`, opts);
      haptic();
      onSaved();
    } catch (err) { setError(err.message); setBusy(false); }
  };
  function save(e) {
    e.preventDefault();
    const { kind, category, currency, ...rest } = f;
    run({ method: 'PATCH', body: { ...rest, ...(plain && { kind, category }), ...(!debt && { currency }) } });
  }
  async function remove() {
    if (await confirmAction(transfer ? "O'tkazma o'chirilsinmi? Loyihadagi yozuvi ham o'chadi." : "Yozuv o'chirilsinmi?")) run({ method: 'DELETE' });
  }
  return (
    <Sheet title={plain ? 'Yozuvni tahrirlash' : transfer ? "O'tkazmani tahrirlash" : 'Qarz yozuvini tahrirlash'} onClose={onClose}>
      <form onSubmit={save}>
        {plain && !entry.client_id && (
          <div className="seg wide-seg" role="group" aria-label="Yozuv turi">
            {[['income', 'Kirim'], ['expense', 'Xarajat']].map(([k, l]) => <button type="button" key={k} className={f.kind === k ? 'on' : ''} onClick={() => f.kind !== k && setF({ ...f, kind: k, category: k === entry.kind ? entry.category || '' : '' })}>{l}</button>)}
          </div>
        )}
        {debt ? (
          <>
            <label className="field"><span>Summa ({f.currency === 'uzs' ? "so'm" : '$'})</span><input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/\s/g, '') })} required autoFocus /></label>
            <div className="seg" role="group" aria-label="Usul">
              {[['cash', 'Naqd'], ['bank', 'Karta']].map(([k, l]) => <button type="button" key={k} className={f.method === k ? 'on' : ''} onClick={() => setF({ ...f, method: k })}>{l}</button>)}
            </div>
          </>
        ) : <AmountFields f={f} setF={setF} />}
        {plain && (
          <div className="chips">
            {cats.map((c) => <button type="button" key={c} className={`chip ${f.category === c ? 'on' : ''}`} onClick={() => setF({ ...f, category: f.category === c ? '' : c })}>{c}</button>)}
          </div>
        )}
        <div className="field-row">
          <label className="field"><span>Izoh</span><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={300} /></label>
          <label className="field"><span>Sana</span><input type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} required /></label>
        </div>
        {transfer && <p className="muted small">{entry.peer_space_name || 'Loyiha'} tomondagi yozuv ham birga o'zgaradi.</p>}
        {debt && <p className="muted small">Qarz qoldig'i ham shunga qarab qayta hisoblanadi.</p>}
        {error && <p className="error">{error}</p>}
        <button className="btn wide" disabled={busy}>Saqlash</button>
        <button type="button" className="link-btn small danger" onClick={remove} disabled={busy}>Yozuvni o'chirish</button>
      </form>
    </Sheet>
  );
}

/** Tez xarajat: summa va tur. Valyuta va naqd/karta oxirgi tanlovdan olinadi. */
function QuickExpense({ space, rate, plan, types, limits, spentBy, onClose, onSaved }) {
  const last = lastPick();
  const [f, setF] = useState({
    amount: plan?.amount_orig ? String(Number(plan.amount_orig)) : '', category: plan?.category || '', note: plan?.title || '', day: localToday(),
    currency: plan?.currency || last.currency || 'uzs', method: last.method || 'cash',
  });
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    setError('');
    try {
      await api('money', { method: 'POST', body: { space_id: space.id, kind: 'expense', amount: f.amount, currency: f.currency, method: f.method, category: f.category || 'Boshqa', note: f.note, day: f.day, planned_id: plan?.id } });
      localStorage.setItem(LAST_KEY, JSON.stringify({ currency: f.currency, method: f.method }));
      haptic();
      onSaved();
    } catch (err) { setError(err.message); }
  }
  return (
    <Sheet title={plan ? `To'landi: ${plan.title}` : 'Xarajat'} onClose={onClose}>
      <form onSubmit={save}>
        <label className="field"><span>Summa ({f.currency === 'uzs' ? "so'm" : '$'})</span><input className="big-input" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/\s/g, '') })} required autoFocus /></label>
        <div className="chips">
          {types.map((c) => <button type="button" key={c} className={`chip ${f.category === c ? 'on' : ''}`} onClick={() => setF({ ...f, category: f.category === c ? '' : c })}>{c}</button>)}
        </div>
        {limits[f.category] && (() => {
          const now = Number(f.amount) > 0 ? Number(f.amount) * (f.currency === 'usd' ? Number(rate || 0) : 1) : 0;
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

function DebtForm({ space, onClose, onSaved }) {
  const last = lastPick();
  const [f, setF] = useState({ person: '', direction: 'owe', amount: '', currency: 'uzs', method: last.method || 'cash', moveCash: true, note: '' });
  const [made, setMade] = useState(null);
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    setError('');
    try {
      // Pul yozuvi saqlanmay qolsa, qayta bosishda qarz ikkinchi marta yaratilmaydi
      const item = made || (await api('debts', { method: 'POST', body: { space_id: space.id, person: f.person, direction: f.direction, currency: f.currency, start_orig: f.moveCash ? 0 : f.amount, note: f.note } })).item;
      setMade(item);
      if (f.moveCash) {
        await api('money', { method: 'POST', body: { space_id: space.id, kind: f.direction === 'owe' ? 'debt_in' : 'debt_out', debt_id: item.id, amount: f.amount, method: f.method, note: f.person } });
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
        <AmountFields f={f} setF={setF} label="Qarz summasi" />
        <label className="check-line"><input type="checkbox" checked={f.moveCash} onChange={(e) => setF({ ...f, moveCash: e.target.checked })} /> Pul hozir {f.direction === 'owe' ? 'kassaga kirdi' : 'kassadan chiqdi'}</label>
        <p className="muted small">{f.moveCash ? "Kassa o'zgaradi, lekin kirim yoki xarajat hisoblanmaydi." : "Eski qarz: kassaga tegmaydi, faqat qoldig'i yoziladi."}</p>
        {error && <p className="error">{error}</p>}
        <button className="btn wide">Saqlash</button>
      </form>
    </Sheet>
  );
}

function DebtMove({ space, debt, onClose, onSaved }) {
  const owe = debt.direction === 'owe';
  const left = debtLeft(debt);
  const [kind, setKind] = useState(owe ? 'debt_out' : 'debt_in');
  const [f, setF] = useState({ amount: String(left), method: lastPick().method || 'cash' });
  const [error, setError] = useState('');
  const repay = owe ? kind === 'debt_out' : kind === 'debt_in';
  async function save(e) {
    e.preventDefault();
    setError('');
    try {
      await api('money', { method: 'POST', body: { space_id: space.id, kind, debt_id: debt.id, amount: f.amount, method: f.method, note: debt.person } });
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
        <label className="field"><span>Summa ({debt.currency === 'uzs' ? "so'm" : '$'})</span><input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/\s/g, '') })} required autoFocus /></label>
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

/** Kutilgan pul keldi: haqiqiy kirim yoziladi va ro'yxatdan chiqadi. */
function ReceiveForm({ space, plan, onClose, onSaved }) {
  const [f, setF] = useState({
    amount: plan.amount_orig ? String(Number(plan.amount_orig)) : '', currency: plan.currency, method: 'bank', category: plan.category || '', note: plan.title, day: localToday(),
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api('money', { method: 'POST', body: { space_id: space.id, kind: 'income', planned_id: plan.id, ...f } });
      haptic();
      onSaved();
    } catch (err) { setError(err.message); setBusy(false); }
  }
  return (
    <Sheet title={`Keldi: ${plan.title}`} onClose={onClose}>
      <form onSubmit={save}>
        <AmountFields f={f} setF={setF} />
        <div className="chips">
          {INCOME_TYPES.map((c) => <button type="button" key={c} className={`chip ${f.category === c ? 'on' : ''}`} onClick={() => setF({ ...f, category: f.category === c ? '' : c })}>{c}</button>)}
        </div>
        <div className="field-row">
          <label className="field"><span>Izoh</span><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={300} /></label>
          <label className="field"><span>Kelgan sana</span><input type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} required /></label>
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn wide" disabled={busy}>Kirimga yozish</button>
      </form>
    </Sheet>
  );
}

function PlanForm({ space, dir, plan, onClose, onSaved }) {
  const income = dir === 'in';
  const types = income ? INCOME_TYPES : expTypes(space);
  const [f, setF] = useState({
    title: plan?.title || '', amount_orig: plan?.amount_orig ? String(Number(plan.amount_orig)) : '', currency: plan?.currency || 'uzs',
    due_day: plan?.due_day ? isoDay(plan.due_day) : '', category: plan?.category || '',
  });
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    setError('');
    try {
      if (plan) await api(`planned/${plan.id}`, { method: 'PATCH', body: f });
      else await api('planned', { method: 'POST', body: { space_id: space.id, direction: dir, ...f } });
      onSaved();
    } catch (err) { setError(err.message); }
  }
  async function remove() {
    if (!(await confirmAction(`"${plan.title}" ro'yxatdan o'chirilsinmi?`))) return;
    try {
      await api(`planned/${plan.id}`, { method: 'DELETE' });
      onSaved();
    } catch (err) { setError(err.message); }
  }
  return (
    <Sheet title={income ? (plan ? 'Kutilayotgan kirimni tahrirlash' : 'Kutilayotgan kirim') : plan ? "To'lovni tahrirlash" : 'Kutilayotgan chiqim'} onClose={onClose}>
      <form onSubmit={save}>
        <label className="field"><span>{income ? 'Kimdan, nima uchun' : 'Nima uchun'}</span><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required maxLength={160} autoFocus placeholder={income ? 'Masalan: dekabr maoshi' : 'Masalan: haydovchilik guvohnomasi'} /></label>
        <div className="field-row">
          <label className="field"><span>Summa (ixtiyoriy)</span><input inputMode="decimal" value={f.amount_orig} onChange={(e) => setF({ ...f, amount_orig: e.target.value.replace(/\s/g, '') })} /></label>
          <label className="field"><span>{income ? 'Qachon keladi' : 'Qachongacha'}</span><input type="date" value={f.due_day} onChange={(e) => setF({ ...f, due_day: e.target.value })} /></label>
        </div>
        <div className="seg" role="group" aria-label="Valyuta">
          {[['uzs', "so'm"], ['usd', '$']].map(([k, l]) => <button type="button" key={k} className={f.currency === k ? 'on' : ''} onClick={() => setF({ ...f, currency: k })}>{l}</button>)}
        </div>
        <div className="chips">
          {types.map((c) => <button type="button" key={c} className={`chip ${f.category === c ? 'on' : ''}`} onClick={() => setF({ ...f, category: f.category === c ? '' : c })}>{c}</button>)}
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn wide">Saqlash</button>
        {plan && <button type="button" className="link-btn small danger" onClick={remove}>Ro'yxatdan o'chirish</button>}
      </form>
    </Sheet>
  );
}

function TransferForm({ finance, projects, dir, onClose, onSaved }) {
  const last = lastPick();
  const [f, setF] = useState({ project: String(projects[0]?.id || ''), amount: '', note: '', day: localToday(), currency: last.currency || 'uzs', method: 'bank' });
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    setError('');
    const pid = Number(f.project);
    try {
      await api('money/transfer', { method: 'POST', body: { from_space_id: dir === 'out' ? finance.id : pid, to_space_id: dir === 'out' ? pid : finance.id, amount: f.amount, currency: f.currency, method: f.method, note: f.note, day: f.day } });
      onSaved();
    } catch (err) { setError(err.message); }
  }
  return (
    <Sheet title={dir === 'out' ? "Loyihaga o'tkazish" : 'Loyihadan olish (dividend)'} onClose={onClose}>
      <form onSubmit={save}>
        <div className="chips">
          {projects.map((p) => <button type="button" key={p.id} className={`chip ${f.project === String(p.id) ? 'on' : ''}`} onClick={() => setF({ ...f, project: String(p.id) })}>{p.name}</button>)}
        </div>
        <AmountFields f={f} setF={setF} />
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
