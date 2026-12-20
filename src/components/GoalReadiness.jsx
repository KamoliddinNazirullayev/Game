import { useState } from 'react';
import { api } from '../api.js';

// Kalitlar api/_lib/goalReadiness.js dagi bilan bir xil
const READINESS_LABELS = {
  outcome: 'Aniq natija (nom)',
  measure: "O'lchov usuli yoki metrika",
  baseline: "Boshlang'ich qiymat",
  target: 'Maqsad qiymat',
  deadline: "Muddat yoki ko'rib chiqish sanasi",
  next_step: 'Kamida bitta loyiha yoki ochiq vazifa',
};

/**
 * Faol fokusga olishdan oldingi tekshiruv ro'yxati. Yetishmagan bandlar ochiq ko'rsatiladi,
 * hammasi bajarilmaguncha maqsad fokusga olinmaydi.
 */
export default function GoalReadiness({ goal: g, onChanged }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const missing = new Set(g.readiness?.missing || []);
  const canFocus = g.status === 'active';

  async function toggle() {
    setError('');
    setBusy(true);
    try {
      await api(`goals/${g.id}/focus`, { method: g.is_focus ? 'DELETE' : 'POST' });
      onChanged?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <div className="row between">
        <h2>{g.is_focus ? 'Faol fokusda' : g.readiness?.ready ? "Fokusga tayyor" : "Maqsad hali to'liq emas"}</h2>
        {g.is_focus && <span className="tag ok">Fokus</span>}
      </div>
      <ul className="checklist">
        {Object.entries(READINESS_LABELS).map(([k, label]) => (
          <li key={k} className={missing.has(k) ? 'miss' : 'ok'}>
            <span className="mark" aria-hidden="true">{missing.has(k) ? '○' : '✓'}</span>
            {label}
          </li>
        ))}
      </ul>
      {!g.is_focus && missing.size > 0 && (
        <p className="muted small">Yetishmayotganini "Tahrirlash" orqali yoki loyiha/vazifa qo'shib to'ldiring. Ungacha progress hisoblanmaydi va maqsad fokusga olinmaydi.</p>
      )}
      {error && <p className="error">{error}</p>}
      {(g.is_focus || canFocus) && (
        <button className={`btn ${g.is_focus ? 'ghost' : ''} wide`} onClick={toggle} disabled={busy || (!g.is_focus && missing.size > 0)}>
          {g.is_focus ? 'Fokusdan olish' : 'Faol fokusga olish'}
        </button>
      )}
    </section>
  );
}
