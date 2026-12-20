import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { dateTime } from '../format.js';

const JOB = { morning: 'Ertalabki reja', evening: 'Kechki xulosa', weekly: 'Haftalik review', test: 'Sinov xabari' };
const STATUS = {
  scheduled: ['Rejalashtirilgan', ''],
  sent: ['Yuborilmoqda', ''],
  accepted: ['Telegram qabul qildi', 'ok'],
  confirmed: ['Keldi (siz tasdiqladingiz)', 'ok'],
  failed: ['Xato', 'bad'],
  skipped: ["Kerak emas edi", ''],
};
const SKIP = { already_done: 'reja/xulosa allaqachon bor', reminders_disabled: "eslatmalar o'chirilgan" };

/**
 * Telegram holati. "Telegram qabul qildi" xabar telefonga yetganini kafolatlamaydi:
 * haqiqiy yetkazilishni faqat siz "Keldi" bosib tasdiqlaysiz.
 */
export default function TelegramStatus() {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(null);

  const load = useCallback(() => api('settings/notifications').then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  async function sendTest() {
    setBusy(true);
    setError('');
    try {
      const d = await api('settings/notifications/test', { method: 'POST' });
      setData((x) => ({ ...x, log: d.log }));
      if (d.result.ok) setPending(d.result.id);
      else setError(`Telegram rad etdi: ${d.result.error || "noma'lum xato"}`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function confirm(id) {
    try {
      const d = await api(`settings/notifications/${id}/confirm`, { method: 'POST' });
      setData((x) => ({ ...x, log: d.log }));
      setPending(null);
    } catch (e) {
      setError(e.message);
    }
  }

  if (!data) return <p className="muted small">{error || 'Yuklanmoqda…'}</p>;
  const lastConfirmed = data.log.find((r) => r.status === 'confirmed');
  return (
    <div className="form">
      {!data.bot_configured && <p className="warn small">Bot sozlanmagan (BOT_TOKEN yoki OWNER_ID yo'q).</p>}
      <p className="small">
        {lastConfirmed ? <>Oxirgi tasdiqlangan yetkazilish: <b>{dateTime(lastConfirmed.updated_at)}</b></> : "Hali birorta xabar yetib kelgani tasdiqlanmagan."}
      </p>
      <button className="btn sm" onClick={sendTest} disabled={busy}>{busy ? 'Yuborilmoqda…' : 'Sinov xabarini yuborish'}</button>
      {pending && (
        <div className="next-box">
          <p className="small">Telegram xabarni qabul qildi. Telefoningizga keldimi?</p>
          <div className="row gap">
            <button className="btn sm" onClick={() => confirm(pending)}>Keldi</button>
            <button className="btn sm ghost" onClick={() => { setPending(null); setError("Kelmagan bo'lsa: botga /start yozilganini va bildirishnomalar o'chirilmaganini tekshiring."); }}>Kelmadi</button>
          </div>
        </div>
      )}
      {error && <p className="error small">{error}</p>}
      {data.log.length > 0 && (
        <ul className="plain notif-log">
          {data.log.slice(0, 8).map((r) => {
            const [label, cls] = STATUS[r.status] || [r.status, ''];
            return (
              <li key={r.id} className="row between small">
                <span><span className="muted">{dateTime(r.created_at)}</span> · {JOB[r.job] || r.job}{r.status === 'skipped' && r.detail ? <span className="muted"> ({SKIP[r.detail] || r.detail})</span> : null}{r.error ? <span className="muted"> — {r.error}</span> : null}</span>
                <span className={`tag ${cls}`}>{label}</span>
              </li>
            );
          })}
        </ul>
      )}
      <p className="muted small">"Telegram qabul qildi" — server xabarni oldi degani, telefonga yetganini emas. Yetkazilishni faqat siz "Keldi" bilan tasdiqlaysiz.</p>
    </div>
  );
}
