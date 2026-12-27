import { useCallback, useEffect, useState } from 'react';
import { api, haptic } from '../api.js';
import { longDate, minutesLabel } from '../format.js';
import { useTimer, useElapsed, startTimer, stopTimer } from '../timer.js';
import { useSpaces, changed, money } from '../spaces.js';
import { AddLine, useAddTask, TaskList, Panel, SpaceChip } from '../components/ui.jsx';
import Sheet from '../components/Sheet.jsx';
import { TodayPrayers } from './space/Prayer.jsx';
import { buildRoad } from './space/Learning.jsx';

const CHECK = <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2.2" /></svg>;
const BIG = 30; // daqiqa: shundan katta ish "katta ish" hisoblanadi

/** Eng muhim ish: rejada belgilangan asosiy ish, bo'lmasa eng yuqori ustuvor va eng katta ish. */
export function pickMain(tasks, plan) {
  const open = tasks.filter((t) => t.status !== 'done');
  const mit = (plan?.items || []).find((i) => i.is_mit && i.status !== 'done');
  if (mit) return open.find((t) => t.id === mit.id) || mit;
  const running = open.find((t) => t.status === 'in_progress');
  if (running) return running;
  return [...open].sort((a, b) => a.priority - b.priority || (b.estimate_min || 0) - (a.estimate_min || 0) || a.id - b.id)[0] || null;
}

export default function TodayHub() {
  const spaces = useSpaces() || [];
  const [tasks, setTasks] = useState(null);
  const [plan, setPlan] = useState(null);
  const [today, setToday] = useState(null);
  const [doneToday, setDoneToday] = useState([]);
  const [habits, setHabits] = useState(null);
  const [side, setSide] = useState({});
  const [picking, setPicking] = useState(false);

  const load = useCallback(() => {
    api('tasks?view=today').then((d) => { setTasks(d.tasks); setToday(d.today); }).catch(() => setTasks([]));
    api('tasks?view=done').then((d) => setDoneToday(d.tasks.filter((t) => t.completed_at && new Date(t.completed_at).toDateString() === new Date().toDateString()))).catch(() => {});
    api('plan').then(setPlan).catch(() => setPlan(null));
    api('habits').then((d) => setHabits(d.habits)).catch(() => setHabits([]));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    window.addEventListener('lifeos:changed', load);
    return () => window.removeEventListener('lifeos:changed', load);
  }, [load]);

  // O'ng ustun: Bilim, Oila, Pul. Bo'limlar topilgach yuklanadi.
  const learning = spaces.find((s) => s.kind === 'learning');
  const family = spaces.find((s) => s.kind === 'family');
  const finance = spaces.find((s) => s.kind === 'finance');
  const prayerSp = spaces.find((s) => s.kind === 'prayer');
  const [prayer, setPrayer] = useState(null);
  useEffect(() => {
    if (prayerSp) api('prayer').then(setPrayer).catch(() => setPrayer(null));
  }, [prayerSp?.id, prayerSp?.settings]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (learning) {
      Promise.all([api(`items?space_id=${learning.id}&kind=stage`), api(`items?space_id=${learning.id}&kind=lesson`)])
        .then(([st, ls]) => setSide((x) => ({ ...x, step: buildRoad(st.items, ls.items).current || null }))).catch(() => {});
    }
    if (family) api(`items?space_id=${family.id}&kind=date`).then((d) => setSide((x) => ({ ...x, dates: d.items }))).catch(() => {});
    if (finance) api(`money?space_id=${finance.id}`).then((d) => setSide((x) => ({ ...x, balance: d.balance }))).catch(() => {});
  }, [learning?.id, family?.id, finance?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = useAddTask({ defaultWhen: 'today' });
  const main = tasks ? pickMain(tasks, plan) : null;
  const rest = (tasks || []).filter((t) => t.id !== main?.id);

  // Bo'limlar bo'yicha guruhlash (menyu tartibida), bo'limsizlari oxirida
  const groups = [];
  for (const s of spaces) {
    const list = rest.filter((t) => t.space_id === s.id);
    if (list.length) groups.push({ space: s, list });
  }
  const loose = rest.filter((t) => !t.space_id || !spaces.some((s) => s.id === t.space_id));
  if (loose.length) groups.push({ space: null, list: loose });
  const bigCount = (tasks || []).filter((t) => (t.estimate_min || 0) > BIG).length;

  async function choose(t) {
    setPicking(false);
    haptic();
    // Avvalgi asosiy ishlar oddiyga, tanlangani asosiyga
    for (const i of (plan?.items || []).filter((x) => x.is_mit && x.id !== t.id)) {
      await api(`plan/items/${i.id}`, { method: 'PATCH', body: { is_mit: false } }).catch(() => {});
    }
    await api('plan/items', { method: 'POST', body: { task_id: t.id, is_mit: true } }).catch(() => {});
    load();
  }

  const todays = (habits || []).filter((h) => h.due_today || h.today_status);
  async function toggleHabit(h) {
    haptic();
    if (h.today_status === 'done') await api(`habits/${h.id}/log`, { method: 'DELETE' });
    else await api(`habits/${h.id}/log`, { method: 'POST', body: { status: 'done' } });
    load();
    changed();
  }

  const nextDate = upcomingDate(side.dates, today);
  const allDone = tasks && tasks.length === 0 && doneToday.length > 0;

  return (
    <div className="hub">
      <header className="hub-head">
        <div>
          <p className="eyebrow">{longDate(new Date())}</p>
          <h1>Bugungi ishlar</h1>
        </div>
        {doneToday.length > 0 && <span className="muted small">Bugun {doneToday.length} ta ish bajarildi</span>}
      </header>

      <AddLine placeholder="Miyangizdagini yozing… masalan: Sarvar akaga yozish #synonym 10 daq" onSubmit={add} />

      <div className="hub-grid">
        <div className="hub-col">
          {tasks === null ? <div className="card"><p className="muted">Yuklanmoqda…</p></div> : main ? (
            <MainCard task={main} space={spaces.find((s) => s.id === main.space_id)} canPick={rest.length > 0} onPick={() => setPicking(true)} onChanged={load} />
          ) : (
            <section className="card main-card empty">
              <p className="main-eyebrow">{allDone ? 'Bugungi ishlar tugadi' : 'Bugun uchun ish yo\u2018q'}</p>
              <p className="main-title">{allDone ? 'Yaxshi kun bo\u2018ldi. Ertangi ishlarni yozib qo\u2018ying.' : 'Yuqoriga bitta ish yozing yoki bo\u2018limlardan tanlang.'}</p>
              <a className="btn ghost sm" href="#/review/daily">Kunni yakunlash</a>
            </section>
          )}

          {groups.length > 0 && (
            <Panel title="Yo'nalishlar bo'yicha" right={`katta ish ${bigCount} ta · kuniga 3 tadan ko'p emas`}>
              {groups.map(({ space, list }) => (
                <div key={space?.id || 'none'} className="hub-group">
                  <p className="group-label">{space ? <SpaceChip space={space} size={18} /> : null}{space ? space.name : 'Umumiy'}</p>
                  <TaskList tasks={list} today={today} onChanged={load} />
                </div>
              ))}
            </Panel>
          )}
          {doneToday.length > 0 && (
            <Panel title="Bajarildi" right={`${doneToday.length} ta`}>
              <TaskList tasks={doneToday} today={today} onChanged={load} />
            </Panel>
          )}
          <a className="muted-link" href="#/review/daily">Kunni yakunlash ›</a>
        </div>

        <div className="hub-col side">
          {prayer?.setup?.ready && (
            <Panel title="Namoz" right={<a href={`#/s/${prayerSp.key}`}>{prayer.left.toLocaleString('ru-RU').replace(/\u00a0/g, ' ')} qazo ›</a>}>
              <div style={{ '--c': prayerSp.color }}><TodayPrayers state={prayer} onState={setPrayer} compact /></div>
            </Panel>
          )}
          <Panel title="Odatlar" right={todays.length ? `${todays.filter((h) => h.today_status === 'done').length} / ${todays.length}` : <a href="#/s/habits">ochish ›</a>}>
            {habits === null ? <p className="muted small">Yuklanmoqda…</p> : todays.length === 0 ? (
              <p className="muted small">{habits.length ? "Bugun rejada odat yo'q." : <a href="#/s/habits">Odat qo'shish ›</a>}</p>
            ) : (
              <div className="habit-chips">
                {todays.map((h) => {
                  const on = h.today_status === 'done';
                  return (
                    <button key={h.id} className={`glass habit-chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => toggleHabit(h)}>
                      {on && CHECK}{h.name}
                    </button>
                  );
                })}
              </div>
            )}
          </Panel>
          {learning && (
            <a className="card quiet-line" href={`#/s/${learning.key}`}>
              <span className="muted small">{learning.name} · keyingi qadam</span>
              <span>{side.step ? `${side.step.n}. ${side.step.type === 'test' ? `Sinov: ${side.step.title}` : side.step.title}` : "Yo'l tugadi"} ›</span>
            </a>
          )}
          {family && nextDate && (
            <Panel title={family.name} right={<a href={`#/s/${family.key}`}>ochish ›</a>}>
              <div className="money-line"><span>{nextDate.title}</span><span className="muted">{nextDate.days === 0 ? 'bugun' : `${nextDate.days} kun`}</span></div>
            </Panel>
          )}
          {finance && side.balance !== undefined && (
            <Panel title="Pul" right={<a href={`#/s/${finance.key}`}>{finance.name} ›</a>}>
              <div className="money-line big"><b>{money(side.balance)}</b><span className="muted small">shaxsiy qoldiq</span></div>
            </Panel>
          )}
        </div>
      </div>

      {picking && (
        <Sheet title="Eng muhim ishni tanlang" onClose={() => setPicking(false)}>
          <ul className="pick">
            {rest.map((t) => (
              <li key={t.id}><button onClick={() => choose(t)}>
                <SpaceChip space={spaces.find((s) => s.id === t.space_id)} size={22} />
                <span className="grow">{t.title}</span>
                {t.estimate_min && <span className="muted small">{minutesLabel(t.estimate_min)}</span>}
              </button></li>
            ))}
          </ul>
        </Sheet>
      )}
    </div>
  );
}

export function MainCard({ task: t, space, canPick, onPick, onChanged }) {
  const timer = useTimer();
  const running = timer?.task_id === t.id;
  const elapsed = useElapsed(running ? timer.started_at : null);
  async function toggleTimer() {
    haptic();
    if (running) await stopTimer();
    else await startTimer(t.id);
    onChanged();
  }
  async function done() {
    haptic('medium');
    if (running) await stopTimer();
    await api(`tasks/${t.id}`, { method: 'PATCH', body: { status: 'done' } });
    onChanged();
    changed();
  }
  return (
    <section className={`card main-card ${running ? 'running' : ''}`} style={{ '--c': space?.color || 'var(--accent)' }}>
      <div className="row main-meta">
        {space && <SpaceChip space={space} size={26} />}
        <span className="main-eyebrow">{space ? `${space.name} · ` : ''}eng muhim ish</span>
        {t.estimate_min && <span className="muted small push">~{minutesLabel(t.estimate_min)}</span>}
      </div>
      <p className="main-title">{t.title}</p>
      {t.description && <p className="main-why">{t.description}</p>}
      <div className="row main-actions">
        <button className="btn main-go" onClick={toggleTimer}>{running ? `To'xtatish · ${elapsed}` : '▶  Boshlash'}</button>
        <button className="btn ghost" onClick={done}>Bajarildi</button>
        {canPick && <button className="link-btn" onClick={onPick}>Boshqasini tanlash</button>}
      </div>
    </section>
  );
}

/** Eng yaqin muhim sana (har yili takrorlanadi), 14 kun ichida. */
export function upcomingDate(dates, today) {
  if (!dates?.length || !today) return null;
  const t = new Date(today + 'T12:00:00Z');
  let best = null;
  for (const d of dates) {
    if (!d.day) continue;
    const [, m, dd] = d.day.split('-').map(Number);
    let next = new Date(Date.UTC(t.getUTCFullYear(), m - 1, dd, 12));
    if (d.format !== 'once' && next < t) next = new Date(Date.UTC(t.getUTCFullYear() + 1, m - 1, dd, 12));
    if (d.format === 'once') next = new Date(d.day + 'T12:00:00Z');
    const days = Math.round((next - t) / 86400000);
    if (days >= 0 && days <= 14 && (!best || days < best.days)) best = { title: d.title, days };
  }
  return best;
}
