import { formatValue } from '../format.js';

const fmt = (g, v) => formatValue({ value_type: g.metric_value_type || 'number', unit: g.unit }, v);

/** "1 000 USD / 10 000 USD" va chiziq. Ma'lumot yetmasa, buni ochiq aytadi. */
export default function GoalProgress({ goal: g, large = false }) {
  if (g.target_value === null || g.target_value === undefined) {
    return <p className="muted small">Raqamli maqsad belgilanmagan</p>;
  }
  const pct = g.progress === null ? null : Math.round(g.progress * 100);
  return (
    <div className={`goal-progress ${large ? 'large' : ''}`}>
      <div className="row between small">
        <span><b>{g.current_value === null || g.current_value === undefined ? '—' : fmt(g, g.current_value)}</b><span className="muted"> / {fmt(g, g.target_value)}</span></span>
        <span className="muted">{pct === null ? (g.metric_id ? "Metrikada qiymat yo'q" : 'Joriy qiymat kiritilmagan') : `${pct}%`}</span>
      </div>
      <div className="bar" aria-hidden="true"><div style={{ width: `${pct ?? 0}%` }} /></div>
    </div>
  );
}
