export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function setCookie(res, name, value, { maxAge } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax'];
  if (maxAge !== undefined) parts.push(`Max-Age=${maxAge}`);
  res.setHeader('Set-Cookie', parts.join('; '));
}

// Validatsiya yordamchilari
export function text(v, { max = 200, required = true } = {}) {
  const s = String(v ?? '').trim().slice(0, max);
  if (required && !s) throw new HttpError(400, "Matn bo'sh");
  return s || null;
}

export function int(v, min, max) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, "Son noto'g'ri");
  return n;
}

export function num(v, { min = -1e15, max = 1e15, required = true } = {}) {
  if (v === null || v === undefined || v === '') {
    if (required) throw new HttpError(400, "Qiymat kiritilmagan");
    return null;
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, "Qiymat noto'g'ri");
  return n;
}

export function isoDate(v, { required = true } = {}) {
  if (!v) {
    if (required) throw new HttpError(400, 'Sana kiritilmagan');
    return null;
  }
  const s = String(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s + 'T00:00:00Z')) || new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) !== s) {
    throw new HttpError(400, "Sana noto'g'ri");
  }
  return s;
}

export function oneOf(v, options, fallback) {
  if (v === undefined || v === null || v === '') {
    if (fallback !== undefined) return fallback;
    throw new HttpError(400, 'Qiymat tanlanmagan');
  }
  if (!options.includes(v)) throw new HttpError(400, "Qiymat noto'g'ri");
  return v;
}
