const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const WEEKDAYS = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];

/** 'YYYY-MM-DD' yoki Date -> "20-dekabr, yakshanba" */
export function longDate(d = new Date()) {
  const date = typeof d === 'string' ? new Date(d + 'T12:00:00') : d;
  return `${date.getDate()}-${MONTHS[date.getMonth()]}, ${WEEKDAYS[date.getDay()]}`;
}

export function dateTime(iso) {
  const d = new Date(iso);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()}-${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
}
