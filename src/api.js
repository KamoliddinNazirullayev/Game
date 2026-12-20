export const tg = window.Telegram?.WebApp;

async function request(path, body) {
  const r = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'X-Init-Data': tg?.initData || '' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Xato yuz berdi');
  return j;
}

export const loadState = () => request('/api/state');
export const act = (type, data = {}) => request('/api/action', { type, ...data });
export const haptic = (kind = 'light') => tg?.HapticFeedback?.impactOccurred(kind);
export const notify = (kind = 'success') => tg?.HapticFeedback?.notificationOccurred(kind);
