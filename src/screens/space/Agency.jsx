import { useCallback, useEffect, useState } from 'react';
import { api, confirmAction } from '../../api.js';
import { shortDate, localToday } from '../../format.js';
import { money } from '../../spaces.js';
import { SpaceHead, Panel, SpaceTasks, MoneyPanel } from '../../components/ui.jsx';
import Sheet from '../../components/Sheet.jsx';

const STAGES = [['lead', 'Lid'], ['meeting', 'Uchrashuv'], ['proposal', 'Taklif yuborildi'], ['contract', 'Shartnoma']];
const STATUS = { active: 'faol', paused: "to'xtatilgan", ended: 'tugagan' };

/** Agentlik shabloni: mijozlar, sotuv voronkasi, vazifalar, moliya. Synonym va AdPulce shu shablonda. */
export default function Agency({ space }) {
  const [clients, setClients] = useState(null);
  const [leads, setLeads] = useState(null);
  const [profit, setProfit] = useState(null);
  const [edit, setEdit] = useState(null);
  const [lead, setLead] = useState(null);
  const today = localToday();
  const load = useCallback(() => {
    api(`clients?space_id=${space.id}`).then((d) => setClients(d.clients)).catch(() => setClients([]));
    api(`leads?space_id=${space.id}`).then((d) => setLeads(d.leads)).catch(() => setLeads([]));
    api(`money?space_id=${space.id}`).then((d) => setProfit(d.summary.profit)).catch(() => {});
  }, [space.id]);
  useEffect(() => { load(); }, [load]);

  const active = (clients || []).filter((c) => c.status === 'active');
  const monthly = active.reduce((a, c) => a + (Number(c.monthly_fee) || 0), 0);

  async function paid(c) {
    // To'lov keldi: tushum yoziladi va keyingi to'lov sanasi bir oyga suriladi
    if (!(await confirmAction(`${c.name}: ${money(c.monthly_fee)} to'lov keldi deb yozilsinmi?`))) return;
    await api('money', { method: 'POST', body: { space_id: space.id, kind: 'income', amount: c.monthly_fee, category: "Mijoz to'lovi", note: c.name, client_id: c.id } });
    if (c.next_payment) {
      const d = new Date(c.next_payment + 'T12:00:00Z');
      d.setUTCMonth(d.getUTCMonth() + 1);
      await api(`clients/${c.id}`, { method: 'PATCH', body: { next_payment: d.toISOString().slice(0, 10) } });
    }
    load();
  }

  return (
    <>
      <SpaceHead space={space} right={profit !== null && <><p className={`head-num ${profit < 0 ? 'neg' : 'pos'}`}>{money(profit, { sign: true })}</p><p className="muted small">bu oy foydasi</p></>} />
      <div className="hub-grid">
        <div className="hub-col">
          <Panel title="Mijozlar" right={<button className="link-btn" onClick={() => setEdit({})}>+ mijoz</button>}>
            {clients === null ? <p className="muted small">Yuklanmoqda…</p> : clients.length === 0 ? (
              <p className="muted small empty-line">Mijoz qo'shing: nomi, xizmat, oylik to'lov va keyingi to'lov sanasi. Kechikkan to'lov Dashboard'da ko'rinadi.</p>
            ) : (
              <div className="ctable">
                <div className="crow head"><span>Mijoz</span><span>Xizmat</span><span className="r">Oylik</span><span className="r">Keyingi to'lov</span><span className="r">Holat</span></div>
                {clients.map((c) => {
                  const late = c.status === 'active' && c.next_payment && c.next_payment < today;
                  return (
                    <div key={c.id} className="crow" role="button" tabIndex={0} onClick={() => setEdit(c)} onKeyDown={(e) => e.key === 'Enter' && setEdit(c)}>
                      <span className="strong">{c.name}</span>
                      <span className="muted">{c.service || ''}</span>
                      <span className="r">{c.monthly_fee ? money(c.monthly_fee) : '—'}</span>
                      <span className="r muted">{c.next_payment ? shortDate(c.next_payment) : '—'}</span>
                      <span className="r">
                        {late ? <button className="pill warn" onClick={(e) => { e.stopPropagation(); paid(c); }} title="To'lov keldi deb yozish">kechikdi · keldi?</button>
                          : <span className={`pill ${c.status === 'active' ? 'ok' : ''}`}>{STATUS[c.status]}</span>}
                      </span>
                    </div>
                  );
                })}
                {monthly > 0 && <p className="muted small">Faol mijozlardan oylik: {money(monthly)}</p>}
              </div>
            )}
          </Panel>
          <Panel title="Sotuv voronkasi" right={<button className="link-btn" onClick={() => setLead({})}>+ lid</button>}>
            <div className="funnel">
              {STAGES.map(([k, l]) => {
                const list = (leads || []).filter((x) => x.stage === k);
                return (
                  <div key={k} className="funnel-col">
                    <p className="funnel-n">{list.length}</p>
                    <p className="muted small">{l}</p>
                    {list.slice(0, 4).map((x) => <button key={x.id} className="funnel-item" onClick={() => setLead(x)}>{x.name}</button>)}
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
        <div className="hub-col side">
          <SpaceTasks space={space} />
          <MoneyPanel space={space} onChange={load} />
        </div>
      </div>
      {edit && <ClientForm space={space} client={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
      {lead && <LeadForm space={space} lead={lead} onClose={() => setLead(null)} onSaved={() => { setLead(null); load(); }} />}
    </>
  );
}

function ClientForm({ space, client, onClose, onSaved }) {
  const [f, setF] = useState({ name: client.name || '', service: client.service || '', monthly_fee: client.monthly_fee ?? '', next_payment: client.next_payment || '', status: client.status || 'active', notes: client.notes || '' });
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault();
    try {
      const body = { ...f, monthly_fee: f.monthly_fee === '' ? null : Number(f.monthly_fee), next_payment: f.next_payment || null };
      if (client.id) await api(`clients/${client.id}`, { method: 'PATCH', body });
      else await api('clients', { method: 'POST', body: { ...body, space_id: space.id } });
      onSaved();
    } catch (err) { setError(err.message); }
  }
  async function remove() {
    if (!(await confirmAction(`${client.name} o'chirilsinmi?`))) return;
    await api(`clients/${client.id}`, { method: 'DELETE' });
    onSaved();
  }
  return (
    <Sheet title={client.id ? client.name : 'Yangi mijoz'} onClose={onClose}>
      <form onSubmit={save}>
        <label className="field"><span>Mijoz</span><input value={f.name} onChange={set('name')} required maxLength={120} autoFocus={!client.id} /></label>
        <label className="field"><span>Xizmat</span><input value={f.service} onChange={set('service')} placeholder="Masalan: Meta Ads + sayt" maxLength={120} /></label>
        <div className="field-row">
          <label className="field"><span>Oylik to'lov ($)</span><input inputMode="decimal" value={f.monthly_fee} onChange={set('monthly_fee')} /></label>
          <label className="field"><span>Keyingi to'lov</span><input type="date" value={f.next_payment} onChange={set('next_payment')} /></label>
        </div>
        <label className="field"><span>Holat</span>
          <select value={f.status} onChange={set('status')}>{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
        <label className="field"><span>Izoh</span><textarea value={f.notes} onChange={set('notes')} maxLength={2000} /></label>
        {error && <p className="error">{error}</p>}
        <button className="btn wide">Saqlash</button>
      </form>
      {client.id && <button className="link-btn danger-text" onClick={remove}>O'chirish</button>}
    </Sheet>
  );
}

function LeadForm({ space, lead, onClose, onSaved }) {
  const [f, setF] = useState({ name: lead.name || '', note: lead.note || '', stage: lead.stage || 'lead' });
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    try {
      if (lead.id) await api(`leads/${lead.id}`, { method: 'PATCH', body: f });
      else await api('leads', { method: 'POST', body: { ...f, space_id: space.id } });
      onSaved();
    } catch (err) { setError(err.message); }
  }
  return (
    <Sheet title={lead.id ? lead.name : 'Yangi lid'} onClose={onClose}>
      <form onSubmit={save}>
        <label className="field"><span>Kim</span><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required maxLength={120} autoFocus={!lead.id} /></label>
        <div className="chips">
          {[...STAGES, ['lost', "Bo'lmadi"]].map(([k, l]) => <button type="button" key={k} className={`chip ${f.stage === k ? 'on' : ''}`} onClick={() => setF({ ...f, stage: k })}>{l}</button>)}
        </div>
        <label className="field"><span>Izoh</span><textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={1000} /></label>
        {error && <p className="error">{error}</p>}
        <button className="btn wide">Saqlash</button>
      </form>
      {lead.id && lead.stage === 'contract' && <p className="muted small">Shartnoma tuzildimi? Mijozlar ro'yxatiga qo'shing.</p>}
      {lead.id && <button className="link-btn danger-text" onClick={async () => { await api(`leads/${lead.id}`, { method: 'DELETE' }); onSaved(); }}>O'chirish</button>}
    </Sheet>
  );
}
