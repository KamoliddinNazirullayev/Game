import { addDaysLocal } from '../format.js';

export const WEEKDAYS = [[1, 'Du'], [2, 'Se'], [3, 'Ch'], [4, 'Pa'], [5, 'Ju'], [6, 'Sh'], [7, 'Ya']];

export function isoDow(day) {
  const d = new Date(day + 'T12:00:00Z').getUTCDay();
  return d === 0 ? 7 : d;
}

export function isScheduled(h, day) {
  if (day < h.started_on) return false;
  if (h.frequency_type === 'weekdays') return (h.weekdays || []).includes(isoDow(day));
  return true;
}

export function frequencyLabel(h) {
  if (h.frequency_type === 'weekdays') return WEEKDAYS.filter(([n]) => h.weekdays?.includes(n)).map(([, l]) => l).join(', ');
  if (h.frequency_type === 'times_per_week') return `Haftada ${h.times_per_week} marta`;
  return 'Har kuni';
}

export function targetLabel(h) {
  if (h.target_value === null || h.target_value === undefined) return '';
  return `${h.target_value}${h.unit ? ` ${h.unit}` : ''}`;
}

export function rateLabel(rate) {
  return rate === null || rate === undefined ? null : `${Math.round(rate * 100)}%`;
}

/** Dushanbadan boshlanadigan oxirgi `weeks` hafta, har biri 7 kun. */
export function weekGrid(today, weeks = 8) {
  const start = addDaysLocal(today, 1 - isoDow(today) - 7 * (weeks - 1));
  return Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, i) => addDaysLocal(start, w * 7 + i)));
}
