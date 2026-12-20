import { useCallback, useEffect, useState } from 'react';
import { api, haptic } from '../api.js';
import { localToday, addDaysLocal, minutesLabel, shortDate } from '../format.js';

const DOW = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'];
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');

function mondayOf(iso) {
  const d = new Date(iso + 'T12:00:00');
  const dow = (d.getDay() + 6) % 7;
  return addDaysLocal(iso, -dow);
}

/** Haftalik review: hafta raqamlari, kunlar, yo'nalishlar (e'tiborsiz qolganlar), odatlar, maqsadlar va 3 savol. */
export default function WeeklyReview() {
  const current = mondayOf(localToday());
  const [week, setWeek] = useState(current);
  const [history, setHistory] = useState([]);
  const loadHistory = useCallback(() => api('reviews?type=weekly&limit=12').then((d) => setHistory(d.reviews)).catch(() => {}), []);
  useEffect(() => { loadHistory(); }, [loadHistory]);

  return (
    <>
      <div className="row between week-nav">
        <p className="muted">{shortDate(week)} – {shortDate(addDaysLocal(week, 6))}</p>
        <div className="seg">
          <button onClick={() => setWeek(addDaysLocal(week, -7))} aria-label="Oldingi hafta">‹</button>
          <button className={week === current ? 'on' : ''} onClick={() => setWeek(current)}>Bu hafta</button>
          <button onClick={() => setWeek(addDaysLocal(week, 7))} disabled={week >= current} aria-label="Keyingi hafta">›</button>
        </div>
      </div>
      <Week key={week} week={week} onSaved={loadHistory} />
      {history.length > 0 && (
        <section className="card">
          <h2>Oldingi haftalar</h2>
          <div className="list">
            {history.map((r) => (
              <button key={r.id} className={`history-row ${r.period_start === week ? 'on' : ''}`} onClick={() => setWeek(r.period_start)}>
                <span className="history-day">{shortDate(r.period_start)}</span>
                <span className="grow">
                  <span className="small">{[
                    r.snapshot && `vazifalar ${r.snapshot.totals.tasks_done}`,
                    r.snapshot && `fokus ${minutesLabel(r.snapshot.totals.focus_min)}`,
                    !r.completed_at && 'qoralama',
                  ].filter(Boolean).join(' · ') || '—'}</span>
                  {r.summary && <span className="muted small ellipsis">{r.summary}</span>}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function Week({ week, onSaved }) {
  const [data, setData] = useState(null);
  const [answers, setAnswers] = useState({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api(`reviews/weekly?week=${week}`).then((d) => {
      setData(d);
      setAnswers(Object.fromEntries(d.questions.map((q) => [q.key, d.review?.answers?.[q.key] || ''])));
    }).catch((e) => setError(e.message));
  }, [week]);

  if (error && !data) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Yuklanmoqda…</p>;
  const { stats: s, questions, review } = data;
  const t = s.totals;
  const today = localToday();
  const maxMin = Math.max(1, ...s.areas.map((a) => a.minutes));

  async function save(complete) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const d = await api('reviews/weekly', { method: 'PUT', body: { week, answers, complete } });
      haptic(complete ? 'medium' : 'light');
      setData(d);
      setNotice(complete ? 'Hafta yakunlandi.' : 'Saqlandi.');
      onSaved?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="card">
        <div className="review-stats">
          <Stat label="Bajarilgan vazifalar" value={t.tasks_done} />
          <Stat label="Fokus vaqti" value={t.focus_min ? minutesLabel(t.focus_min) : '—'} />
          <Stat label="Reja bajarilishi" value={pct(t.plan_done, t.planned)} sub={t.planned ? `${t.plan_done}/${t.planned}` : null} />
          <Stat label="Odatlar" value={pct(t.habits_done, t.habits_target)} sub={t.habits_target ? `${t.habits_done}/${t.habits_target}` : null} />
        </div>
        <p className="muted small">
          Asosiy ishlar: {t.mit ? `${t.mit_done}/${t.mit}` : '—'} · Kechki review: {t.daily_reviews}/7
          {t.avg_energy ? ` · O'rtacha energiya ${t.avg_energy}` : ''}{t.avg_mood ? ` · kayfiyat ${t.avg_mood}` : ''}
        </p>
        {review?.completed_at && <p className="muted small">Yakunlangan. Snapshot saqlangan; o'zgartirib qayta yakunlashingiz mumkin.</p>}
      </section>

      <section className="card">
        <h2>Kunlar</h2>
        <div className="week-table" role="table">
          <div className="wt-row head" role="row"><span /><span>Reja</span><span>Fokus</span><span>Energiya</span><span>Review</span></div>
          {s.days.map((d, i) => (
            <div className={`wt-row ${d.day > today ? 'future' : ''}`} role="row" key={d.day}>
              <span className="wt-day">{DOW[i]} <span className="muted">{shortDate(d.day)}</span></span>
              <span>{d.planned ? `${d.done}/${d.planned}` : '—'}</span>
              <span>{d.focus_min ? minutesLabel(d.focus_min) : '—'}</span>
              <span>{d.energy ?? '—'}</span>
              <span>{d.reviewed ? '✓' : '—'}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>Yo'nalishlar</h2>
        {s.neglected.length > 0 && (
          <p className="warn small">E'tiborsiz qoldi: {s.neglected.join(', ')}. Bu hafta na vazifa, na vaqt, na odat, na metrika yozuvi bo'lmagan.</p>
        )}
        <div className="list">
          {s.areas.map((a) => (
            <div className={`area-week ${a.neglected ? 'neglected' : ''}`} key={a.id}>
              <div className="row between">
                <span>{a.name}</span>
                <span className="muted small">{[
                  a.tasks_done && `${a.tasks_done} vazifa`, a.minutes && minutesLabel(a.minutes), a.habits_done && `${a.habits_done} odat`, a.metric_values && `${a.metric_values} o'lchov`,
                ].filter(Boolean).join(' · ') || 'faollik yo\u2018q'}</span>
              </div>
              <div className="bar"><span style={{ width: `${Math.round((a.minutes / maxMin) * 100)}%` }} /></div>
            </div>
          ))}
        </div>
      </section>

      {s.habits.length > 0 && (
        <section className="card">
          <h2>Odatlar</h2>
          <div className="list">
            {s.habits.map((hb) => (
              <div className="row between habit-week" key={hb.id}>
                <span className="grow">{hb.name}</span>
                <span className="dots">{hb.days.map((st, i) => <span key={i} className={`dot ${st || 'off'}`} />)}</span>
                <span className="muted small hw-count">{hb.target ? `${hb.done}/${hb.target}` : hb.done}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {s.goals.length > 0 && (
        <section className="card">
          <h2>Faol maqsadlar</h2>
          <div className="list">
            {s.goals.map((g) => (
              <a className="row between habit-week plain-link" key={g.id} href={`#/goals/${g.id}`}>
                <span className="grow">{g.title}</span>
                <span className="muted small">{g.progress === null ? "ma'lumot yo'q" : `${Math.round(g.progress * 100)}%`}</span>
              </a>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <h2>Xulosa</h2>
        {questions.map((q) => (
          <label className="field" key={q.key}><span>{q.label}</span>
            <textarea value={answers[q.key] || ''} onChange={(e) => setAnswers({ ...answers, [q.key]: e.target.value })} maxLength={4000} />
          </label>
        ))}
        {error && <p className="error">{error}</p>}
        {notice && <p className="notice">{notice}</p>}
        <div className="row actions">
          <button className="btn" onClick={() => save(true)} disabled={busy}>{review?.completed_at ? 'Qayta yakunlash' : 'Haftani yakunlash'}</button>
          <button className="btn ghost" onClick={() => save(false)} disabled={busy}>Qoralama saqlash</button>
        </div>
      </section>
    </>
  );
}

function Stat({ label, value, sub }) {
  return <div><p className="stat">{value}</p><p className="muted small">{label}{sub ? ` · ${sub}` : ''}</p></div>;
}
