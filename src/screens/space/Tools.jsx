import { useCallback, useEffect, useState } from 'react';
import { api, confirmAction } from '../../api.js';
import { SpaceHead } from '../../components/ui.jsx';
import Sheet from '../../components/Sheet.jsx';

const CATS = ['Strategiya', 'Reklama', 'Sotuv', 'Hisobot', 'Research', 'Boshqa'];

/** Instrumentlar: shablonlar, hujjatlar, cheklistlar. Havola yoki matn sifatida saqlanadi. */
export default function Tools({ space }) {
  const [items, setItems] = useState(null);
  const [cat, setCat] = useState('');
  const [open, setOpen] = useState(null);
  const load = useCallback(() => api(`items?space_id=${space.id}&kind=tool`).then((d) => setItems(d.items)).catch(() => setItems([])), [space.id]);
  useEffect(() => { load(); }, [load]);
  const list = (items || []).filter((x) => !cat || x.format === cat);
  const used = [...new Set((items || []).map((x) => x.format).filter(Boolean))];
  return (
    <>
      <SpaceHead space={space} right={<button className="btn sm" onClick={() => setOpen({})}>+ Instrument</button>} />
      {used.length > 0 && (
        <div className="chips">
          <button className={`chip ${!cat ? 'on' : ''}`} onClick={() => setCat('')}>Hammasi</button>
          {used.map((c) => <button key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c}</button>)}
        </div>
      )}
      {items === null ? <p className="muted">Yuklanmoqda…</p> : items.length === 0 ? (
        <div className="card"><p className="muted">Marketing strategiya shabloni, media-plan, custdev savollari, offer konstruktori… Har birini havola (Google Docs, Notion) yoki matn sifatida saqlang.</p>
          <button className="btn sm" onClick={() => setOpen({})}>Birinchisini qo'shish</button></div>
      ) : (
        <div className="tool-grid">
          {list.map((t) => (
            <button key={t.id} className="card tool-card" onClick={() => setOpen(t)}>
              <span className="tool-icon">{(t.format || '•')[0]}</span>
              <span className="tool-title">{t.title}</span>
              <span className="muted small">{t.format || 'Boshqa'}{t.url ? ' · havola' : ''}</span>
              {t.body && <span className="muted small tool-body">{t.body.slice(0, 90)}</span>}
            </button>
          ))}
        </div>
      )}
      {open && <ToolForm space={space} item={open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); load(); }} />}
    </>
  );
}

function ToolForm({ space, item, onClose, onSaved }) {
  const [f, setF] = useState({ title: item.title || '', format: item.format || 'Strategiya', url: item.url || '', body: item.body || '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault();
    if (item.id) await api(`items/${item.id}`, { method: 'PATCH', body: f });
    else await api('items', { method: 'POST', body: { ...f, space_id: space.id, kind: 'tool' } });
    onSaved();
  }
  async function remove() {
    if (!(await confirmAction(`"${item.title}" o'chirilsinmi?`))) return;
    await api(`items/${item.id}`, { method: 'DELETE' });
    onSaved();
  }
  return (
    <Sheet title={item.id ? item.title : 'Yangi instrument'} onClose={onClose}>
      <form onSubmit={save}>
        <label className="field"><span>Nomi</span><input value={f.title} onChange={set('title')} required maxLength={300} autoFocus={!item.id} /></label>
        <div className="chips">{CATS.map((c) => <button type="button" key={c} className={`chip ${f.format === c ? 'on' : ''}`} onClick={() => setF({ ...f, format: c })}>{c}</button>)}</div>
        <label className="field"><span>Havola</span><input value={f.url} onChange={set('url')} placeholder="https://docs.google.com/…" maxLength={500} /></label>
        {f.url && /^https?:\/\//.test(f.url) && <a className="small" href={f.url} target="_blank" rel="noreferrer">Ochish ↗</a>}
        <label className="field"><span>Matn yoki qisqa tavsif</span><textarea rows={8} value={f.body} onChange={set('body')} maxLength={4000} /></label>
        <button className="btn wide">Saqlash</button>
      </form>
      {item.id && <button className="link-btn danger-text" onClick={remove}>O'chirish</button>}
    </Sheet>
  );
}
