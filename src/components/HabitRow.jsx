import { api, haptic } from '../api.js';
import { frequencyLabel, targetLabel, rateLabel } from '../habits/util.js';

const CHECK = <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" /></svg>;

/** Odat qatori: bugun uchun belgilash, chastota, hafta holati va so'nggi 7 kun. */
export default function HabitRow({ habit: h, onOpen, onChanged }) {
  const done = h.today_status === 'done';
  const skipped = h.today_status === 'skipped';

  async function toggle(e) {
    e.stopPropagation();
    haptic();
    const r = done
      ? await api(`habits/${h.id}/log`, { method: 'DELETE' })
      : await api(`habits/${h.id}/log`, { method: 'POST', body: { status: 'done' } });
    onChanged?.(r.habit);
  }

  const meta = [
    frequencyLabel(h),
    targetLabel(h) && `${done && h.today_value !== null ? `${h.today_value} / ` : ''}${targetLabel(h)}`,
    h.frequency_type === 'times_per_week' && `Bu hafta ${h.week.done}/${h.week.target}`,
    skipped && "Bugun o'tkazildi",
    rateLabel(h.rate_30) && `30 kun: ${rateLabel(h.rate_30)}`,
  ].filter(Boolean);

  return (
    <div className={`task-row habit-row ${done ? 'done' : ''}`} onClick={() => onOpen?.(h)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen?.(h)}>
      <button className={`checkbox round ${done ? 'on' : ''}`} onClick={toggle} aria-label={done ? 'Belgini olib tashlash' : 'Bugun bajarildi'} aria-pressed={done}>
        {done && CHECK}
      </button>
      <div className="grow">
        <div className="task-title">{h.name}</div>
        <div className="muted small task-meta">{meta.join(' · ')}</div>
      </div>
      <Dots days={h.last_14.slice(-7)} />
    </div>
  );
}

export function Dots({ days }) {
  return (
    <div className="dots" aria-hidden="true">
      {days.map((d) => <span key={d.day} className={`dot ${d.status || (d.scheduled ? 'open' : 'off')}`} />)}
    </div>
  );
}
