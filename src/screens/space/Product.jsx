import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { money, num } from '../../spaces.js';
import { SpaceHead, SpaceTasks, MoneyPanel, Kpi, ItemList } from '../../components/ui.jsx';
import Sheet from '../../components/Sheet.jsx';
import { saveSetting } from '../SpacePage.jsx';

/** Mahsulot shabloni (Daraja Mock): sotuvlar, tushum, reklama, 1 mijoz narxi, foyda; vazifalar, kanal mavzulari, moliya. */
export default function Product({ space }) {
  const [s, setS] = useState(null);
  const [goal, setGoal] = useState(false);
  const load = useCallback(() => api(`money?space_id=${space.id}`).then((d) => setS(d.summary)).catch(() => setS({})), [space.id]);
  useEffect(() => { load(); }, [load]);
  const target = Number(space.settings?.target_value) || 0;
  const unit = space.settings?.target_unit || 'sotuv';
  const sales = s?.sales || 0;
  const cac = sales && s?.ads ? s.ads / sales : null;
  const avg = sales && s?.income ? s.income / sales : null;
  return (
    <>
      <SpaceHead space={space} right={
        <button className="head-goal" onClick={() => setGoal(true)}>
          <p className="head-num">{num(sales)}{target ? <span className="muted"> / {num(target)} {unit}</span> : <span className="muted"> {unit}</span>}</p>
          <p className="muted small">{target ? `bu oy maqsadi${space.settings?.target_note ? ` · ${space.settings.target_note}` : ''}` : 'oylik maqsad qo\u2018yish ›'}</p>
        </button>
      } />
      {target > 0 && <div className="bar"><i style={{ width: `${Math.min(100, (sales / target) * 100)}%` }} /></div>}
      <div className="kpis">
        <Kpi label="Sotuvlar" value={num(sales)} sub="bu oy" />
        <Kpi label="Tushum" value={money(s?.income)} tone="pos" sub={avg ? `1 ta = ${money(avg)}` : ''} />
        <Kpi label="Reklama xarajati" value={money(s?.ads)} sub="kategoriya: Reklama" />
        <Kpi label="1 mijoz narxi (CAC)" value={cac ? money(cac) : '—'} sub={cac ? `${money(s.ads)} ÷ ${sales}` : 'reklama ÷ sotuv'} />
        <Kpi label="Foyda" value={money(s?.profit, { sign: true })} tone={(s?.profit || 0) < 0 ? 'neg' : 'pos'} sub="tushum − xarajat" />
      </div>
      <div className="hub-grid three">
        <SpaceTasks space={space} />
        <ItemList space={space} kind="topic" title="Kanal uchun mavzular" placeholder="Yangi mavzu…" empty="Post g'oyalari shu yerda turadi."
          render={(it, { patch }) => (
            <>
              <span className={`grow ${it.done_at ? 'muted' : ''}`}>{it.title}</span>
              <button className="pill" onClick={() => patch({ done: !it.done_at })}>{it.done_at ? 'chiqdi ✓' : "g'oya"}</button>
            </>
          )} />
        <MoneyPanel space={space} product onChange={load} />
      </div>
      {goal && <TargetForm space={space} onClose={() => setGoal(false)} />}
    </>
  );
}

function TargetForm({ space, onClose }) {
  const [f, setF] = useState({ target_value: space.settings?.target_value ?? '', target_unit: space.settings?.target_unit || '' });
  async function save(e) {
    e.preventDefault();
    await saveSetting(space, { target_value: f.target_value === '' ? null : Number(f.target_value), target_unit: f.target_unit || null });
    onClose();
  }
  return (
    <Sheet title="Oylik maqsad" onClose={onClose}>
      <form onSubmit={save}>
        <div className="field-row">
          <label className="field"><span>Nechta</span><input inputMode="numeric" value={f.target_value} onChange={(e) => setF({ ...f, target_value: e.target.value })} autoFocus /></label>
          <label className="field"><span>Nima</span><input value={f.target_unit} onChange={(e) => setF({ ...f, target_unit: e.target.value })} placeholder="o'quvchi" maxLength={30} /></label>
        </div>
        <p className="muted small">Sotuvlar soni tushum yozuvidagi "Nechta sotuv" maydonidan olinadi.</p>
        <button className="btn wide">Saqlash</button>
      </form>
    </Sheet>
  );
}
