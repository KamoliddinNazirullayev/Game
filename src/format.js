const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const WEEKDAYS = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];

/** 'YYYY-MM-DD' yoki Date -> "20-dekabr, yakshanba" */
export function longDate(d = new Date()) {
  const date = typeof d === 'string' ? new Date(isoDay(d) + 'T12:00:00') : d;
  return `${date.getDate()}-${MONTHS[date.getMonth()]}, ${WEEKDAYS[date.getDay()]}`;
}

export function dateTime(iso) {
  const d = new Date(iso);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()}-${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
}

const group = (n, digits) => {
  const [int, frac] = Math.abs(n).toFixed(digits).split('.');
  const g = int.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  const trimmed = frac ? frac.replace(/0+$/, '') : '';
  return `${n < 0 ? '−' : ''}${g}${trimmed ? ',' + trimmed : ''}`;
};

export function minutesToClock(m) {
  const v = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
}

export function clockToMinutes(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s).trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Metrika qiymati foydalanuvchi ko'radigan ko'rinishda, birligi bilan. */
export function formatValue(metric, value, { withUnit = true } = {}) {
  if (value === null || value === undefined) return '—';
  if (metric.value_type === 'time_of_day') return minutesToClock(value);
  const digits = metric.value_type === 'money' ? 2 : 2;
  const s = group(Number(value), digits);
  if (metric.value_type === 'scale') return `${s}/10`;
  return withUnit && metric.unit ? `${s} ${metric.unit}` : s;
}

/** Ikki qiymat orasidagi o'zgarish: matn va yo'nalishga ko'ra ijobiy/salbiy. */
export function formatDelta(metric, current, previous) {
  if (current === null || current === undefined || previous === null || previous === undefined) return null;
  const d = Number(current) - Number(previous);
  if (d === 0) return { text: "o'zgarmadi", tone: 'flat' };
  let text;
  if (metric.value_type === 'time_of_day') {
    const mins = Math.round(d);
    text = `${mins > 0 ? '+' : '−'}${Math.abs(mins)} daq`;
  } else {
    text = `${d > 0 ? '+' : '−'}${group(Math.abs(d), 2)}${metric.unit && metric.value_type !== 'scale' ? ' ' + metric.unit : ''}`;
  }
  const tone = metric.direction === 'range' ? 'flat' : (d > 0) === (metric.direction === 'up') ? 'good' : 'bad';
  return { text, tone };
}

/** Sana qiymatini 'YYYY-MM-DD' ga keltiradi: vaqt qo'shilgan satr yoki Date kelsa ham buzilmaydi. */
export function isoDay(v) {
  if (!v) return v;
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  return String(v).slice(0, 10);
}

export function shortDate(iso) {
  const d = new Date(isoDay(iso) + 'T12:00:00');
  return `${d.getDate()}-${MONTHS[d.getMonth()]}`;
}

export function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** '2027-12-31' -> "31-dekabr 2027" */
export function dateWithYear(iso) {
  const d = new Date(isoDay(iso) + 'T12:00:00');
  return `${d.getDate()}-${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** 80 -> "1 soat 20 daq" */
export function minutesLabel(m) {
  const v = Math.max(0, Math.round(m || 0));
  const h = Math.floor(v / 60), mm = v % 60;
  if (!h) return `${mm} daq`;
  return mm ? `${h} soat ${mm} daq` : `${h} soat`;
}

export function addDaysLocal(iso, n) {
  const d = new Date(isoDay(iso) + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Muddat yorlig'i: "Bugun", "Ertaga", "Kecha", yoki "24-dekabr" */
export function dueLabel(rawIso, rawToday = localToday()) {
  if (!rawIso) return '';
  const iso = isoDay(rawIso);
  const todayIso = isoDay(rawToday) || localToday();
  if (iso === todayIso) return 'Bugun';
  if (iso === addDaysLocal(todayIso, 1)) return 'Ertaga';
  if (iso === addDaysLocal(todayIso, -1)) return 'Kecha';
  return iso.slice(0, 4) === todayIso.slice(0, 4) ? shortDate(iso) : dateWithYear(iso);
}
