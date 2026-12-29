import { useCallback, useEffect, useState } from 'react';
import { api, confirmAction } from '../../api.js';
import { shortDate, localToday } from '../../format.js';
import { money, som, usd, changed, METHOD_LABEL, useSpaces } from '../../spaces.js';
import { SpaceHead, Panel, Kpi, SpaceTasks, TaskList, AddLine, useAddTask, EntryList, MoneyForm, CashLines, AmountFields, monthShort } from '../../components/ui.jsx';
import Sheet from '../../components/Sheet.jsx';
import { saveSetting } from '../SpacePage.jsx';

/** Foyda taqsimoti: "Ism:foiz;Ism:foiz". Asl ismlar ilovada yoziladi. */
const DEFAULT_SPLIT = 'Asoschi:60:me;Hamkor:30;Xayriya:5;Zaxira:5';
/** "Ism:foiz[:me]" — "me" belgisi: bu ulush sizniki, to'langanda Finance'ga o'tkaziladi. */
export function parseSplit(str) {
  const rows = String(str || DEFAULT_SPLIT).split(';').map((p) => {
    const [name, pct, me] = p.split(':');
    return { name: (name || '').trim(), pct: Number(pct) || 0, me: me === 'me' };
  }).filter((x) => x.name);
  if (rows.length && !rows.some((x) => x.me)) rows[0].me = true;
  return rows;
}

/** Bu oy har bir ulushdan qancha to'langan: o'zingizniki — Finance'ga o'tkazmalar, boshqalarniki — "Dividend" yozuvlari. */
function splitPaid(entries, row, financeId) {
  return (entries || []).filter((e) => (row.me
    ? e.kind === 'transfer_out' && e.peer_space_id === financeId
    : e.kind === 'expense' && e.category === 'Dividend' && (e.note || '').trim() === row.name)).reduce((a, e) => a + Number(e.amount), 0);
}

// Summa oxirgi kurs bilan hisoblanadi, shuning uchun aynan shu kurs yuboriladi (aks holda ulushdan mayda qoldiq qoladi)
function PayShare({ space, finance, row, left, month, onClose, onSaved }) {
  const [f, setF] = useState({ amount: '', currency: 'uzs', method: 'bank', rate: '' });
  useEffect(() => {
    api('money?month=' + month).then((d) => {
      if (d.rate) { setF((x) => ({ ...x, rate: x.rate || String(d.rate), amount: x.amount || (left > 0 ? String(Math.round(left * d.rate)) : '') })); }
      else setF((x) => ({ ...x, currency: 'usd', amount: x.amount || (left > 0 ? String(Math.round(left)) : '') }));
    }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [error, setError] = useState('');
  const today = localToday();
  const day = today.slice(0, 7) === month ? today : `${month}-28`;
  async function save(e) {
    e.preventDefault();
    setError('');
    const amt = { amount: f.amount, currency: f.currency, method: f.method, rate: f.currency === 'uzs' ? f.rate : undefined, day };
    try {
      if (row.me) await api('money/transfer', { method: 'POST', body: { from_space_id: space.id, to_space_id: finance.id, note: `${row.name} ulushi`, ...amt } });
      else await api('money', { method: 'POST', body: { space_id: space.id, kind: 'expense', category: 'Dividend', note: row.name, ...amt } });
      onSaved();
    } catch (err) { setError(err.message); }
  }
  return (
    <Sheet title={`${row.name} ulushini to'lash`} onClose={onClose}>
      <form onSubmit={save}>
        <AmountFields f={f} setF={setF} />
        <p className="muted small">{row.me ? `Agentlikdan chiqib, ${finance?.name || 'Finance'}'ga kirim bo'lib tushadi.` : "Agentlikda dividend bo'lib yoziladi."} Agentlik foydasi o'zgarmaydi.</p>
        {error && <p className="error">{error}</p>}
        <button className="btn wide" disabled={row.me && !finance}>To'lash</button>
      </form>
    </Sheet>
  );
}

function SplitForm({ space, onClose }) {
  const [rows, setRows] = useState(parseSplit(space.settings?.split));
  const total = rows.reduce((a, r) => a + (Number(r.pct) || 0), 0);
  const set = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  async function save(e) {
    e.preventDefault();
    const clean = rows.filter((r) => r.name.trim()).map((r) => `${r.name.trim().replace(/[:;]/g, ' ')}:${Number(r.pct) || 0}${r.me ? ':me' : ''}`).join(';');
    await saveSetting(space, { split: clean || null });
    onClose();
  }
  return (
    <Sheet title="Foyda taqsimoti" onClose={onClose}>
      <form onSubmit={save}>
        {rows.map((r, i) => (
          <div key={i} className="field-row split-row">
            <label className="field"><span>Kimga</span><input value={r.name} onChange={(e) => set(i, 'name', e.target.value)} maxLength={40} /></label>
            <label className="field"><span>Foiz</span><input inputMode="decimal" value={r.pct} onChange={(e) => set(i, 'pct', e.target.value)} /></label>
            <label className="check-line" title="Bu ulush sizniki: Finance'ga tushadi"><input type="radio" name="me" checked={!!r.me} onChange={() => setRows(rows.map((x, j) => ({ ...x, me: j === i })))} /> men</label>
            <button type="button" className="icon-btn small-x" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Olib tashlash">✕</button>
          </div>
        ))}
        <button type="button" className="link-btn small" onClick={() => setRows([...rows, { name: '', pct: '' }])}>+ qator</button>
        <p className="muted small">"men" belgilangan ulush to'langanda Finance'ga o'tadi. Boshqalarniki agentlikda dividend bo'lib yoziladi.</p>
        <p className={`small ${total === 100 ? 'muted' : 'error'}`}>Jami: {total}%{total !== 100 ? " (100% bo'lishi kerak)" : ''}</p>
        <button className="btn wide" disabled={total !== 100}>Saqlash</button>
      </form>
    </Sheet>
  );
}

const STATUS = { active: 'faol', paused: "to'xtatilgan", ended: 'tugagan' };
const fee = (c) => (c.monthly_fee ? (c.currency === 'uzs' ? som(c.monthly_fee) : usd(c.monthly_fee)) : '—');
const left = (c) => (c.currency === 'uzs' ? som(c.left_orig) : usd(c.left_orig));

function shiftMonth(month, k) {
  const [y, m] = month.split('-').map(Number);
  const t = y * 12 + (m - 1) + k;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

/** Bu oy to'lov holati: to'landi, muddatgacha, bugun, kechikdi. */
export function PayPill({ c, onPay }) {
  if (c.pay_status === 'inactive') return <span className="pill">{STATUS[c.status]}</span>;
  if (c.pay_status === 'paid' || c.pay_status === 'paid_ahead') return <span className="pill ok">to'landi{c.pay_status === 'paid_ahead' ? ` · ${monthShort(c.due_period)} ham` : ''}</span>;
  const label = c.pay_status === 'late' ? `${c.late_days} kun kechikdi${c.paid_orig > 0 && c.left_orig ? ` · ${left(c)} qoldi` : ''}` : c.pay_status === 'today' ? 'bugun to\u2018laydi' : c.pay_status === 'partial' ? `qisman · ${left(c)} qoldi` : `${shortDate(c.due_date)}gacha`;
  return (
    <button className={`pill ${c.pay_status === 'late' ? 'warn' : ''} pay-btn`} onClick={(e) => { e.stopPropagation(); onPay(c); }} title="To'lov keldi deb yozish">
      {label} · qabul qilish
    </button>
  );
}

/** Agentlik shabloni (Synonym, AdPulce): mijoz loyihalari, oylik to'lovlar, loyiha bo'yicha vazifalar, batafsil moliya. */
export default function Agency({ space, sub }) {
  if (sub) return <ClientPage key={sub} space={space} clientId={sub} />;
  return <AgencyHome space={space} />;
}

function AgencyHome({ space }) {
  const [clients, setClients] = useState(null);
  const [tasks, setTasks] = useState(null);
  const [today, setToday] = useState(null);
  const [month, setMonth] = useState(null);
  const [m, setM] = useState(null);
  const [edit, setEdit] = useState(null);
  const [pay, setPay] = useState(null);
  const [adding, setAdding] = useState(null);
  const [splitEdit, setSplitEdit] = useState(false);
  const split = parseSplit(space.settings?.split);
  const [payShare, setPayShare] = useState(null);
  const finance = (useSpaces() || []).find((x) => x.kind === 'finance');
  const [payDay, setPayDay] = useState(false);

  const load = useCallback(() => {
    api(`clients?space_id=${space.id}`).then((d) => { setClients(d.clients); setToday(d.today); setMonth((x) => x || d.today.slice(0, 7)); }).catch(() => setClients([]));
    api(`tasks?view=open&space_id=${space.id}`).then((d) => setTasks(d.tasks)).catch(() => setTasks([]));
  }, [space.id]);
  const loadMoney = useCallback(() => {
    if (month) api(`money?space_id=${space.id}&month=${month}`).then(setM).catch(() => setM(null));
  }, [space.id, month]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadMoney(); }, [loadMoney]);
  const reload = () => { load(); loadMoney(); changed(); };
  const add = useAddTask({ spaceId: space.id });

  const active = (clients || []).filter((c) => c.status === 'active');
  const curMonth = today?.slice(0, 7);
  const due = active.filter((c) => c.due_period === curMonth && !['paid', 'paid_ahead'].includes(c.pay_status));
  const late = due.filter((c) => c.pay_status === 'late');
  const sumUsd = (list) => list.reduce((a, c) => a + (c.fee_usd ? (c.left_orig / (Number(c.monthly_fee) || 1)) * c.fee_usd : 0), 0);
  const paidThisMonth = active.reduce((a, c) => a + (c.paid_usd || 0), 0);
  const s = m?.summary || {};
  const deadline = Number(space.settings?.pay_day) || 5;

  // Vazifalar loyihalar bo'yicha
  const groups = active.map((c) => ({ c, list: (tasks || []).filter((t) => t.client_id === c.id) }));
  const loose = (tasks || []).filter((t) => !t.client_id || !active.some((c) => c.id === t.client_id));

  return (
    <>
      <SpaceHead space={space} right={m && <><p className={`head-num ${s.profit < 0 ? 'neg' : 'pos'}`}>{money(s.profit, { sign: true })}</p><p className="muted small">{monthShort(month)} foydasi</p></>} />
      <div className="kpis">
        <Kpi label="Bu oy to'landi" value={money(paidThisMonth)} tone={paidThisMonth > 0 ? 'pos' : ''} sub={`${active.filter((c) => ['paid', 'paid_ahead'].includes(c.pay_status)).length} / ${active.length} loyiha`} />
        <Kpi label="Kutilmoqda" value={due.length - late.length ? `≈ ${money(sumUsd(due.filter((c) => c.pay_status !== 'late')))}` : '—'} sub={due.length - late.length ? `${due.length - late.length} ta · ${deadline}-sanagacha` : 'kutilayotgan to\u2018lov yo\u2018q'} />
        <Kpi label="Kechikdi" value={late.length ? `≈ ${money(sumUsd(late))}` : '0'} tone={late.length ? 'neg' : ''} sub={late.length ? late.map((c) => c.name).slice(0, 2).join(', ') : 'kechikish yo\u2018q'} />
        <Kpi label="Faol loyihalar" value={active.length} sub={`oyiga ≈ ${money(active.reduce((a, c) => a + (c.fee_usd || 0), 0))}`} />
      </div>

      <div className="hub-grid">
        <div className="hub-col">
          <Panel title="Loyihalar" right={<button className="link-btn" onClick={() => setEdit({})}>+ loyiha</button>}>
            {clients === null ? <p className="muted small">Yuklanmoqda…</p> : clients.length === 0 ? (
              <p className="muted small empty-line">Loyiha qo'shing: mijoz nomi, xizmat, oylik to'lov va uning valyutasi ($ yoki so'm, naqd yoki naqdsiz). Har oy {deadline}-sanagacha to'lanmasa, kechikkan deb ko'rsatiladi.</p>
            ) : (
              <div className="ctable">
                <div className="crow head"><span>Loyiha</span><span>Oylik</span><span className="r">Ishlar</span><span className="r">{curMonth ? monthShort(curMonth) : ''} to'lovi</span></div>
                {clients.map((c) => (
                  <a key={c.id} className={`crow ${c.status !== 'active' ? 'dim' : ''}`} href={`#/s/${space.key}/${c.id}`}>
                    <span><b>{c.name}</b>{c.service && <span className="muted small"> · {c.service}</span>}</span>
                    <span>{fee(c)} <span className="muted small">{METHOD_LABEL[c.method]}</span></span>
                    <span className="r muted">{c.open_tasks || '—'}</span>
                    <span className="r"><PayPill c={c} onPay={setPay} /></span>
                  </a>
                ))}
              </div>
            )}
            <p className="muted small">To'lov muddati: har oy {deadline}-sanagacha, oldinroq ham bo'lishi mumkin. <button className="link-btn small" onClick={() => setPayDay(true)}>o'zgartirish</button></p>
          </Panel>

          <Panel title="Vazifalar loyihalar bo'yicha" right={tasks ? `${tasks.length} ochiq` : ''}>
            <AddLine placeholder="Agentlikning umumiy ishi… (loyiha ishi uchun loyihani oching)" onSubmit={async (v) => { await add(v); reload(); }} />
            {groups.filter((g) => g.list.length).map(({ c, list }) => (
              <div key={c.id} className="hub-group">
                <p className="group-label"><a href={`#/s/${space.key}/${c.id}`}>{c.name} ›</a></p>
                <TaskList tasks={list} today={today} onChanged={reload} />
              </div>
            ))}
            {loose.length > 0 && (
              <div className="hub-group">
                <p className="group-label">Agentlik ishlari</p>
                <TaskList tasks={loose} today={today} onChanged={reload} />
              </div>
            )}
            {tasks && tasks.length === 0 && <p className="muted small empty-line">Ochiq vazifa yo'q.</p>}
          </Panel>
        </div>

        <div className="hub-col side">
          <Panel title="Moliya" right={month && (
            <span className="month-nav">
              <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Oldingi oy">‹</button>
              {monthShort(month)}
              <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= curMonth} aria-label="Keyingi oy">›</button>
            </span>
          )}>
            <div className="money-line"><span>Tushum</span><b className="pos">{money(s.income, { sign: true })}</b></div>
            {(m?.by_client || []).filter((x) => x.amount > 0).map((x) => <div key={x.client_id} className="money-line sub"><span>{x.name}</span><span>{money(x.amount)}</span></div>)}
            <div className="money-line"><span>Xarajat</span><b>{s.expense ? money(-s.expense) : money(0)}</b></div>
            {(m?.by_category || []).filter((x) => x.category !== 'Dividend').map((x) => <div key={x.category} className="money-line sub"><span>{x.category}</span><span>{money(-x.amount)}</span></div>)}
            <div className="money-line total"><span>Foyda</span><b className={s.profit < 0 ? 'neg' : 'pos'}>{money(s.profit, { sign: true })}</b></div>
            <div className="split-box">
              <p className="group-label">Foyda taqsimoti <button className="link-btn small" onClick={() => setSplitEdit(true)}>tahrirlash</button></p>
              {split.map((x, i) => {
                const share = s.profit > 0 ? (s.profit * x.pct) / 100 : 0;
                const paid = splitPaid(m?.entries, x, finance?.id);
                const leftV = share - paid;
                return (
                  <div key={i} className="money-line sub split-line">
                    <span>{x.name} · {x.pct}%{x.me && <span className="muted small"> · siz</span>}</span>
                    <span>
                      {paid > 0 && leftV > 0.5 && <span className="muted small">{money(paid)} /</span>}
                      {share ? money(share) : '—'}
                      {share > 0 && (leftV > 0.5
                        ? <button className="pill pay-btn" onClick={() => setPayShare({ row: x, left: leftV })}>to'lash</button>
                        : <span className="pill ok">to'landi</span>)}
                    </span>
                  </div>
                );
              })}
            </div>
            {s.income > 0 && <p className="muted small">Marja: {Math.round((s.profit / s.income) * 100)}%. Oldindan to'lov qaysi oy uchun bo'lsa, o'sha oy tushumiga kiradi; kassaga esa kelgan kuni qo'shiladi.</p>}
            {(m?.by_client || []).length > 0 && (
              <div className="client-profit">
                <p className="group-label">Loyihalar foydasi</p>
                {m.by_client.map((x) => (
                  <a key={x.client_id} className="money-line sub" href={`#/s/${space.key}/${x.client_id}`}>
                    <span>{x.name}</span>
                    <span><span className="muted small">{money(x.amount)}{x.expense ? ` − ${money(x.expense)}` : ''} = </span><b className={x.profit < 0 ? 'neg' : 'pos'}>{money(x.profit, { sign: true })}</b></span>
                  </a>
                ))}
              </div>
            )}
            {(s.transfer_in > 0 || s.transfer_out > 0) && (
              <p className="muted small">O'tkazmalar foydaga kirmaydi: {s.transfer_in > 0 && `+${money(s.transfer_in)} keldi`}{s.transfer_in > 0 && s.transfer_out > 0 && ', '}{s.transfer_out > 0 && `${money(s.transfer_out)} ketdi`}.</p>
            )}
            <div className="row gap money-actions">
              <button className="btn sm" onClick={() => setAdding('income')}>+ Tushum</button>
              <button className="btn ghost sm" onClick={() => setAdding('expense')}>+ Xarajat</button>
            </div>
          </Panel>
          <Panel title="Kassa" right="hozirgi qoldiq">
            <CashLines cash={m?.cash} />
          </Panel>
          <Panel title={`Yozuvlar · ${month ? monthShort(month) : ''}`}>
            {m?.entries?.length ? <EntryList entries={m.entries} onChanged={reload} /> : <p className="muted small">Bu oy yozuv yo'q.</p>}
          </Panel>
        </div>
      </div>

      {edit && <ClientForm space={space} client={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
      {pay && <MoneyForm space={space} client={pay} clients={active} onClose={() => setPay(null)} onSaved={() => { setPay(null); reload(); }} />}
      {payShare && <PayShare space={space} finance={finance} row={payShare.row} left={payShare.left} month={month} onClose={() => setPayShare(null)} onSaved={() => { setPayShare(null); reload(); }} />}
      {splitEdit && <SplitForm space={space} onClose={() => setSplitEdit(false)} />}
      {adding && <MoneyForm space={space} kind={adding} clients={active} onClose={() => setAdding(null)} onSaved={() => { setAdding(null); reload(); }} />}
      {payDay && <PayDayForm space={space} onClose={() => { setPayDay(false); reload(); }} />}
    </>
  );
}

/** Bitta mijoz loyihasi: o'z vazifalari, to'lovlari va ma'lumotlari. */
function ClientPage({ space, clientId }) {
  const [c, setC] = useState(null);
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState('');
  const [edit, setEdit] = useState(false);
  const [pay, setPay] = useState(false);
  const [expense, setExpense] = useState(false);
  const load = useCallback(() => {
    api(`clients/${clientId}`).then((d) => setC(d.client)).catch((e) => setError(e.message));
    api(`money?client_id=${clientId}`).then((d) => setEntries(d.entries)).catch(() => setEntries([]));
  }, [clientId]);
  useEffect(() => { load(); }, [load]);
  const reload = () => { load(); changed(); };
  if (error) return <div className="card"><p>{error}</p><a href={`#/s/${space.key}`}>‹ {space.name}</a></div>;
  if (!c) return <p className="muted">Yuklanmoqda…</p>;
  const total = (entries || []).filter((e) => e.kind === 'income').reduce((a, e) => a + Number(e.amount), 0);
  const spent = (entries || []).filter((e) => e.kind === 'expense').reduce((a, e) => a + Number(e.amount), 0);
  // Oy hisobi: to'lov qaysi oy uchun bo'lsa, o'sha oyga
  const accMonth = (e) => (e.kind === 'income' && e.period ? e.period : String(e.day).slice(0, 7));
  const inM = (entries || []).filter((e) => accMonth(e) === c.month);
  const mIncome = inM.filter((e) => e.kind === 'income').reduce((a, e) => a + Number(e.amount), 0);
  const mExpense = inM.filter((e) => e.kind === 'expense').reduce((a, e) => a + Number(e.amount), 0);

  return (
    <>
      <a className="muted-link back-link" href={`#/s/${space.key}`}>‹ {space.name}</a>
      <header className="space-head client-head" style={{ '--c': space.color }}>
        <div className="grow">
          <p className="eyebrow">{space.name} · loyiha{c.service ? ` · ${c.service}` : ''}</p>
          <h1>{c.name}</h1>
        </div>
        <div className="space-head-right">
          <p className="head-num">{fee(c)}</p>
          <p className="muted small">oyiga · {METHOD_LABEL[c.method]}</p>
        </div>
      </header>

      <div className="hub-grid">
        <div className="hub-col">
          <SpaceTasks space={space} clientId={c.id} title="Loyiha vazifalari" placeholder={`${c.name} uchun vazifa… masalan: kreativlarni yangilash 1 soat`} onChanged={load} />
          {c.notes && <Panel title="Izoh"><p className="pre small">{c.notes}</p></Panel>}
        </div>
        <div className="hub-col side">
          <Panel title="To'lov" right={<button className="link-btn" onClick={() => setEdit(true)}>tahrirlash</button>}>
            <div className="money-line"><span>{monthShort(c.month)}</span><PayPill c={c} onPay={() => setPay(true)} /></div>
            <div className="money-line"><span>Muddat</span><span className="muted">har oy {c.pay_day_effective}-sanagacha</span></div>
            {c.currency === 'uzs' && c.fee_usd && <div className="money-line"><span>Dollar ekvivalenti</span><span className="muted">≈ {usd(c.fee_usd)}</span></div>}
            <button className="btn wide" onClick={() => setPay(true)}>To'lov qabul qilish</button>
          </Panel>
          <Panel title="Loyiha foydasi" right={<button className="link-btn" onClick={() => setExpense(true)}>+ xarajat</button>}>
            <div className="money-line"><span>{monthShort(c.month)} tushumi</span><b className="pos">{money(mIncome, { sign: true })}</b></div>
            <div className="money-line"><span>{monthShort(c.month)} xarajati</span><b>{mExpense ? money(-mExpense) : money(0)}</b></div>
            <div className="money-line total"><span>{monthShort(c.month)} foydasi</span><b className={mIncome - mExpense < 0 ? 'neg' : 'pos'}>{money(mIncome - mExpense, { sign: true })}</b></div>
            <p className="muted small">Hammasi bo'lib: {money(total)} tushum{spent ? `, ${money(spent)} xarajat, ${money(total - spent, { sign: true })} foyda` : ''}. Loyihaga oid xarajatni (reklama, mobilograf, dizayner) shu yerdan yozing.</p>
          </Panel>
          <Panel title="Pul yozuvlari">
            {entries?.length ? <EntryList entries={entries} onChanged={reload} /> : <p className="muted small">Hali yozuv yo'q.</p>}
          </Panel>
        </div>
      </div>
      {edit && <ClientForm space={space} client={c} onClose={() => setEdit(false)} onSaved={(gone) => { setEdit(false); if (gone) window.location.hash = `/s/${space.key}`; else reload(); }} />}
      {pay && <MoneyForm space={space} client={c} clients={[c]} onClose={() => setPay(false)} onSaved={() => { setPay(false); reload(); }} />}
      {expense && <MoneyForm space={space} kind="expense" clients={[c]} defaultClientId={c.id} onClose={() => setExpense(false)} onSaved={() => { setExpense(false); reload(); }} />}
    </>
  );
}

function ClientForm({ space, client, onClose, onSaved }) {
  const [f, setF] = useState({
    name: client.name || '', service: client.service || '', monthly_fee: client.monthly_fee ?? '', currency: client.currency || 'usd', method: client.method || 'bank',
    pay_day: client.pay_day ?? '', status: client.status || 'active', notes: client.notes || '',
  });
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const deadline = Number(space.settings?.pay_day) || 5;
  async function save(e) {
    e.preventDefault();
    try {
      const body = { ...f, monthly_fee: f.monthly_fee === '' ? null : Number(String(f.monthly_fee).replace(/\s/g, '')), pay_day: f.pay_day === '' ? null : Number(f.pay_day) };
      if (client.id) await api(`clients/${client.id}`, { method: 'PATCH', body });
      else await api('clients', { method: 'POST', body: { ...body, space_id: space.id } });
      onSaved();
    } catch (err) { setError(err.message); }
  }
  async function remove() {
    if (!(await confirmAction(`${client.name} o'chirilsinmi? To'lovlar tarixi saqlanadi.`))) return;
    await api(`clients/${client.id}`, { method: 'DELETE' });
    onSaved(true);
  }
  return (
    <Sheet title={client.id ? client.name : 'Yangi loyiha'} onClose={onClose}>
      <form onSubmit={save}>
        <label className="field"><span>Mijoz / loyiha</span><input value={f.name} onChange={set('name')} required maxLength={120} autoFocus={!client.id} placeholder="Masalan: Travels Park" /></label>
        <label className="field"><span>Xizmat</span><input value={f.service} onChange={set('service')} placeholder="Masalan: Meta Ads + kontent" maxLength={120} /></label>
        <div className="row gap amount-segs">
          <div className="seg" role="group" aria-label="Valyuta">
            {[['usd', '$ dollar'], ['uzs', "so'm"]].map(([k, l]) => <button type="button" key={k} className={f.currency === k ? 'on' : ''} onClick={() => setF({ ...f, currency: k })}>{l}</button>)}
          </div>
          <div className="seg" role="group" aria-label="Usul">
            {[['cash', 'Naqd'], ['bank', 'Naqdsiz']].map(([k, l]) => <button type="button" key={k} className={f.method === k ? 'on' : ''} onClick={() => setF({ ...f, method: k })}>{l}</button>)}
          </div>
        </div>
        <div className="field-row">
          <label className="field"><span>Oylik to'lov ({f.currency === 'uzs' ? "so'm" : '$'})</span><input inputMode="decimal" value={f.monthly_fee} onChange={set('monthly_fee')} /></label>
          <label className="field"><span>To'lov muddati (sana)</span><input inputMode="numeric" value={f.pay_day} onChange={set('pay_day')} placeholder={`${deadline} (hammaga)`} /></label>
        </div>
        <label className="field"><span>Holat</span>
          <select value={f.status} onChange={set('status')}>{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
        <label className="field"><span>Izoh</span><textarea value={f.notes} onChange={set('notes')} maxLength={2000} placeholder="Kontakt, shartnoma, kelishuvlar" /></label>
        {error && <p className="error">{error}</p>}
        <button className="btn wide">Saqlash</button>
      </form>
      {client.id && <button className="link-btn danger-text" onClick={remove}>O'chirish</button>}
    </Sheet>
  );
}

function PayDayForm({ space, onClose }) {
  const [v, setV] = useState(space.settings?.pay_day ?? 5);
  async function save(e) {
    e.preventDefault();
    await saveSetting(space, { pay_day: Math.max(1, Math.min(28, Number(v) || 5)) });
    onClose();
  }
  return (
    <Sheet title="To'lov muddati" onClose={onClose}>
      <form onSubmit={save}>
        <label className="field"><span>Mijozlar har oy nechanchi sanagacha to'laydi</span><input inputMode="numeric" value={v} onChange={(e) => setV(e.target.value)} autoFocus /></label>
        <p className="muted small">Shu sanadan keyin to'lanmagan loyiha "kechikdi" bo'ladi. Alohida muddatli loyiha uchun loyihaning o'zida sana qo'ying.</p>
        <button className="btn wide">Saqlash</button>
      </form>
    </Sheet>
  );
}
