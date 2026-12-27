// Brauzerga bog'liq bo'lmagan yordamchilar (testlarda ham ishlaydi)

function norm(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9\u0400-\u04ff]+/g, '');
}

/** "#synonym" yoki "#daraja" kabi teg bo'yicha bo'lim topish (kalit yoki nomning boshi). */
export function findSpace(spaces, tag) {
  const t = norm(tag);
  if (!t) return null;
  return (spaces || []).find((s) => norm(s.key) === t) || (spaces || []).find((s) => norm(s.name).startsWith(t)) || null;
}

/**
 * Bir qatordagi matnni vazifaga aylantirish:
 * "Sarvar akaga yozish #synonym 10 daq ertaga" -> { title, space, estimate_min: 10, when: 'tomorrow' }
 */
export function parseQuick(input, spaces) {
  let s = ` ${input} `;
  let space = null;
  s = s.replace(/\s#([^\s#]+)/g, (m, tag) => {
    const found = findSpace(spaces, tag);
    if (found && !space) { space = found; return ' '; }
    return m;
  });
  let estimate = null;
  s = s.replace(/\s(\d+(?:[.,]\d+)?)\s*(soat|s|h)(?=\s)/i, (m, n) => { estimate = Math.round(parseFloat(n.replace(',', '.')) * 60); return ' '; });
  s = s.replace(/\s(\d+)\s*(daqiqa|daq|min|m)(?=\s)/i, (m, n) => { estimate = (estimate || 0) + Number(n); return ' '; });
  let when = null;
  s = s.replace(/\s(bugun|ertaga)(?=\s)/i, (m, w) => { when = w.toLowerCase() === 'bugun' ? 'today' : 'tomorrow'; return ' '; });
  return { title: s.replace(/\s+/g, ' ').trim(), space, estimate_min: estimate || null, when };
}

