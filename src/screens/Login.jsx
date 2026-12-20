import { useState } from 'react';
import { api } from '../api.js';

export default function Login({ browserLogin, error: initialError, onDone }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState(initialError || '');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('session', { method: 'POST', body: { password } });
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="center">
      <form className="login card" onSubmit={submit}>
        <h1>Life OS</h1>
        {browserLogin === false ? (
          <p className="muted">Brauzer orqali kirish hali sozlanmagan. Ilovani Telegram bot orqali oching yoki Vercel'da APP_PASSWORD o'zgaruvchisini qo'shing.</p>
        ) : (
          <>
            <label className="field">
              <span>Parol</span>
              <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
            </label>
            <button className="btn" disabled={busy || !password}>{busy ? 'Tekshirilmoqda…' : 'Kirish'}</button>
          </>
        )}
        {error && <p className="error">{error}</p>}
      </form>
    </div>
  );
}
