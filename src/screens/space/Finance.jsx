import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { localToday } from '../../format.js';
import { useSpaces, money, changed } from '../../spaces.js';
import { SpaceHead, Panel, Kpi, EntryList, MoneyForm, SpaceChip, CashLines, AmountFields } from '../../components/ui.jsx';
import Sheet from '../../components/Sheet.jsx';
import { saveSetting } from '../SpacePage.jsx';

/**
 * Shaxsiy hamyon. Loyihaga pul o'tkazish bir marta yoziladi: bu yerda chiqim, loyihada kirim.
 * Loyiha uni tushum deb hisoblamaydi. Loyihadan olingan foyda ham shu yo'l bilan bu yerga keladi.
 */
export default function Finance({ space }) {
  const spaces = useSpaces() || [];
  const [d, setD] = useState(null);
  const [adding, setAdding] = useState(null);
  const [transfer, setTransfer] = useState(null);
  const [opening, setOpening] = useState(false);
  const load = useCallback(() => api(`money?space_id=${space.id}`).then(setD).catch(() => setD({ entries: [], summary: {} })), [space.id]);
  useEffect(() => { load(); }, [load]);
  const s = d?.summary || {};
  const others = spaces.filter((x) => x.id !== space.id && x.grp === 'ish');
  const transfersOut = (d?.entries || []).filter((e) => e.kind === 'transfer_out');
  const byProject = others.map((p) => ({ p, out: transfersOut.filter((e) => e.peer_space_id === p.id).reduce((a, e) => a + Number(e.amount), 0) }));
  const transfersIn = (d?.entries || []).filter((e) => e.kind === 'transfer_in');
  const reload = () => { load(); changed(); };

  return (
    <>
      <SpaceHead space={space} sub="shaxsiy hamyon" right={
        <button className="head-goal" onClick={() => setOpening(true)}>
          <p className="head-num big">{d ? money(d.balance) : '—'}</p><p className="muted small">qoldiq ›</p>
        </button>
      } />
      <div className="kpis">
        <Kpi label="Kirim · bu oy" value={money((s.income || 0) + (s.transfer_in || 0), { sign: true })} tone="pos" sub={s.transfer_in ? `${money(s.transfer_in)} loyihalardan` : 'maosh, dividend, boshqa'} />
        <Kpi label="Shaxsiy xarajat" value={s.expense ? money(-s.expense) : money(0)} sub="uy, ovqat, transport" />
        <Kpi label="Loyihalarga o'tkazildi" value={s.transfer_out ? money(-s.transfer_out) : money(0)} sub={`${transfersOut.length} ta o'tkazma`} />
        <Kpi label="Oy natijasi" value={money((s.income || 0) + (s.transfer_in || 0) - (s.expense || 0) - (s.transfer_out || 0), { sign: true })} sub="kirim − chiqim" />
      </div>
      <div className="row gap fin-actions">
        <button className="btn" onClick={() => setTransfer({ dir: 'out' })}>↗ Loyihaga o'tkazish</button>
        <button className="btn ghost" onClick={() => setTransfer({ dir: 'in' })}>↙ Loyihadan olish</button>
        <button className="btn ghost" onClick={() => setAdding('expense')}>Xarajat</button>
        <button className="btn ghost" onClick={() => setAdding('income')}>Kirim</button>
      </div>
      <div className="hub-grid">
        <Panel title="Pul qanday aylanadi">
          <div className="flow">
            <div className="flow-node">{space.name}<span className="muted small">shaxsiy hamyon</span></div>
            <div className="flow-lines">
              {byProject.filter((x) => x.out > 0).map(({ p, out }) => <div key={p.id} className="flow-line"><i />→ {money(out)}<span className="space-tag"><b style={{ background: p.color }} />{p.name}</span></div>)}
              {transfersIn.map((e) => <div key={e.id} className="flow-line in"><span className="space-tag"><b style={{ background: e.peer_space_color }} />{e.peer_space_name}</span>{money(e.amount)} ←<i /></div>)}
              {!transfersOut.length && !transfersIn.length && <p className="muted small">Bu oy o'tkazma yo'q.</p>}
            </div>
          </div>
          <p className="muted small">O'tkazma bir marta yoziladi: bu yerda chiqim, loyihada kirim bo'lib ko'rinadi. Loyiha uni tushum deb hisoblamaydi, shuning uchun foyda sun'iy oshmaydi.</p>
        </Panel>
        <div className="hub-col side">
          <Panel title="Loyihalarga o'tkazmalar · bu oy" right={s.transfer_out ? `jami ${money(s.transfer_out)}` : ''}>
            <ul className="item-list">
              {byProject.map(({ p, out }) => (
                <li key={p.id}><SpaceChip space={p} size={22} /><span className="grow">{p.name}</span><b>{money(out)}</b></li>
              ))}
            </ul>
          </Panel>
          <Panel title="Kassa" right="naqd va naqdsiz, $ va so'm">
            <CashLines cash={d?.cash} />
          </Panel>
          <Panel title="Oxirgi yozuvlar">
            {d?.entries?.length ? <EntryList entries={d.entries.slice(0, 10)} onChanged={reload} /> : <p className="muted small">Hali yozuv yo'q.</p>}
          </Panel>
        </div>
      </div>
      {adding && <MoneyForm space={space} kind={adding} onClose={() => setAdding(null)} onSaved={() => { setAdding(null); reload(); }} />}
      {transfer && <TransferForm finance={space} projects={others} dir={transfer.dir} onClose={() => setTransfer(null)} onSaved={() => { setTransfer(null); reload(); }} />}
      {opening && <OpeningForm space={space} onClose={() => { setOpening(false); load(); }} />}
    </>
  );
}

function TransferForm({ finance, projects, dir, onClose, onSaved }) {
  const [f, setF] = useState({ project: String(projects[0]?.id || ''), amount: '', note: '', day: localToday(), currency: 'usd', method: 'bank', rate: '' });
  const [rate, setRate] = useState('');
  useEffect(() => { api('money?month=' + localToday().slice(0, 7)).then((d) => d.rate && setRate(String(d.rate))).catch(() => {}); }, []);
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
  const [v, setV] = useState(space.settings?.opening_balance ?? '');
  async function save(e) {
    e.preventDefault();
    await saveSetting(space, { opening_balance: v === '' ? null : Number(v) });
    onClose();
  }
  return (
    <Sheet title="Boshlang'ich qoldiq" onClose={onClose}>
      <form onSubmit={save}>
        <label className="field"><span>Yozuvlardan oldin qo'lingizda qancha pul bor edi ($)</span><input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} autoFocus /></label>
        <p className="muted small">Qoldiq = boshlang'ich qoldiq + barcha kirimlar − barcha chiqimlar. So'mdagi yozuvlar yozilgan kundagi kurs bilan dollarda hisoblanadi.</p>
        <button className="btn wide">Saqlash</button>
      </form>
    </Sheet>
  );
}
