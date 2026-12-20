import { haptic } from '../api.js';
import { minutesLabel } from '../format.js';
import { startTimer, useTimer } from '../timer.js';

/** "Hozir nima qilish kerak?" — bitta tavsiya va sababi. Ma'lumot yetmasa, nima yetmasligini aytadi. */
export default function NextAction({ rec, onOpenTask, onAdd }) {
  const timer = useTimer();
  if (!rec) return null;
  if (!rec.task) {
    return (
      <section className="card next-action empty">
        <p className="label">Hozir nima qilish kerak</p>
        <p className="text">Aniqlab bo'lmadi</p>
        <ul className="muted small plain-list">{rec.missing.map((m) => <li key={m}>{m}</li>)}</ul>
        <div className="row gap">
          <button className="btn sm" onClick={onAdd}>Rejaga ish qo'shish</button>
          <a className="btn sm ghost" href="#/goals">Fokusni tanlash</a>
        </div>
      </section>
    );
  }
  const t = rec.task;
  const running = timer?.task_id === t.id;
  const chain = [t.goal_title, t.project_title].filter(Boolean).join(' → ');
  return (
    <section className="card next-action">
      <p className="label">Hozir nima qilish kerak</p>
      <button className="link-row text" onClick={() => onOpenTask(t.id)}>{t.title}</button>
      {chain && <p className="muted small">{chain}</p>}
      <p className="small why"><span className="muted">Nega:</span> {rec.reason}{t.estimate_min ? ` · ~${minutesLabel(t.estimate_min)}` : ''}</p>
      {rec.note && <p className="small muted">{rec.note}</p>}
      {!running && <button className="btn sm" onClick={async () => { haptic(); await startTimer(t.id); }}>Boshlash</button>}
      {running && <p className="small"><span className="live-dot" aria-hidden="true" /> Taymer ishlayapti</p>}
    </section>
  );
}
