// Markaziy bank kursi: 1 $ = N so'm. Hujjat: https://cbu.uz/ru/arkhiv-kursov-valyut/veb-masteram/
const cache = new Map();

/** Berilgan kundagi rasmiy kurs. Manba javob bermasa yoki javob noto'g'ri bo'lsa null. */
export async function officialRate(day) {
  if (cache.has(day)) return cache.get(day);
  try {
    const r = await fetch(`https://cbu.uz/ru/arkhiv-kursov-valyut/json/USD/${day}/`, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return null;
    const list = await r.json();
    const usd = Array.isArray(list) ? list.find((x) => x.Ccy === 'USD') : null;
    const rate = Number(usd?.Rate) / (Number(usd?.Nominal) || 1);
    if (!(rate >= 1000 && rate <= 1e6)) return null;
    if (cache.size > 400) cache.clear();
    cache.set(day, rate);
    return rate;
  } catch {
    return null;
  }
}
