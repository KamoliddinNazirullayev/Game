import { useCallback, useEffect, useState } from 'react';
import { api, confirmAction } from '../api.js';
import { IconBack } from '../icons.jsx';
import { formatValue, formatDelta, longDate } from '../format.js';
import Sheet from '../components/Sheet.jsx';
import MetricForm from '../components/MetricForm.jsx';
import ValueForm from '../components/ValueForm.jsx';
import LineChart from '../components/LineChart.jsx';

const FREQ = { daily: 'har kuni', weekly: 'har hafta', monthly: 'har oy', adhoc: "kerak bo'lganda" };

export default function MetricDetail({ id, areas }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [showVoided, setShowVoided] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(() => api(`metrics/${id}`).then(setData).catch((e) => setError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Yuklanmoqda…</p>;
  const { metric: m, values } = data;
  const delta = formatDelta(m, m.current_value, m.previous_value);
  const visible = values.filter((v) => showVoided || !v.voided_at);
  const voidedCount = values.filter((v) => v.voided_at).length;

  async function voidValue(v) {
    if (!(await confirmAction(`${longDate(v.measured_on)} dagi ${formatValue(m, v.value)} qiymatini bekor qilasizmi? U tarixda "bekor qilingan" bo'lib qoladi.`))) return;
    await api(`metrics/${m.id}/values/${v.id}`, { method: 'DELETE' }).catch((e) => setError(e.message));
    load();
  }

  async function archive() {
    if (!(await confirmAction(`"${m.name}" metrikasini arxivlaysizmi? Qiymatlar tarixi eksportda saqlanib qoladi.`))) return;
    await api(`metrics/${m.id}`, { method: 'DELETE' });
    window.location.hash = `/areas/${m.area_key}`;
  }

  return (
    <>
      <a className="back" href={`#/areas/${m.area_key}`}><IconBack /> {m.area_name}</a>
      <header className="page-head">
        <div className="row between">
          <h1>{m.name}</h1>
          <button className="link" onClick={() => setEditing(true)}>Sozlash</button>
        </div>
        <p className="muted small">Kuzatish: {FREQ[m.frequency]}{m.unit && m.value_type !== 'scale' && m.value_type !== 'time_of_day' ? ` · birlik: ${m.unit}` : ''}</p>
      </header>

      <section className="card">
        <div className="stat-row">
          <div>
            <p className="eyebrow">Hozir</p>
            <p className="stat">{formatValue(m, m.current_value)}</p>
            {delta && <p className={`delta ${delta.tone}`}>{delta.text} oldingisiga nisbatan</p>}
          </div>
          <div>
            <p className="eyebrow">Maqsad</p>
            <p className="stat muted-stat">{m.target_value != null ? formatValue(m, m.target_value) : 'Belgilanmagan'}</p>
          </div>
        </div>
        <LineChart metric={m} values={values} />
      </section>

      <section className="card">
        <h2>Yangi qiymat</h2>
        <ValueForm metric={m} onSaved={load} />
      </section>

      <section className="card">
        <div className="row between">
          <h2>Tarix</h2>
          {voidedCount > 0 && (
            <button className="link small" onClick={() => setShowVoided(!showVoided)}>
              {showVoided ? 'Bekor qilinganlarni yashirish' : `Bekor qilinganlar (${voidedCount})`}
            </button>
          )}
        </div>
        {visible.length === 0 && <p className="muted small">Hali qiymat yo'q.</p>}
        <ul className="history">
          {(showAll ? visible : visible.slice(0, 15)).map((v) => (
            <li key={v.id} className={v.voided_at ? 'voided' : ''}>
              <div className="grow">
                <b>{formatValue(m, v.value)}</b>
                <span className="muted small"> · {longDate(v.measured_on)}{v.source === 'import' ? ' · eski tizimdan' : ''}</span>
                {v.note && <div className="muted small">{v.note}</div>}
              </div>
              {!v.voided_at && <button className="link small" onClick={() => voidValue(v)}>Bekor qilish</button>}
            </li>
          ))}
        </ul>
        {!showAll && visible.length > 15 && (
          <button className="link small" onClick={() => setShowAll(true)}>Hammasini ko'rsatish ({visible.length})</button>
        )}
      </section>

      <button className="link danger small" onClick={archive}>Metrikani arxivlash</button>

      {editing && (
        <Sheet title="Metrikani sozlash" onClose={() => setEditing(false)}>
          <MetricForm areas={areas} metric={m} onSaved={() => { setEditing(false); load(); }} />
        </Sheet>
      )}
    </>
  );
}
