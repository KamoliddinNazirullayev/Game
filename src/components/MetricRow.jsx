import { formatValue, formatDelta, shortDate } from '../format.js';
import Sparkline from './Sparkline.jsx';

export default function MetricRow({ metric: m, showArea = false }) {
  const delta = formatDelta(m, m.current_value, m.previous_value);
  return (
    <a className="metric-row" href={`#/metrics/${m.id}`}>
      <div className="grow">
        <div className="metric-name">{m.name}{showArea && <span className="muted small"> · {m.area_name}</span>}</div>
        <div className="muted small">
          {m.current_on ? shortDate(m.current_on) : "Hali qiymat yo'q"}
          {m.target_value != null && <> · maqsad {formatValue(m, m.target_value)}</>}
        </div>
      </div>
      <Sparkline points={m.recent} />
      <div className="metric-value">
        <b>{formatValue(m, m.current_value)}</b>
        {delta && <span className={`delta ${delta.tone}`}>{delta.text}</span>}
      </div>
    </a>
  );
}
