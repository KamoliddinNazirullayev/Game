import { useEffect, useState } from 'react';
import { api, inTelegram } from '../api.js';
import { dateTime } from '../format.js';

const CSV_TABLES = [
  ['goals', 'Maqsadlar'], ['projects', 'Loyihalar'], ['tasks', 'Vazifalar'], ['time_entries', 'Vaqt yozuvlari'],
  ['habits', 'Odatlar'], ['habit_logs', 'Odatlar tarixi'], ['metrics', 'Metrikalar'], ['metric_values', 'Metrika qiymatlari'],
  ['daily_plans', 'Kunlik rejalar'], ['daily_plan_items', 'Reja elementlari'], ['reviews', "Review'lar"], ['life_areas', "Yo'nalishlar"],
];

const LEGACY_LABELS = {
  habits: 'odat', habit_logs: 'odat belgisi', metric_values: 'metrika qiymati', checkins: 'kayfiyat yozuvi', quests: 'kvest (vazifa sifatida)',
};

export default function Settings({ via, onLogout }) {
  const [settings, setSettings] = useState(null);
  const [legacy, setLegacy] = useState(null);
  const [csvTable, setCsvTable] = useState('tasks');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    api('settings').then((d) => setSettings(d.settings)).catch((e) => setMsg(e.message));
    api('legacy').then(setLegacy).catch((e) => setMsg(e.message));
  }, []);

  async function run(key, fn, okText) {
    setBusy(key);
    setMsg('');
    try {
      await fn();
      setMsg(okText);
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy('');
    }
  }

  const importLegacy = () => run('legacy', async () => setLegacy(await api('legacy', { method: 'POST' })), "Eski ma'lumotlar ko'chirildi.");
  const sendExport = () => run('export', () => api('export/telegram', { method: 'POST' }), 'Eksport fayli Telegram chatga yuborildi.');
  const logout = () => run('logout', async () => { await api('session', { method: 'DELETE' }); onLogout(); }, '');

  return (
    <>
      <header className="page-head"><h1>Sozlamalar</h1></header>
      {msg && <p className="notice" role="status">{msg}</p>}

      <section className="card">
        <h2>Ma'lumotlarni eksport qilish</h2>
        <p className="muted small">Barcha ma'lumotlar bitta JSON faylda. Excel uchun har bir jadvalni CSV sifatida olish mumkin.</p>
        <div className="actions">
          {inTelegram ? (
            <button className="btn" onClick={sendExport} disabled={busy === 'export'}>
              {busy === 'export' ? 'Yuborilmoqda…' : 'JSON faylni Telegramga yuborish'}
            </button>
          ) : (
            <a className="btn" href="/api/export?format=json">JSON yuklab olish</a>
          )}
        </div>
        {!inTelegram && (
          <div className="actions">
            <select value={csvTable} onChange={(e) => setCsvTable(e.target.value)} aria-label="CSV jadvali">
              {CSV_TABLES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
            <a className="btn ghost" href={`/api/export?format=csv&table=${csvTable}`}>CSV yuklab olish</a>
          </div>
        )}
        {inTelegram && <p className="muted small">CSV eksport kompyuter brauzerida mavjud.</p>}
      </section>

      <section className="card">
        <h2>Eski "Hayot o'yini" ma'lumotlari</h2>
        {!legacy && <p className="muted small">Tekshirilmoqda…</p>}
        {legacy && !legacy.available && <p className="muted small">Ko'chiriladigan eski ma'lumot topilmadi.</p>}
        {legacy?.available && (
          <>
            <ul className="plain small">
              {Object.entries(legacy.counts).filter(([, n]) => n > 0).map(([k, n]) => (
                <li key={k}>{n} ta {LEGACY_LABELS[k]}</li>
              ))}
            </ul>
            <p className="muted small">XP, tangalar va mukofotlar ko'chirilmaydi. Eski jadvallar o'zgartirilmaydi. Qayta ko'chirish takror yozuv yaratmaydi.</p>
            {legacy.imported_at && <p className="small">Oxirgi ko'chirish: {dateTime(legacy.imported_at)}</p>}
            <div className="actions">
              <button className="btn" onClick={importLegacy} disabled={busy === 'legacy'}>
                {busy === 'legacy' ? "Ko'chirilmoqda…" : legacy.imported_at ? "Yangilarini ko'chirish" : "Ma'lumotlarni ko'chirish"}
              </button>
            </div>
          </>
        )}
      </section>

      <section className="card">
        <h2>Tizim</h2>
        {settings ? (
          <dl className="kv small">
            <div><dt>Vaqt zonasi</dt><dd>{settings.timezone}</dd></div>
            <div><dt>Hafta boshlanishi</dt><dd>{settings.week_start === 1 ? 'Dushanba' : settings.week_start}</dd></div>
            <div><dt>Eslatmalar</dt><dd>{settings.reminders_enabled ? `${settings.reminder_morning} va ${settings.reminder_evening}` : '6-bosqichda yoqiladi'}</dd></div>
            <div><dt>Kirish usuli</dt><dd>{via === 'telegram' ? 'Telegram' : 'Brauzer (parol)'}</dd></div>
          </dl>
        ) : <p className="muted small">Yuklanmoqda…</p>}
        {via === 'browser' && (
          <div className="actions"><button className="btn ghost" onClick={logout} disabled={busy === 'logout'}>Chiqish</button></div>
        )}
      </section>
    </>
  );
}
