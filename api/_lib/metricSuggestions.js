// v2.0 spec (bo'lim 2.2, 2.3): dekabr 2026 auditida foydalanuvchi o'zi aytgan raqamlar.
// Avtomatik kiritilmaydi: foydalanuvchi qiymatni tekshirib tasdiqlasa, metrika va birinchi qiymat yaratiladi.
export const METRIC_SUGGESTIONS = [
  { key: 'cash-usd', area: 'finance', name: 'Naqd pul', unit: 'USD', value_type: 'money', direction: 'up', frequency: 'weekly', value: 600, source: 'Naqd: taxminan $600' },
  { key: 'card-uzs', area: 'finance', name: 'Bank kartasi', unit: "so'm", value_type: 'money', direction: 'up', frequency: 'weekly', value: 500000, source: "Bank kartasi: taxminan 500 000 so'm" },
  { key: 'tbc-loan', area: 'finance', name: 'TBC krediti qoldig\u2018i', unit: "so'm", value_type: 'money', direction: 'down', frequency: 'monthly', value: 5000000, target_value: 0, source: "TBC krediti: taxminan 5 000 000 so'm" },
  { key: 'debt-olloyor', area: 'finance', name: 'Olloyorga qarz', unit: "so'm", value_type: 'money', direction: 'down', frequency: 'monthly', value: 400000, target_value: 0, source: "Olloyorga qarz: 400 000 so'm" },
  { key: 'rent', area: 'finance', name: 'Ijara', unit: 'USD/oy', value_type: 'money', direction: 'down', frequency: 'monthly', value: 200, source: 'Ijara: taxminan $200/oy' },
  { key: 'net-income', area: 'business', name: 'Shaxsiy sof daromad', unit: 'USD/oy', value_type: 'money', direction: 'up', frequency: 'monthly', value: 1000, source: "O'rtacha shaxsiy sof daromad: taxminan $1,000/oy" },
  { key: 'clients', area: 'business', name: 'Synonym faol mijozlar', unit: 'mijoz', value_type: 'number', direction: 'up', frequency: 'monthly', value: 4, source: 'Mijozlar: Sayyoh, Booking, Mercury, Travels Park' },
  { key: 'weight', area: 'health', name: 'Vazn', unit: 'kg', value_type: 'number', direction: 'up', frequency: 'weekly', value: 70, source: "Bo'y 185 sm, vazn taxminan 70 kg; sog'lom vazn qo'shish istagi" },
];
