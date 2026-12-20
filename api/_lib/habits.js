import { addDays } from './time.js';

/** ISO hafta kuni: 1 = dushanba … 7 = yakshanba. */
export function isoDow(day) {
  const d = new Date(day + 'T12:00:00Z').getUTCDay();
  return d === 0 ? 7 : d;
}

/** Hafta dushanbadan boshlanadi. */
export function weekStart(day) {
  return addDays(day, 1 - isoDow(day));
}

/** Shu kuni odat rejada bormi (times_per_week uchun har kuni mumkin). */
export function isScheduled(habit, day) {
  if (day < habit.started_on) return false;
  if (habit.frequency_type === 'weekdays') return (habit.weekdays || []).includes(isoDow(day));
  return true;
}

/**
 * Odatning neytral xulosasi: bugungi holat, joriy hafta va so'nggi 30 kunlik izchillik.
 * Streak, ball yoki jazo yo'q: faqat fakt va foiz.
 * logs: { 'YYYY-MM-DD': { status, value } }
 */
export function summarize(habit, logs, today) {
  const todayLog = logs[today] || null;
  const ws = weekStart(today);
  let weekDone = 0;
  let weekScheduled = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i);
    const sched = isScheduled(habit, d);
    // Kunlik/hafta kunlari: faqat rejadagi kunlar hisoblanadi, aks holda "2/1" kabi natija chiqadi
    if (logs[d]?.status === 'done' && (sched || habit.frequency_type === 'times_per_week')) weekDone++;
    if (habit.frequency_type !== 'times_per_week' && sched) weekScheduled++;
  }
  const weekTarget = habit.frequency_type === 'times_per_week' ? habit.times_per_week : weekScheduled;

  let dueToday;
  if (today < habit.started_on || todayLog) dueToday = false;
  else if (habit.frequency_type === 'times_per_week') dueToday = weekDone < habit.times_per_week;
  else dueToday = isScheduled(habit, today);

  return {
    today_status: todayLog?.status || null,
    today_value: todayLog?.value ?? null,
    due_today: dueToday,
    week: { done: weekDone, target: weekTarget },
    rate_30: rate30(habit, logs, today),
    last_14: Array.from({ length: 14 }, (_, i) => {
      const d = addDays(today, i - 13);
      return { day: d, status: logs[d]?.status || null, scheduled: isScheduled(habit, d) };
    }),
  };
}

/**
 * So'nggi 30 kunlik izchillik, 0..1, ma'lumot yetarli bo'lmasa null.
 * Kunlik/hafta kunlari: bajarilgan / rejadagi kunlar. "O'tkazildi" deb belgilangan kunlar va
 * hali tugamagan bugun (agar bajarilmagan bo'lsa) maxrajga kirmaydi.
 * Haftada N marta: faqat to'liq o'tgan haftalar (so'nggi 4 ta), har biri min(bajarilgan, N) / N.
 */
export function rate30(habit, logs, today) {
  if (habit.frequency_type === 'times_per_week') {
    const n = habit.times_per_week;
    let sum = 0;
    let weeks = 0;
    const current = weekStart(today);
    for (let w = 1; w <= 4; w++) {
      const start = addDays(current, -7 * w);
      if (start < habit.started_on) break;
      let done = 0;
      for (let i = 0; i < 7; i++) if (logs[addDays(start, i)]?.status === 'done') done++;
      sum += Math.min(done, n) / n;
      weeks++;
    }
    return weeks ? sum / weeks : null;
  }
  let scheduled = 0;
  let done = 0;
  for (let i = 0; i < 30; i++) {
    const d = addDays(today, -i);
    if (!isScheduled(habit, d)) continue;
    const s = logs[d]?.status;
    if (s === 'skipped') continue;
    if (d === today && s !== 'done') continue;
    scheduled++;
    if (s === 'done') done++;
  }
  return scheduled ? done / scheduled : null;
}
