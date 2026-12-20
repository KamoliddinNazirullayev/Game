import crypto from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Telegram Mini App initData tekshiruvi + faqat egasiga ruxsat
export function checkAuth(req) {
  const initData = req.headers['x-init-data'];
  if (!initData) throw new HttpError(401, 'Telegram orqali oching');
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  params.delete('hash');
  const dataCheck = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(process.env.BOT_TOKEN || '').digest();
  const calc = crypto.createHmac('sha256', secret).update(dataCheck).digest('hex');
  if (!hash || hash.length !== calc.length || !crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(calc))) {
    throw new HttpError(401, "Imzo noto'g'ri");
  }
  const authDate = Number(params.get('auth_date')) * 1000;
  if (Date.now() - authDate > 7 * 86400000) throw new HttpError(401, 'Sessiya eskirgan, qayta oching');
  const user = JSON.parse(params.get('user') || '{}');
  if (String(user.id) !== String(process.env.OWNER_ID)) throw new HttpError(403, 'Bu ilova shaxsiy');
  return user;
}

export function handle(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (e) {
      const status = e.status || 500;
      if (status === 500) console.error(e);
      res.status(status).json({ error: status === 500 ? 'Server xatosi' : e.message });
    }
  };
}
