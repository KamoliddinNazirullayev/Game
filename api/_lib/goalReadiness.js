// Faol fokusga o'tishdan oldingi tekshiruv (v2.0, bo'lim 5): yetishmagan narsa ro'yxat bo'lib qaytadi.
// Ma'lumot to'liq bo'lmagan maqsad "to'liq emas" deb ko'rsatiladi, progress o'ylab topilmaydi.
export const READINESS_LABELS = {
  outcome: 'Aniq natija (nom)',
  measure: "O'lchov usuli yoki metrika",
  baseline: "Boshlang'ich qiymat",
  target: 'Maqsad qiymat',
  deadline: "Muddat yoki ko'rib chiqish sanasi",
  next_step: 'Kamida bitta loyiha yoki ochiq vazifa',
};

export function readiness(g) {
  const missing = [];
  if (!g.title || !String(g.title).trim()) missing.push('outcome');
  if (!g.metric_id && !(g.measure && String(g.measure).trim())) missing.push('measure');
  if (g.baseline_value === null || g.baseline_value === undefined) missing.push('baseline');
  if (g.target_value === null || g.target_value === undefined) missing.push('target');
  if (!g.target_date && !g.review_date) missing.push('deadline');
  if (!g.open_projects && !g.open_tasks) missing.push('next_step');
  return { ready: missing.length === 0, missing };
}
