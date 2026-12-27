import { useCallback, useEffect, useState } from 'react';
import { api, haptic } from '../../api.js';
import { localToday, addDaysLocal } from '../../format.js';
import { targetLabel } from '../../habits/util.js';
import { changed } from '../../spaces.js';
import { SpaceHead, Panel, Kpi } from '../../components/ui.jsx';

const DAYS = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'];

function weekDays(today) {
  const d = new Date(today + 'T12:00:00Z');
  const dow = (d.getUTCDay() + 6) % 7; // dushanba = 0
  return Array.from({ length: 7 }, (_, i) => addDaysLocal(today, i - dow));
}

function streak(h, today) {
  const by = Object.fromEntries((h.last_14 || []).map((x) => [x.day, x]));
  let n = 0;
  let d = by[today]?.status === 'done' ? today : addDaysLocal(today, -1);
  while (by[d]) {
    if (by[d].status === 'done') n++;
    else if (by[d].scheduled && by[d].status !== 'skipped') break;
    d = addDaysLocal(d, -1);
  }
  return n;
}

/** Odatlar: haftalik jadval, bitta bosish bilan belgilash. Tahrirlash eski Odatlar sahifasida. */
export default function HabitsSpace({ space }) {
  const [habits, setHabits] = useState(null);
  const today = localToday();
  const load = useCallback(() => api('habits').then((d) => setHabits(d.habits)).catch(() => setHabits([])), []);
  useEffect(() => { load(); }, [load]);
  const days = weekDays(today);

  async function toggle(h, day, status) {
    if (day > today) return;
    haptic();
    if (status === 'done') await api(`habits/${h.id}/log?day=${day}`, { method: 'DELETE' });
    else await api(`habits/${h.id}/log`, { method: 'POST', body: { status: 'done', day } });
    load();
    changed();
  }

  const list = habits || [];
  const due = list.filter((h) => h.due_today || h.today_status);
  const doneToday = due.filter((h) => h.today_status === 'done').length;
  const week = list.reduce((a, h) => ({ done: a.done + (h.week?.done || 0), target: a.target + (h.week?.target || 0) }), { done: 0, target: 0 });
  const rated = list.filter((h) => h.rate_30 !== null);
  const weakest = [...rated].sort((a, b) => a.rate_30 - b.rate_30)[0];
  const best = [...list].map((h) => ({ h, s: streak(h, today) })).sort((a, b) => b.s - a.s)[0];
  const avg30 = rated.length ? Math.round((rated.reduce((a, h) => a + h.rate_30, 0) / rated.length) * 100) : null;

  return (
    <>
      <SpaceHead space={space} right={<><p className="head-num">{doneToday}<span className="muted"> / {due.length} bugun</span></p><p className="muted small">bosing, belgilanadi</p></>} />
      <div className="kpis">
        <Kpi label="Shu hafta" value={week.target ? `${Math.round((week.done / week.target) * 100)}%` : '—'} sub={`${week.done} / ${week.target} belgi`} />
        <Kpi label="Eng uzun seriya" value={best?.s ? `${best.s} kun` : '—'} sub={best?.s ? best.h.name : ''} />
        <Kpi label="Eng zaif" value={weakest ? weakest.name : '—'} tone="warn" sub={weakest ? `30 kunda ${Math.round(weakest.rate_30 * 100)}%` : ''} />
        <Kpi label="30 kun o'rtacha" value={avg30 === null ? '—' : `${avg30}%`} />
      </div>
      <Panel title="Hafta" right={<a href="#/habits">+ odat · tahrirlash</a>}>
        {habits === null ? <p className="muted small">Yuklanmoqda…</p> : list.length === 0 ? <p className="muted small"><a href="#/habits">Birinchi odatni qo'shing ›</a></p> : (
          <div className="hgrid">
            <div className="hrow head"><span className="hname">Odat</span>{DAYS.map((d) => <span key={d} className="hcell-h">{d}</span>)}<span className="hstreak">seriya</span></div>
            {list.map((h) => {
              const by = Object.fromEntries((h.last_14 || []).map((x) => [x.day, x]));
              return (
                <div key={h.id} className="hrow">
                  <span className="hname"><span className="strong">{h.name}</span><span className="muted small">{targetLabel(h) || ({ daily: 'har kuni', weekdays: 'tanlangan kunlar', times_per_week: `haftasiga ${h.times_per_week} marta` }[h.frequency_type])}</span></span>
                  {days.map((d) => {
                    const st = by[d]?.status;
                    const future = d > today;
                    return (
                      <button key={d} className={`hcell ${st === 'done' ? 'on' : ''} ${future ? 'future' : ''} ${by[d] && !by[d].scheduled ? 'off' : ''}`}
                        disabled={future} onClick={() => toggle(h, d, st)} aria-label={`${h.name}, ${d}${st === 'done' ? ', bajarilgan' : ''}`}>
                        {st === 'done' ? '✓' : ''}
                      </button>
                    );
                  })}
                  <span className="hstreak">{streak(h, today)} kun</span>
                </div>
              );
            })}
          </div>
        )}
      </Panel>
      <p className="muted small">Odat shu yerda yoki Bugungi ishlarda bitta bosish bilan belgilanadi. Bajarilmagan kun uchun hech narsa so'ralmaydi.</p>
    </>
  );
}
