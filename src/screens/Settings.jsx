import { useEffect, useState } from 'react';
import { api, inTelegram } from '../api.js';
import { dateTime } from '../format.js';
import TelegramStatus from '../components/TelegramStatus.jsx';
import More from '../components/More.jsx';
import { reloadSpaces, GROUPS, KIND_LABEL } from '../spaces.js';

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

      <SpacesSettings />

      <a className="glass disclosure plain-link" href="#/areas"><span>Yo'nalishlar va metrikalar</span><span className="chev" aria-hidden="true">›</span></a>
      <a className="glass disclosure plain-link" href="#/habits"><span>Odatlar</span><span className="chev" aria-hidden="true">›</span></a>

      <section className="card">
        <h2>Eslatmalar</h2>
        {settings ? <PlanSettings settings={settings} onSaved={setSettings} /> : <p className="muted small">Yuklanmoqda…</p>}
      </section>

      <div className="more-settings">
        <More label="eksport, Telegram holati, sig'im, tizim">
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
            <h2>Kunlik sig'im</h2>
            {settings ? <CapacitySettings settings={settings} onSaved={setSettings} /> : <p className="muted small">Yuklanmoqda…</p>}
          </section>
          <section className="card">
            <h2>Telegram holati</h2>
            <TelegramStatus />
          </section>

          <section className="card">
            <h2>Tizim</h2>
            {settings ? (
              <dl className="kv small">
                <div><dt>Vaqt zonasi</dt><dd>{settings.timezone}</dd></div>
                <div><dt>Hafta boshlanishi</dt><dd>{settings.week_start === 1 ? 'Dushanba' : settings.week_start}</dd></div>
                <div><dt>Kirish usuli</dt><dd>{via === 'telegram' ? 'Telegram' : 'Brauzer (parol)'}</dd></div>
              </dl>
            ) : <p className="muted small">Yuklanmoqda…</p>}
            {via === 'browser' && (
              <div className="actions"><button className="btn ghost" onClick={logout} disabled={busy === 'logout'}>Chiqish</button></div>
            )}
          </section>
        </More>
      </div>
    </>
  );
}

function PlanSettings({ settings, onSaved }) {
  const [msg, setMsg] = useState('');
  async function save(body) {
    setMsg('');
    try {
      const d = await api('settings', { method: 'PATCH', body });
      onSaved(d.settings);
    } catch (e) {
      setMsg(e.message);
    }
  }
  return (
    <div className="form">
      <label className="check">
        <input type="checkbox" checked={settings.reminders_enabled === true} onChange={(e) => save({ reminders_enabled: e.target.checked })} />
        Telegram eslatmalari: {settings.reminder_morning} ertalabki reja, {settings.reminder_evening} kunni yakunlash
      </label>
      <p className="muted small">Reja tuzilgan yoki kun yakunlangan bo'lsa, eslatma yuborilmaydi.</p>
      {msg && <p className="error small">{msg}</p>}
    </div>
  );
}

function CapacitySettings({ settings, onSaved }) {
  const [capacity, setCapacity] = useState(String(Math.round((settings.daily_capacity_min || 240) / 6) / 10));
  const [small, setSmall] = useState(String(Math.round((settings.small_capacity_min ?? 120) / 6) / 10));
  const [msg, setMsg] = useState('');

  async function saveCapacity(e) {
    e.preventDefault();
    const h = Number(String(capacity).replace(',', '.'));
    const sm = Number(String(small).replace(',', '.'));
    if (!Number.isFinite(h) || h < 0.5 || h > 16) return setMsg("Sig'im 0.5 dan 16 soatgacha");
    if (!Number.isFinite(sm) || sm < 0 || sm > 8) return setMsg("Kichik ishlar sig'imi 0 dan 8 soatgacha");
    setMsg('');
    try {
      const d = await api('settings', { method: 'PATCH', body: { daily_capacity_min: Math.round(h * 60), small_capacity_min: Math.round(sm * 60) } });
      onSaved(d.settings);
      setMsg('Saqlandi');
    } catch (err) {
      setMsg(err.message);
    }
  }

  return (
    <div className="form">
      <form className="row cap-form" onSubmit={saveCapacity}>
        <label className="field grow"><span>Asosiy ishlar, soat</span>
          <input inputMode="decimal" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
        </label>
        <label className="field grow"><span>Kichik ishlar, soat</span>
          <input inputMode="decimal" value={small} onChange={(e) => setSmall(e.target.value)} />
        </label>
        <button className="btn sm">Saqlash</button>
      </form>
      <p className="muted small">Ertalab asosiy ishlarni tanlaganda shu raqam bilan solishtiriladi.</p>
      {msg && <p className="muted small">{msg}</p>}
    </div>
  );
}

const NEW_KINDS = ['basic', 'agency', 'product', 'content', 'launch', 'learning', 'tools'];

/** Bo'limlar: yangi qo'shish va yopilganlarni qayta ochish. Tartib va rang har bo'lim sahifasidagi ✎ orqali. */
function SpacesSettings() {
  const [all, setAll] = useState(null);
  const [f, setF] = useState({ name: '', grp: 'ish', kind: 'basic' });
  const [error, setError] = useState('');
  const load = () => api('spaces?archived=1').then((d) => setAll(d.spaces)).catch(() => setAll([]));
  useEffect(() => { load(); }, []);
  const archived = (all || []).filter((s) => s.archived_at);
  async function add(e) {
    e.preventDefault();
    setError('');
    try {
      const r = await api('spaces', { method: 'POST', body: f });
      await reloadSpaces();
      window.location.hash = `/s/${r.space.key}`;
    } catch (err) { setError(err.message); }
  }
  async function restore(s) {
    await api(`spaces/${s.id}`, { method: 'PATCH', body: { archived: false } });
    await reloadSpaces();
    load();
  }
  return (
    <section className="card">
      <h2>Bo'limlar</h2>
      <p className="muted small">Nomi, rangi va menyudagi o'rni har bo'lim sahifasidagi ✎ tugmasi orqali o'zgaradi.</p>
      <form onSubmit={add}>
        <div className="field-row">
          <label className="field"><span>Yangi bo'lim</span><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={60} placeholder="Masalan: Kitob loyihasi" /></label>
          <label className="field"><span>Guruh</span><select value={f.grp} onChange={(e) => setF({ ...f, grp: e.target.value })}>{GROUPS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        </div>
        <label className="field"><span>Shablon</span><select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{NEW_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></label>
        {error && <p className="error">{error}</p>}
        <button className="btn sm" disabled={!f.name.trim()}>Qo'shish</button>
      </form>
      {archived.length > 0 && (
        <>
          <h3 className="small muted">Yopilganlar</h3>
          <ul className="item-list">{archived.map((s) => <li key={s.id}><a className="grow" href={`#/s/${s.key}`}>{s.name}{s.open_tasks ? <span className="muted small"> · {s.open_tasks} ochiq ish</span> : null}</a><button className="link-btn" onClick={() => restore(s)}>Qayta ochish</button></li>)}</ul>
        </>
      )}
    </section>
  );
}
