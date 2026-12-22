import { useCallback, useEffect, useState } from 'react';
import { api, haptic } from '../api.js';
import { longDate, localToday, addDaysLocal, minutesLabel, shortDate } from '../format.js';
import WeeklyReview from '../components/WeeklyReview.jsx';
import Dashboard from '../components/Dashboard.jsx';

const SCALE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** Tahlil: kunlik va haftalik review. */
const REASONS = [['time', 'Vaqt yetmadi'], ['distraction', "Chalg'idim"], ['energy', 'Energiya past edi'], ['unclear', 'Vazifa noaniq edi'], ['urgent', 'Shoshilinch ish chiqdi'], ['not_needed', "Kerak bo'lmay qoldi"]];
const MODES = [['', 'Umumiy', 'Umumiy ko\u2018rinish'], ['daily', 'Kunlik', 'Kechki review'], ['weekly', 'Haftalik', 'Haftalik review']];

export default function Review({ mode = '' }) {
  const m = MODES.find(([k]) => k === mode) || MODES[0];
  const go = (k) => { window.location.hash = k ? `/review/${k}` : '/review'; };
  return (
    <>
      <header className="page-head">
        <p className="eyebrow">Tahlil</p>
        <div className="row between">
          <h1>{m[2]}</h1>
          <div className="seg">
            {MODES.map(([k, l]) => <button key={k} className={m[0] === k ? 'on' : ''} onClick={() => go(k)}>{l}</button>)}
          </div>
        </div>
      </header>
      {m[0] === 'weekly' ? <WeeklyReview /> : m[0] === 'daily' ? <Daily /> : <Dashboard />}
    </>
  );
}

/** Kechki review (bugun yoki o'tgan kun) va so'nggi kunlar tarixi. */
function Daily() {
  const todayIso = localToday();
  const [day, setDay] = useState(todayIso);
  const [history, setHistory] = useState([]);
  const loadHistory = useCallback(() => api('reviews?type=daily&limit=14').then((d) => setHistory(d.reviews)).catch(() => {}), []);
  useEffect(() => { loadHistory(); }, [loadHistory]);

  return (
    <>
      <div className="row between week-nav">
        <p className="muted">{longDate(day)}</p>
        <div className="seg">
          <button onClick={() => setDay(addDaysLocal(day, -1))} aria-label="Oldingi kun">‹</button>
          <button className={day === todayIso ? 'on' : ''} onClick={() => setDay(todayIso)}>Bugun</button>
          <button onClick={() => setDay(addDaysLocal(day, 1))} disabled={day >= todayIso} aria-label="Keyingi kun">›</button>
        </div>
      </div>
      <DailyReview key={day} day={day} onSaved={loadHistory} />
      <History items={history} onPick={setDay} current={day} />
    </>
  );
}

const OUTCOME_ASK = [['done', 'Bajarildi'], ['partly', 'Qisman'], ['not_done', 'Qilmadim'], ['moved', 'Ertaga']];

/** Kechki review: har ekranda bitta savol. Bajarilgan ishlar so'ralmaydi: ular avtomatik "Bajarildi". */
function DailyReview({ day, onSaved }) {
  const [data, setData] = useState(null);
  const [f, setF] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState('');

  const load = useCallback(() => api(`reviews/daily?day=${day}`).then((d) => {
    setData(d);
    setF({
      energy: d.review?.energy ?? null,
      mood: d.review?.mood ?? null,
      answers: Object.fromEntries(d.questions.map((q) => [q.key, d.review?.answers?.[q.key] || ''])),
      outcomes: Object.fromEntries(d.items.map((t) => [t.id, { outcome: t.outcome || (t.status === 'done' ? 'done' : ''), reason: t.reason || '', reason_code: t.reason_code || '' }])),
    });
  }).catch((e) => setError(e.message)), [day]);
  useEffect(() => { load(); }, [load]);

  if (error && !data) return <p className="error">{error}</p>;
  if (!data || !f) return <p className="muted">Yuklanmoqda…</p>;

  const { stats, items, questions, review, plan } = data;
  const setOutcome = (id, patch) => setF({ ...f, outcomes: { ...f.outcomes, [id]: { ...f.outcomes[id], ...patch } } });
  const undone = items.filter((t) => t.status !== 'done');
  const autoDone = items.length - undone.length;

  const screens = [
    ...(undone.length ? ['outcomes'] : []),
    'energy',
    ...questions.map((q) => `q:${q.key}`),
  ];
  const cur = screens[Math.min(step, screens.length - 1)];
  const last = step >= screens.length - 1;

  async function save(complete) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const d = await api('reviews/daily', {
        method: 'PUT',
        body: {
          day, energy: f.energy, mood: f.mood, answers: f.answers, complete,
          outcomes: Object.entries(f.outcomes).map(([id, o]) => ({ task_id: Number(id), outcome: o.outcome || null, reason: o.reason, reason_code: o.outcome && o.outcome !== 'done' ? o.reason_code || null : null })),
        },
      });
      haptic(complete ? 'medium' : 'light');
      setData(d);
      window.dispatchEvent(new Event('lifeos:changed'));
      onSaved?.();
      if (complete) { setEditing(false); setStep(0); } else setNotice('Saqlandi. Keyinroq shu joydan davom etasiz.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const statLine = [
    stats.mit ? `${stats.mit_done}/${stats.mit} asosiy ish` : stats.planned ? `${stats.done}/${stats.planned} ish` : null,
    stats.focus_min ? `${minutesLabel(stats.focus_min)} fokus` : null,
    stats.habits_due ? `${stats.habits_done}/${stats.habits_due} odat` : null,
    stats.interruptions ? `${stats.interruptions} chalg'ish` : null,
  ].filter(Boolean).join(' · ');

  // Yakunlangan kun: qisqa natija va o'zgartirish imkoni
  if (review?.completed_at && !editing) {
    return (
      <section className="card hero">
        <p className="label">Kun yakunlangan</p>
        {plan?.intention && <p className="quote small">Asosiy natija: {plan.intention}</p>}
        <p className="muted small">{statLine || "Bu kun uchun ma'lumot yo'q"}{review.energy ? ` · energiya ${review.energy}/10` : ''}</p>
        {questions.map((q) => review.answers?.[q.key] && <p key={q.key} className="small"><span className="muted">{q.label}</span><br />{review.answers[q.key]}</p>)}
        <button className="btn ghost sm" onClick={() => setEditing(true)}>Javoblarni o'zgartirish</button>
      </section>
    );
  }

  return (
    <>
      <div className="wizard-head">
        <span className="muted small">{step + 1} / {screens.length}{statLine ? ` · ${statLine}` : ''}</span>
        <span className="wizard-dots" aria-hidden="true">{screens.map((s, i) => <i key={s} className={i <= step ? 'on' : ''} />)}</span>
      </div>

      {cur === 'outcomes' && (
        <section className="card">
          <h2 className="wizard-q">{undone.length === 1 ? '1 ta ish bajarilmadi' : `${undone.length} ta ish bajarilmadi`}. Nima bo'ldi?</h2>
          {plan?.intention && <p className="muted small">Asosiy natija: {plan.intention}</p>}
          {undone.map((t) => {
            const o = f.outcomes[t.id] || {};
            const needReason = o.outcome && o.outcome !== 'done';
            return (
              <div className="outcome-row" key={t.id}>
                <div className="task-title">{t.is_mit && <span className="mit-mark">Asosiy</span>}{t.title}</div>
                <div className="seg outcome" role="radiogroup" aria-label={`${t.title}: natija`}>
                  {OUTCOME_ASK.map(([k, l]) => (
                    <button type="button" key={k} role="radio" aria-checked={o.outcome === k} className={o.outcome === k ? 'on' : ''} onClick={() => setOutcome(t.id, { outcome: o.outcome === k ? '' : k })}>{l}</button>
                  ))}
                </div>
                {needReason && (
                  <>
                    <p className="muted small" style={{ margin: '8px 0 0' }}>Sabab (bittasini bosing):</p>
                    <div className="chips reasons" role="radiogroup" aria-label="Sabab">
                      {REASONS.map(([k, l]) => (
                        <button type="button" key={k} role="radio" aria-checked={o.reason_code === k} className={`chip ${o.reason_code === k ? 'on' : ''}`}
                          onClick={() => setOutcome(t.id, { reason_code: o.reason_code === k ? '' : k })}>{l}</button>
                      ))}
                    </div>
                    <input className="reason" value={o.reason} onChange={(e) => setOutcome(t.id, { reason: e.target.value })} maxLength={500} placeholder="Izoh (ixtiyoriy)" aria-label="Sabab izohi" />
                  </>
                )}
              </div>
            );
          })}
          {autoDone > 0 && <p className="muted small">{autoDone} ta bajarilgan ish avtomatik "Bajarildi" deb yozildi.</p>}
        </section>
      )}

      {cur === 'energy' && (
        <section className="card">
          <h2 className="wizard-q">Energiyangiz qanday edi?</h2>
          {items.length === 0 && <p className="muted small">Bu kun uchun reja tuzilmagan. Baribir qisqa xulosa yozish mumkin.</p>}
          {undone.length === 0 && autoDone > 0 && <p className="muted small">Rejadagi {autoDone} ta ish bajarilgan.</p>}
          <Scale label="Energiya" value={f.energy} onChange={(v) => setF({ ...f, energy: v })} />
          <Scale label="Kayfiyat (ixtiyoriy)" value={f.mood} onChange={(v) => setF({ ...f, mood: v })} />
        </section>
      )}

      {questions.map((q) => cur === `q:${q.key}` && (
        <section className="card" key={q.key}>
          <h2 className="wizard-q">{q.label}</h2>
          <p className="muted small">{q.key === 'tomorrow' ? "Bitta jumla: ertaga nima bo'lsa, kun muvaffaqiyatli?" : 'Bitta-ikkita jumla yetarli.'}</p>
          <textarea className="big-input" value={f.answers[q.key]} onChange={(e) => setF({ ...f, answers: { ...f.answers, [q.key]: e.target.value } })} maxLength={4000} rows={3} autoFocus aria-label={q.label} />
          {q.key === 'tomorrow' && plan?.minimum_result && <p className="muted small">Bugungi minimal natija edi: {plan.minimum_result}</p>}
        </section>
      ))}

      {review?.answers?.legacy_mood_1_5 && <p className="muted small">Eski ilovadagi kayfiyat: {review.answers.legacy_mood_1_5}/5</p>}
      {error && <p className="error">{error}</p>}
      {notice && <p className="notice">{notice}</p>}
      <div className="wizard-foot">
        {step > 0 ? <button className="btn ghost" onClick={() => setStep(step - 1)} disabled={busy}>Orqaga</button>
          : <button className="btn ghost" onClick={() => save(false)} disabled={busy}>Keyinroq</button>}
        {last ? <button className="btn" onClick={() => save(true)} disabled={busy}>Kunni yakunlash</button>
          : <button className="btn" onClick={() => setStep(step + 1)}>Keyingi savol</button>}
      </div>
    </>
  );
}

function Scale({ label, value, onChange }) {
  return (
    <div className="field"><span className="row between"><span style={{ color: 'var(--text)', fontSize: 15, fontWeight: 500 }}>{label}</span><span>{value ? `${value} / 10` : 'tanlanmagan'}</span></span>
      <div className="scale" role="radiogroup" aria-label={label}>
        {SCALE.map((n) => (
          <button type="button" key={n} role="radio" aria-checked={value === n} className={value === n ? 'on' : value && n < value ? 'below' : ''} onClick={() => onChange(value === n ? null : n)}>{n}</button>
        ))}
      </div>
    </div>
  );
}

function History({ items, onPick, current }) {
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  if (!open) return <button className="glass disclosure" style={{ marginTop: 18 }} onClick={() => setOpen(true)} aria-expanded="false"><span>So'nggi kunlar · {items.length}</span><span className="chev" aria-hidden="true">›</span></button>;
  return (
    <section className="card" style={{ marginTop: 18 }}>
      <h2>So'nggi kunlar</h2>
      <div className="list">
        {items.map((r) => {
          const s = r.snapshot;
          const facts = [
            s?.planned ? `reja ${s.done}/${s.planned}` : null,
            r.energy ? `energiya ${r.energy}` : null,
            r.mood ? `kayfiyat ${r.mood}` : r.answers?.legacy_mood_1_5 ? `kayfiyat ${r.answers.legacy_mood_1_5}/5` : null,
            !r.completed_at ? 'qoralama' : null,
          ].filter(Boolean);
          return (
            <button key={r.id} className={`history-row ${r.period_start === current ? 'on' : ''}`} onClick={() => onPick(r.period_start)}>
              <span className="history-day">{shortDate(r.period_start)}</span>
              <span className="grow">
                <span className="small">{facts.join(' · ') || '—'}</span>
                {r.summary && <span className="muted small ellipsis">{r.summary}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
