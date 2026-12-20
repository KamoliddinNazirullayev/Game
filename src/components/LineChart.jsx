import { formatValue, shortDate } from '../format.js';

/** Metrika tarixi: vaqt bo'yicha masshtablangan chiziq, maqsad qiymati uzuq chiziq bilan. */
export default function LineChart({ metric, values, height = 180 }) {
  const pts = values.filter((v) => !v.voided_at).map((v) => ({ t: Date.parse(v.measured_on + 'T12:00:00Z'), y: Number(v.value), d: v.measured_on })).sort((a, b) => a.t - b.t);
  if (pts.length < 2) return <p className="muted small chart-empty">Grafik uchun kamida 2 ta qiymat kerak.</p>;

  const W = 640, H = height, L = 8, R = 8, T = 16, B = 26;
  const ys = pts.map((p) => p.y);
  if (metric.target_value !== null && metric.target_value !== undefined) ys.push(Number(metric.target_value));
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.12;
  lo -= pad; hi += pad;
  const t0 = pts[0].t, t1 = pts.at(-1).t;
  const X = (t) => L + ((t - t0) / (t1 - t0 || 1)) * (W - L - R);
  const Y = (y) => T + (1 - (y - lo) / (hi - lo)) * (H - T - B);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(' ');
  const last = pts.at(-1);
  const hasTarget = metric.target_value !== null && metric.target_value !== undefined;

  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${metric.name}: qiymatlar tarixi`}>
      <line x1={L} x2={W - R} y1={H - B} y2={H - B} className="chart-axis" />
      {hasTarget && (
        <g>
          <line x1={L} x2={W - R} y1={Y(metric.target_value)} y2={Y(metric.target_value)} className="chart-target" />
          <text x={W - R} y={Y(metric.target_value) - 5} textAnchor="end" className="chart-label">maqsad {formatValue(metric, metric.target_value)}</text>
        </g>
      )}
      <path d={path} className="chart-line" />
      {pts.map((p) => <circle key={p.d + p.y} cx={X(p.t)} cy={Y(p.y)} r={pts.length > 40 ? 0 : 2.5} className="chart-dot" />)}
      <circle cx={X(last.t)} cy={Y(last.y)} r="4" className="chart-last" />
      <text x={L} y={H - 8} className="chart-label">{shortDate(pts[0].d)}</text>
      <text x={W - R} y={H - 8} textAnchor="end" className="chart-label">{shortDate(last.d)}</text>
    </svg>
  );
}
