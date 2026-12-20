export const DEFAULT_TZ = 'Asia/Tashkent';

/** Berilgan vaqt zonasidagi bugungi sana, 'YYYY-MM-DD'. */
export function today(tz = DEFAULT_TZ, d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d);
}

export function addDays(day, n) {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
