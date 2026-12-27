import { useEffect, useState } from 'react';
import { api } from './api.js';

// Bo'limlar ro'yxati butun ilova bo'ylab bitta: menyu, sahifalar va tez qo'shish bir manbadan o'qiydi
let cache = null;
let totals = { open: 0, today: 0 };
/** Ko'rsatish valyutasi: Finance sozlamasidan (standart so'm) va oxirgi kurs. */
const display = { currency: 'uzs', rate: null };
export const displayInfo = () => display;
const listeners = new Set();

export const spaceTotals = () => totals;

export async function reloadSpaces() {
  try {
    const d = await api('spaces');
    cache = d.spaces;
    totals = d.totals || totals;
    display.rate = Number(d.rate) || null;
    display.currency = cache.find((s) => s.kind === 'finance')?.settings?.currency || 'uzs';
  } catch {
    cache = cache || [];
  }
  listeners.forEach((fn) => fn(cache));
  return cache;
}

export function useSpaces() {
  const [list, setList] = useState(cache);
  useEffect(() => {
    listeners.add(setList);
    if (!cache) reloadSpaces();
    const onChange = () => reloadSpaces();
    window.addEventListener('lifeos:changed', onChange);
    return () => { listeners.delete(setList); window.removeEventListener('lifeos:changed', onChange); };
  }, []);
  return list;
}

export const GROUPS = [['ish', 'Ish'], ['hayot', 'Hayot'], ['baza', 'Baza']];

export const KIND_LABEL = {
  agency: 'agentlik', product: 'mahsulot', content: 'kontent', launch: 'yangi loyiha', finance: 'shaxsiy hamyon',
  habits: 'har kungi odatlar', goals: 'yil maqsadlari', family: 'kichik va sodda', tools: 'shablonlar va hujjatlar',
  learning: "o'rganish yo'li", basic: "oddiy bo'lim", prayer: 'namoz va qazo',
};

/** Bugungi ishlar, vazifa qo'shish va boshqalar shu bo'limlarga vazifa biriktiradi (odat, maqsad, moliya o'z ma'lumotiga ega). */
export const TASK_KINDS = ['agency', 'product', 'content', 'launch', 'family', 'learning', 'tools', 'basic', 'finance'];

/** Changed hodisasi: boshqa ekranlar (menyu soni, Bugun) yangilanadi. */
export function changed() {
  window.dispatchEvent(new Event('lifeos:changed'));
}

export { findSpace, parseQuick } from './quick.js';

/** O'zbekcha qo'shimcha: nom oxiri lotin harfi bo'lmasa yoki inglizcha bo'lsa ham apostrof bilan: "Finance'dan". */
export function suffix(name, suf) {
  return `${name}'${suf}`;
}

/** Hisobotdagi summa (dollar ekvivalentida saqlangan): so'm rejimida oxirgi kurs bilan so'mda ko'rsatiladi. */
export function money(v, opts = {}) {
  if (display.currency === 'uzs' && display.rate) {
    const n = (Number(v) || 0) * display.rate;
    return `${n < 0 ? '\u2212' : opts.sign && n > 0 ? '+' : ''}${som(Math.abs(n))}`;
  }
  return usd(v, opts);
}

/** Aniq dollar summa (asl valyutasi dollar bo'lganda). */
export function usd(v, { sign = false } = {}) {
  const n = Number(v) || 0;
  const abs = Math.abs(Math.round(n)).toLocaleString('ru-RU').replace(/\u00a0/g, ' ');
  const pre = n < 0 ? '\u2212' : sign && n > 0 ? '+' : '';
  return `${pre}$${abs}`;
}

export function num(v) {
  return Math.round(Number(v) || 0).toLocaleString('ru-RU').replace(/\u00a0/g, ' ');
}

export function monthName(month) {
  const names = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
  const [y, m] = month.split('-').map(Number);
  return `${names[m - 1]} ${y}`;
}

export const CURRENCY_LABEL = { usd: '$', uzs: "so'm" };
export const METHOD_LABEL = { cash: 'naqd', bank: 'naqdsiz' };

/** So'm: 1 500 000 so'm */
export function som(v) {
  return `${Math.round(Number(v) || 0).toLocaleString('ru-RU').replace(/\u00a0/g, ' ')} so'm`;
}

/** Asl valyutadagi summa. */
export function amountText(v, currency, opts) {
  return currency === 'uzs' ? (opts?.sign && v > 0 ? '+' : '') + som(v) : money(v, opts);
}
