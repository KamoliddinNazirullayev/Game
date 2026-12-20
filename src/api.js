export const tg = window.Telegram?.WebApp;
export const inTelegram = Boolean(tg?.initData);

export class ApiError extends Error {
  constructor(status, message, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (inTelegram) headers['X-Init-Data'] = tg.initData;
  const r = await fetch(`/api/${path}`, {
    method,
    headers,
    credentials: 'same-origin',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, data.error || 'Xato yuz berdi', data);
  return data;
}

export const haptic = (kind = 'light') => tg?.HapticFeedback?.impactOccurred(kind);

/** Tasdiqlash oynasi: Telegram ichida uning o'z oynasi, brauzerda oddiy confirm. */
export function confirmAction(message) {
  if (inTelegram && tg.showConfirm) return new Promise((resolve) => tg.showConfirm(message, (ok) => resolve(Boolean(ok))));
  return Promise.resolve(window.confirm(message));
}
