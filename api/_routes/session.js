import { HttpError } from '../_lib/http.js';
import { requireAuth, login, logout, browserLoginEnabled } from '../_lib/auth.js';

export default async function session(req, res) {
  if (req.method === 'GET') {
    try {
      return res.status(200).json({ ok: true, via: requireAuth(req) });
    } catch (e) {
      if (e.status !== 401) throw e;
      return res.status(401).json({ ok: false, error: e.message, browserLogin: browserLoginEnabled() });
    }
  }
  if (req.method === 'POST') {
    await login(req, res, req.body?.password);
    return res.status(200).json({ ok: true, via: 'browser' });
  }
  if (req.method === 'DELETE') {
    logout(res);
    return res.status(200).json({ ok: true });
  }
  throw new HttpError(405, "Usul qo'llab-quvvatlanmaydi");
}
