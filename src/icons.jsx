// Chiziqli ikonkalar (emoji o'rniga): bir xil qalinlik, joriy rangni oladi
const base = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };

export const IconToday = () => (
  <svg {...base}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
);
export const IconTasks = () => (
  <svg {...base}><path d="M9 6h11M9 12h11M9 18h11" /><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2" /></svg>
);
export const IconGoals = () => (
  <svg {...base}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></svg>
);
export const IconAreas = () => (
  <svg {...base}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>
);
export const IconReview = () => (
  <svg {...base}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>
);
export const IconSettings = () => (
  <svg {...base}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
);
export const IconSidebar = () => (
  <svg {...base}><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9.5 4v16" /></svg>
);
export const IconBack = () => (
  <svg {...base}><path d="M15 18l-6-6 6-6" /></svg>
);

// Finance: yozuv turlari va amallar uchun ikonkalar
const MONEY_PATHS = {
  in: 'M17 7L7 17M8 17H7V8.5M7 17h8.5',
  out: 'M7 17L17 7M8.5 7H17v8.5',
  swap: 'M4 9h15M15.5 5.5L19 9M20 15H5M8.5 18.5L5 15',
  exchange: 'M4 10a8 8 0 0 1 14-3.5L20 9M20 4.5V9h-4.5M20 14a8 8 0 0 1-14 3.5L4 15M4 19.5V15h4.5',
  debt: 'M3 7h18v10H3zM12 9.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4M6 10v4M18 10v4',
  minus: 'M6 12h12',
  bill: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  food: 'M7 3v7a2 2 0 0 0 4 0V3M9 12v9M16 3c-1.7 1.4-2.5 4-2.5 7H16zM16 10v11',
  car: 'M4 16v-3.5l2-5.5h12l2 5.5V16zM4 12.5h16M6 16v2.5M18 16v2.5M7.5 14.3h.01M16.5 14.3h.01',
  bag: 'M5 8h14l-1 13H6zM9 10V7a3 3 0 0 1 6 0v3',
  cup: 'M5 9h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 11h1.5a2.5 2.5 0 0 1 0 5H16M8.5 3v2.5M12.5 3v2.5',
  home: 'M4 11l8-7 8 7v9h-5.5v-6h-5v6H4z',
  heart: 'M12 20S4 15 4 9.3A4.2 4.2 0 0 1 12 7.4a4.2 4.2 0 0 1 8 1.9C20 15 12 20 12 20z',
  sport: 'M7 7v10M17 7v10M4 9.5v5M20 9.5v5M7 12h10',
  book: 'M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z',
  play: 'M4 5h16v14H4zM10.5 9.2v5.6l4.5-2.8z',
  repeat: 'M4 11a7 7 0 0 1 12-4.5L19 9M19 4.5V9h-4.5M20 13a7 7 0 0 1-12 4.5L5 15M5 19.5V15h4.5',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4.5 20.5a7.5 7.5 0 0 1 15 0',
};
const CATEGORY_ICON = {
  Ovqat: 'food', Taksi: 'car', Kiyim: 'bag', Xarid: 'bag', 'Xarid va kiyim': 'bag', Uchrashuv: 'cup', Uy: 'home', Oila: 'heart',
  Sport: 'sport', "Ta'lim": 'book', 'Dam olish': 'play', Obunalar: 'repeat', Shaxsiy: 'user',
};
export const IconMoney = ({ name }) => <svg {...base} width="20" height="20"><path d={MONEY_PATHS[name] || MONEY_PATHS.bill} /></svg>;
/** Pul yozuviga mos ikonka: tur (qarz, o'tkazma, kirim) yoki xarajat kategoriyasi. */
export function entryIcon(e) {
  if (e.kind?.startsWith('debt')) return 'debt';
  if (e.kind?.startsWith('exchange')) return 'exchange';
  if (e.kind === 'transfer_in' || e.kind === 'income') return 'in';
  if (e.kind === 'transfer_out') return 'out';
  return CATEGORY_ICON[e.category] || 'bill';
}
