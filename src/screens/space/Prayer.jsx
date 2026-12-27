import { useCallback, useEffect, useState } from 'react';
import { api, haptic } from '../../api.js';
import { localToday } from '../../format.js';
import { changed, num } from '../../spaces.js';
import { SpaceHead, Panel } from '../../components/ui.jsx';
import Sheet from '../../components/Sheet.jsx';
import { saveSetting } from '../SpacePage.jsx';

/**
 * Namoz: besh farz vaqt va qazo hisobi.
 * Qarz = boshlang'ich qarz (balog'atdan kuzatish boshlanguncha) + "o'qilmadi" deb belgilangan − o'qilgan qazo.
 * Belgilanmagan kun o'zidan qarzga aylanmaydi.
 */
export const PRAYER_LABEL = { fajr: 'Bomdod', dhuhr: 'Peshin', asr: 'Asr', maghrib: 'Shom', isha: 'Xufton' };
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const dayText = (d) => `${Number(d.slice(8, 10))}-${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const dayFull = (d) => `${d.slice(0, 4)}-yil ${dayText(d)}`;

/** Bugungi besh vaqt: bosish aylanadi — belgisiz → o'qildi → o'qilmadi → belgisiz. */
export function TodayPrayers({ state, onState, compact = false }) {
  async function tap(p) {
    const cur = state.today_log[p];
    const next = !cur ? 'prayed' : cur === 'prayed' ? 'missed' : null;
    haptic();
    onState(await api('prayer/log', { method: 'POST', body: { prayer: p, status: next } }));
    changed();
  }
  return (
    <div className={`prayer-today ${compact ? 'compact' : ''}`}>
      {state.setup.list.map((p) => {
        const st = state.today_log[p];
        return (
          <button key={p} className={`prayer-btn ${st || ''}`} onClick={() => tap(p)} aria-label={`${PRAYER_LABEL[p]}: ${st === 'prayed' ? "o'qildi" : st === 'missed' ? "o'qilmadi" : 'belgilanmagan'}`}>
            <span className="prayer-mark">{st === 'prayed' ? '✓' : st === 'missed' ? '–' : ''}</span>
            <span>{PRAYER_LABEL[p]}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function Prayer({ space }) {
  const [s, setS] = useState(null);
  const [error, setError] = useState('');
  const [setup, setSetup] = useState(false);
  const load = useCallback(() => api('prayer').then(setS).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load, space.settings]);

  if (error) return <p className="error">{error}</p>;
  if (!s) return <p className="muted">Yuklanmoqda…</p>;
  const pct = s.total ? Math.round((s.made / s.total) * 100) : 0;

  async function qaza(p, undo = false) {
    haptic();
    setS(await api(`prayer/qaza${undo ? `?prayer=${p}` : ''}`, { method: undo ? 'DELETE' : 'POST', body: undo ? undefined : { prayer: p } }));
  }
  async function settleDay(day, status) {
    setS(await api('prayer/day', { method: 'POST', body: { day, status } }));
  }

  return (
    <>
      <SpaceHead space={space} sub="besh farz va qazo" right={s.setup.ready && <span className="pill">{num(s.left)} qazo qoldi</span>} />
      {!s.setup.ready ? (
        <Panel title="Hisobni boshlash">
          <p className="muted small">Tug'ilgan sanangiz va namoz farz bo'lgan yoshni kiriting. Ilova o'sha kundan kuzatish boshlangan kungacha har bir vaqtni qazo deb hisoblaydi. Keyin o'qigan qazolaringiz shu sondan ayiriladi.</p>
          <SetupForm space={space} state={s} onSaved={() => { setSetup(false); load(); }} />
        </Panel>
      ) : (
        <div className="hub-grid">
          <div className="hub-col">
            <Panel title={`Bugun · ${dayText(s.today)}`} right={`${s.setup.list.filter((p) => s.today_log[p] === 'prayed').length} / ${s.setup.list.length}`}>
              <TodayPrayers state={s} onState={setS} />
              <p className="muted small">Bir bosish: o'qildi. Yana bosish: o'qilmadi, u qazoga qo'shiladi. Uchinchi bosish belgini olib tashlaydi.</p>
            </Panel>
            <Panel title="Qazo" right={`${num(s.made)} ta o'qildi`}>
              <div className="prayer-progress">
                <div className="bar"><i style={{ width: `${pct}%` }} /></div>
                <p className="small"><b>{num(s.made)}</b> / {num(s.total)} · {pct}%<span className="muted"> · {num(s.left)} ta qoldi</span></p>
              </div>
              <ul className="prayer-rows">
                {s.rows.map((r) => (
                  <li key={r.prayer}>
                    <span className="grow"><b>{PRAYER_LABEL[r.prayer]}</b><span className="muted small"> · {num(r.left)} qoldi{r.made ? ` · ${num(r.made)} o'qildi` : ''}</span></span>
                    {r.made > 0 && <button className="icon-btn small" onClick={() => qaza(r.prayer, true)} aria-label="Oxirgisini bekor qilish" title="Oxirgisini bekor qilish">↶</button>}
                    <button className="btn sm ghost" onClick={() => qaza(r.prayer)} disabled={r.left <= 0}>+1 o'qidim</button>
                  </li>
                ))}
              </ul>
              <p className="muted small">
                {s.pace
                  ? `So'nggi 14 kunda kuniga ${String(s.pace.per_day).replace('.', ',')} ta. Shu sur'atda ${dayFull(s.pace.finish)} tugaydi.`
                  : "Sur'at va tugash sanasi 5 ta qazodan keyin ko'rinadi."}
              </p>
            </Panel>
          </div>
          <div className="hub-col side">
            {s.unmarked.length > 0 && (
              <Panel title="Belgilanmagan kunlar" right={`${s.unmarked.length} kun`}>
                <p className="muted small">Bu kunlar qazoga qo'shilmagan. Qanday bo'lganini bir bosishda belgilang.</p>
                <ul className="prayer-days">
                  {s.unmarked.slice(0, 10).map((u) => (
                    <li key={u.day}>
                      <span className="grow">{dayText(u.day)}<span className="muted small"> · {u.open.length === s.setup.list.length ? 'hammasi' : u.open.map((p) => PRAYER_LABEL[p]).join(', ')}</span></span>
                      <button className="pill pay-btn" onClick={() => settleDay(u.day, 'prayed')}>o'qildi</button>
                      <button className="pill" onClick={() => settleDay(u.day, 'missed')}>o'qilmadi</button>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
            <Panel title="Hisob qanday qilingan" right={<button className="link-btn" onClick={() => setSetup(true)}>o'zgartirish</button>}>
              <div className="money-line sub"><span>Farz bo'lgan kun</span><span>{s.setup.from ? dayFull(s.setup.from) : '—'}</span></div>
              <div className="money-line sub"><span>Kuzatish boshlangan</span><span>{dayFull(s.setup.trackFrom)}</span></div>
              <div className="money-line sub"><span>Boshlang'ich qazo</span><span>{s.setup.computed !== null ? `${num(s.setup.computed)} kun × ${s.setup.list.length}` : "qo'lda"}</span></div>
              {s.setup.list.some((p) => typeof s.settings[`base_${p}`] === 'number') && <p className="muted small">Ba'zi vaqtlar soni qo'lda yozilgan.</p>}
            </Panel>
          </div>
        </div>
      )}
      {setup && (
        <Sheet title="Qazo hisobi" onClose={() => setSetup(false)}>
          <SetupForm space={space} state={s} onSaved={() => { setSetup(false); load(); }} />
        </Sheet>
      )}
    </>
  );
}

function SetupForm({ space, state, onSaved }) {
  const st = space.settings || {};
  const [f, setF] = useState({
    birth: st.birth || '', start_age: String(st.start_age || 12), track_from: st.track_from || localToday(),
    ...Object.fromEntries(state.setup.list.map((p) => [p, typeof st[`base_${p}`] === 'number' ? String(st[`base_${p}`]) : ''])),
  });
  const [manual, setManual] = useState(state.setup.list.some((p) => typeof st[`base_${p}`] === 'number'));
  const [error, setError] = useState('');
  // Oldindan ko'rish: necha kun
  let days = null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(f.birth) && /^\d{4}-\d{2}-\d{2}$/.test(f.track_from) && Number(f.start_age) > 0) {
    const [y, m, d] = f.birth.split('-').map(Number);
    const from = Date.UTC(y + Number(f.start_age), m - 1, d);
    days = Math.max(0, Math.round((Date.parse(`${f.track_from}T00:00:00Z`) - from) / 864e5));
  }
  async function save(e) {
    e.preventDefault();
    setError('');
    if (!f.birth && !manual) return setError("Tug'ilgan sanani kiriting yoki sonlarni qo'lda yozing.");
    const body = { birth: f.birth || null, start_age: Number(f.start_age) || 12, track_from: f.track_from || localToday() };
    for (const p of state.setup.list) body[`base_${p}`] = manual && f[p] !== '' ? Number(f[p]) : null;
    try { await saveSetting(space, body); onSaved(); } catch (err) { setError(err.message); }
  }
  return (
    <form onSubmit={save}>
      <div className="field-row">
        <label className="field"><span>Tug'ilgan sana</span><input type="date" value={f.birth} onChange={(e) => setF({ ...f, birth: e.target.value })} /></label>
        <label className="field"><span>Farz bo'lgan yosh</span><input inputMode="numeric" value={f.start_age} onChange={(e) => setF({ ...f, start_age: e.target.value.replace(/\D/g, '') })} /></label>
      </div>
      <label className="field"><span>Kuzatish shu kundan boshlanadi</span><input type="date" value={f.track_from} onChange={(e) => setF({ ...f, track_from: e.target.value })} /></label>
      {days !== null && !manual && <p className="small">Boshlang'ich qazo: <b>{num(days)} kun</b>, har bir vaqtdan {num(days)} ta, jami {num(days * state.setup.list.length)} ta.</p>}
      <label className="check-line"><input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} /> Sonlarni qo'lda yozaman (masalan, ustozdan boshqa hisob olgan bo'lsam)</label>
      {manual && (
        <div className="prayer-manual">
          {state.setup.list.map((p) => (
            <label key={p} className="field"><span>{PRAYER_LABEL[p]}</span><input inputMode="numeric" value={f[p]} placeholder={days !== null ? String(days) : ''} onChange={(e) => setF({ ...f, [p]: e.target.value.replace(/\D/g, '') })} /></label>
          ))}
        </div>
      )}
      {error && <p className="error">{error}</p>}
      <button className="btn wide">Saqlash</button>
    </form>
  );
}
