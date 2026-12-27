import { useCallback, useEffect, useState } from 'react';
import { api, haptic, confirmAction } from '../../api.js';
import { SpaceHead, Panel, SpaceTasks, MoneyPanel, ItemList, TaskList } from '../../components/ui.jsx';
import Sheet from '../../components/Sheet.jsx';

/** Holat yo'q: epizod qayerdaligini keyingi vazifa ko'rsatadi. Faqat "Chiqdi" belgisi bor. */
const isOut = (e) => e.stage === 'published';

/**
 * Master-Class: har epizodda bir sohadan mutaxassis aniq roadmap yozib beradi, siz vaziyatli savollar berasiz.
 * Ikki daraja: epizodlar ro'yxati → epizod (Roadmap, Savollar, Vazifalar).
 */
export default function Launch({ space, sub }) {
  if (sub) return <Episode key={sub} space={space} id={sub} />;
  return <LaunchHome space={space} />;
}

function LaunchHome({ space }) {
  const [eps, setEps] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [today, setToday] = useState(null);
  const [adding, setAdding] = useState(false);
  const [showLoose, setShowLoose] = useState(false);
  const [money, setMoney] = useState(false);
  const [showOut, setShowOut] = useState(false);
  const load = useCallback(() => {
    api(`items?space_id=${space.id}&kind=episode`).then((d) => setEps(d.items)).catch(() => setEps([]));
    api(`tasks?view=open&space_id=${space.id}`).then((d) => { setTasks(d.tasks); setToday(d.today); }).catch(() => setTasks([]));
  }, [space.id]);
  useEffect(() => { load(); }, [load]);

  const list = eps || [];
  const active = list.filter((e) => !isOut(e));
  const out = list.filter(isOut);
  const published = out.length;
  const nextTask = (e) => tasks.find((t) => t.item_id === e.id);
  const loose = tasks.filter((t) => !list.some((e) => e.id === t.item_id));

  return (
    <>
      <SpaceHead space={space} sub="mutaxassis bilan roadmap" right={<span className="pill">{list.length ? `${list.length} epizod · ${published} chiqdi` : 'Hali boshlanmagan'}</span>} />
      <Panel title="Epizodlar" right={<button className="link-btn" onClick={() => setAdding(true)}>+ epizod</button>}>
        {eps === null ? <p className="muted small">Yuklanmoqda…</p> : list.length === 0 ? (
          <p className="muted small empty-line">Har epizod: bir sohadan mutaxassis, u yozib beradigan aniq roadmap va siz beradigan savollar. "+ epizod" bilan birinchi mehmonni yozing.</p>
        ) : (
          <div className="ep-table">
            {active.length > 0 && <div className="ep-row head"><span>Mehmon</span><span>Mavzu</span><span>Keyingi ish</span></div>}
            {active.map((e) => {
              const t = nextTask(e);
              return (
                <a key={e.id} className="ep-row" href={`#/s/${space.key}/${e.id}`}>
                  <b>{e.title}</b>
                  <span className="muted">{e.format || '—'}</span>
                  <span className={t ? '' : 'muted'}>{t ? t.title : 'vazifa yo\u2018q'}</span>
                </a>
              );
            })}
            {active.length === 0 && <p className="muted small empty-line">Hamma epizodlar chiqdi. Keyingi mehmonni "+ epizod" bilan yozing.</p>}
          </div>
        )}
        {out.length > 0 && (
          <div className="ep-loose">
            <button className="link-btn small" onClick={() => setShowOut(!showOut)}>Chiqqanlar: {out.length} {showOut ? '▴' : '▾'}</button>
            {showOut && (
              <div className="ep-table">
                {out.map((e) => (
                  <a key={e.id} className="ep-row out" href={`#/s/${space.key}/${e.id}`}>
                    <span>{e.title}</span><span className="muted">{e.format || ''}</span><span className="muted">chiqdi ✓</span>
                  </a>
                ))}
              </div>
            )}
          </div>
        )}
        {loose.length > 0 && (
          <div className="ep-loose">
            <button className="link-btn small" onClick={() => setShowLoose(!showLoose)}>Epizodsiz vazifalar: {loose.length} {showLoose ? '▴' : '▾'}</button>
            {showLoose && <TaskList tasks={loose} today={today} onChanged={load} />}
          </div>
        )}
      </Panel>
      {money ? <MoneyPanel space={space} onChange={load} /> : (
        <button className="card fold-line" onClick={() => setMoney(true)}>
          <span>Moliya</span><span className="muted small">monetizatsiya hali aniq emas · ochish ▾</span>
        </button>
      )}
      {adding && <EpisodeNew space={space} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }} />}
    </>
  );
}

function EpisodeNew({ space, onClose, onSaved }) {
  const [f, setF] = useState({ title: '', format: '' });
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    try {
      await api('items', { method: 'POST', body: { space_id: space.id, kind: 'episode', title: f.title, format: f.format || null, stage: 'candidate' } });
      onSaved();
    } catch (err) { setError(err.message); }
  }
  return (
    <Sheet title="Yangi epizod" onClose={onClose}>
      <form onSubmit={save}>
        <label className="field"><span>Mehmon</span><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required maxLength={300} autoFocus /></label>
        <label className="field"><span>Mavzu / soha</span><input value={f.format} onChange={(e) => setF({ ...f, format: e.target.value })} placeholder="Masalan: savdo bo'limini qurish" maxLength={40} /></label>
        {error && <p className="error">{error}</p>}
        <button className="btn wide">Qo'shish</button>
      </form>
    </Sheet>
  );
}

function Episode({ space, id }) {
  const [ep, setEp] = useState(null);
  const [error, setError] = useState('');
  const [edit, setEdit] = useState(false);
  const load = useCallback(() => {
    api(`items?space_id=${space.id}&kind=episode&id=${id}`)
      .then((d) => (d.items[0] ? setEp(d.items[0]) : setError('Epizod topilmadi')))
      .catch((e) => setError(e.message));
  }, [space.id, id]);
  useEffect(() => { load(); }, [load]);
  if (error) return <div className="card"><p>{error}</p><a href={`#/s/${space.key}`}>‹ {space.name}</a></div>;
  if (!ep) return <p className="muted">Yuklanmoqda…</p>;

  async function toggleOut() {
    haptic();
    await api(`items/${ep.id}`, { method: 'PATCH', body: { stage: isOut(ep) ? 'candidate' : 'published' } });
    load();
  }

  return (
    <>
      <a className="muted-link back-link" href={`#/s/${space.key}`}>‹ {space.name}</a>
      <header className="space-head client-head" style={{ '--c': space.color }}>
        <div className="grow">
          <p className="eyebrow">{space.name} · epizod{ep.format ? ` · ${ep.format}` : ''}</p>
          <h1>{ep.title}</h1>
        </div>
        <div className="row gap">
          <button className="link-btn" onClick={() => setEdit(true)}>tahrirlash</button>
          <button className={`pill ${isOut(ep) ? 'ok' : ''} pay-btn`} onClick={toggleOut} title={isOut(ep) ? 'Chiqmagan deb qaytarish' : 'Epizod chiqdi deb belgilash'}>{isOut(ep) ? 'chiqdi ✓' : 'Chiqdi'}</button>
        </div>
      </header>
      <div className="hub-grid three eq">
        <ItemList space={space} kind="roadmap" extra={{ parent_id: ep.id }} title="Roadmap" placeholder="Mehmon beradigan qadam…"
          empty="Mutaxassis beradigan aniq qadamlar, tartib bilan."
          render={(it) => <span className="grow">{it.title}</span>} />
        <ItemList space={space} kind="question" extra={{ parent_id: ep.id }} title="Savollar" placeholder="Vaziyatli savol…"
          empty="Masalan: byudjet $300 bo'lsa nima qilaman?"
          render={(it) => <span className="grow">{it.title}</span>} />
        <SpaceTasks space={space} itemId={ep.id} title="Vazifalar" placeholder="Vazifa… masalan: taklif yuborish" />
      </div>
      {edit && <EpisodeForm ep={ep} onClose={() => setEdit(false)} onSaved={(gone) => { setEdit(false); if (gone) window.location.hash = `/s/${space.key}`; else load(); }} />}
    </>
  );
}

function EpisodeForm({ ep, onClose, onSaved }) {
  const [f, setF] = useState({ title: ep.title, format: ep.format || '', day: ep.day || '', body: ep.body || '' });
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    try {
      await api(`items/${ep.id}`, { method: 'PATCH', body: { ...f, day: f.day || null } });
      onSaved();
    } catch (err) { setError(err.message); }
  }
  async function remove() {
    if (!(await confirmAction(`"${ep.title}" epizodi o'chirilsinmi?`))) return;
    await api(`items/${ep.id}`, { method: 'DELETE' });
    onSaved(true);
  }
  return (
    <Sheet title="Epizod" onClose={onClose}>
      <form onSubmit={save}>
        <label className="field"><span>Mehmon</span><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required maxLength={300} /></label>
        <div className="field-row">
          <label className="field"><span>Mavzu / soha</span><input value={f.format} onChange={(e) => setF({ ...f, format: e.target.value })} placeholder="Masalan: savdo bo'limi" maxLength={40} /></label>
          <label className="field"><span>Suratga olish sanasi</span><input type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} /></label>
        </div>
        <label className="field"><span>Izoh</span><textarea value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} maxLength={4000} placeholder="Kontakt, kelishuv, mavzu" /></label>
        {error && <p className="error">{error}</p>}
        <button className="btn wide">Saqlash</button>
      </form>
      <button className="link-btn danger-text" onClick={remove}>O'chirish</button>
    </Sheet>
  );
}
