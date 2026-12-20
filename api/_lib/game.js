export const AREAS = [
  { key: 'ish', name: 'Ish', icon: '💼' },
  { key: 'moliya', name: 'Moliya', icon: '💰' },
  { key: 'sport', name: 'Sport', icon: '🏋️' },
  { key: 'oqish', name: "O'qish", icon: '📚' },
  { key: 'hayot', name: 'Hayot', icon: '🌱' },
  { key: 'fikrlash', name: 'Fikrlash', icon: '🧠' },
  { key: 'muhit', name: 'Muhit', icon: '🤝' },
];
export const AREA_KEYS = AREAS.map((a) => a.key);
export const QUEST_XP = { 1: 10, 2: 25, 3: 50, 4: 100 };
export const CHECKIN_XP = 15;
export const TZ = 'Asia/Tashkent';

// Level L uchun jami XP chegarasi: 50 * L * (L - 1) -> 0, 100, 300, 600, 1000 ...
export function levelInfo(xp, scale = 1) {
  const x = Math.max(0, xp) / scale;
  const level = Math.floor((1 + Math.sqrt(1 + x / 12.5)) / 2);
  const from = 50 * level * (level - 1) * scale;
  const to = 50 * (level + 1) * level * scale;
  return { level, xp, from, to, progress: (xp - from) / (to - from) };
}

export function today(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
}

export function addDays(day, n) {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Streak: haftasiga 1 ta o'tkazib yuborilgan kun "muzlatish" bilan kechiriladi
export function streak(days, todayStr) {
  const set = new Set(days);
  let cur = set.has(todayStr) ? todayStr : addDays(todayStr, -1);
  let count = 0, lastFreeze = null;
  for (let i = 0; i < 400; i++) {
    if (set.has(cur)) { count++; }
    else {
      const canFreeze = count > 0 && (lastFreeze === null || dayDiff(cur, lastFreeze) >= 7) && set.has(addDays(cur, -1));
      if (!canFreeze) break;
      lastFreeze = cur;
    }
    cur = addDays(cur, -1);
  }
  return count;
}

function dayDiff(a, b) {
  return Math.abs((new Date(a) - new Date(b)) / 86400000);
}
