import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { formatValue } from '../format.js';

const toNum = (s) => Number(String(s).replace(',', '.').replace(/\s/g, ''));

/**
 * Auditda aytilgan raqamlar (naqd pul, kredit, vazn...). Ular avtomatik yozilmaydi:
 * foydalanuvchi qiymatni tekshirib tasdiqlasa, metrika va birinchi qiymat yaratiladi.
 */
export default function AuditNumbers({ areas = [], onChanged }) {
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState({});
  const [error, setError] = useState('');

  useEffect(() => { api('metrics/suggestions').then((d) => setItems(d.suggestions)).catch(() => {}); }, []);
  if (items.length === 0) return null;

  async function answer(s, accept) {
    setError('');
    const raw = edit[s.key] ?? String(s.value);
    const value = toNum(raw);
    if (accept && !Number.isFinite(value)) return setError(`"${s.name}": qiymat son bo'lishi kerak`);
    try {
      const d = await api(`metrics/suggestions/${s.key}`, { method: 'POST', body: accept ? { accept: true, value } : { accept: false } });
      setItems(d.suggestions);
      if (accept) onChanged?.();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <>
      <button className="glass disclosure" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span>Audit raqamlari: {items.length} ta tasdiqlash kutilmoqda</span><span className="chev" aria-hidden="true">›</span>
      </button>
      {open && (
        <section className="card">
          <p className="muted small">Bular siz auditda aytgan taxminiy raqamlar. Bugungi aniq qiymatni yozib tasdiqlasangiz, metrika sifatida kuzatiladi. Tasdiqlanmaguncha hech qayerda hisobga olinmaydi.</p>
          <ul className="suggestions">
            {items.map((s) => (
              <li key={s.key}>
                <div className="grow">
                  <div>{s.name}</div>
                  <div className="muted small">{areas.find((a) => a.key === s.area)?.name} · auditda: {formatValue(s, s.value)}{s.direction === 'down' ? ' · kamayishi yaxshi' : ''}</div>
                </div>
                <input className="audit-input" inputMode="decimal" aria-label={`${s.name} qiymati`} value={edit[s.key] ?? String(s.value)}
                  onChange={(e) => setEdit({ ...edit, [s.key]: e.target.value })} />
                <button className="btn sm" onClick={() => answer(s, true)}>Tasdiqlash</button>
                <button className="link small" onClick={() => answer(s, false)}>Kerak emas</button>
              </li>
            ))}
          </ul>
          {error && <p className="error">{error}</p>}
        </section>
      )}
    </>
  );
}
