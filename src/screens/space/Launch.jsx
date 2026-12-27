import { useCallback, useEffect, useState } from 'react';
import { api, haptic, confirmAction } from '../../api.js';
import { SpaceHead, Panel, SpaceTasks, MoneyPanel, AddLine, ItemList } from '../../components/ui.jsx';
import Sheet from '../../components/Sheet.jsx';

/** Epizod holatlari: nomzoddan chiqqungacha. */
export const EP_STAGES = [['candidate', 'Nomzod'], ['agreed', "Rozi bo'ldi"], ['prep', 'Tayyorgarlik'], ['shot', 'Suratga olindi'], ['edit', 'Montaj'], ['published', 'Chiqdi']];
const STAGE_LABEL = Object.fromEntries(EP_STAGES);

/**
 * Master-Class: har epizodda bir sohadan mutaxassis aniq roadmap yozib beradi, siz vaziyatlardan savol berasiz.
 * Sahifa epizodlar atrofida: mehmon, soha, holat; ichida roadmap qadamlari, savollar va vazifalar.
 */
export default function Launch({ space, sub }) {
  if (sub) return <Episode key={sub} space={space} id={sub} />;
  return <LaunchHome space={space} />;
}

function LaunchHome({ space }) {
  const [eps, setEps] = useState(null);
  const [steps, setSteps] = useState(null);
  const [hasMoney, setHasMoney] = useState(false);
  const [showMoney, setShowMoney] = useState(false);
  const load = useCallback(() => {
    api(`items?space_id=${space.id}&kind=episode`).then((d) => setEps(d.items)).catch(() => setEps([]));
    api(`items?space_id=${space.id}&kind=step`).then((d) => setSteps(d.items)).catch(() => setSteps([]));
    api(`money?space_id=${space.id}`).then((d) => setHasMoney(d.entries.length > 0)).catch(() => {});
  }, [space.id]);
  useEffect(() => { load(); }, [load]);

  async function addEpisode(title) {
    await api('items', { method: 'POST', body: { space_id: space.id, kind: 'episode', title, stage: 'candidate', position: (eps?.length || 0) + 1 } });
    load();
  }
  async function toggleStep(s) {
    haptic();
    await api(`items/${s.id}`, { method: 'PATCH', body: { done: !s.done_at } });
    load();
  }
  const list = eps || [];
  const published = list.filter((e) => e.stage === 'published').length;
  const order = (e) => EP_STAGES.findIndex(([k]) => k === e.stage);
  const sorted = [...list].sort((a, b) => (a.stage === 'published') - (b.stage === 'published') || order(b) - order(a) || a.id - b.id);

  return (
    <>
      <SpaceHead space={space} sub="mutaxassis bilan roadmap" right={<span className="pill">{list.length ? `${list.length} epizod · ${published} chiqdi` : 'Hali boshlanmagan'}</span>} />
      <div className="hub-grid">
        <div className="hub-col">
          <Panel title="Epizodlar" right={list.length ? `${list.length} ta` : ''}>
            <AddLine placeholder="Mehmon ismi… (sohasini epizod ichida yozasiz)" onSubmit={addEpisode} />
            {eps === null ? <p className="muted small">Yuklanmoqda…</p> : list.length === 0 ? (
              <p className="muted small empty-line">Har epizod: bir sohadan mutaxassis, u yozib beradigan aniq roadmap va siz beradigan vaziyatli savollar. Birinchi nomzodni yozing.</p>
            ) : (
              <ul className="ep-list">
                {sorted.map((e) => (
                  <li key={e.id}>
                    <a href={`#/s/${space.key}/${e.id}`}>
                      <span className="grow"><b>{e.title}</b>{e.format && <span className="muted small"> · {e.format}</span>}</span>
                      <span className={`pill ${e.stage === 'published' ? 'ok' : e.stage === 'candidate' ? '' : 'warn'}`}>{STAGE_LABEL[e.stage] || 'Nomzod'}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <SpaceTasks space={space} title="Barcha vazifalar" placeholder="Kanal bo'yicha umumiy ish…" />
        </div>
        <div className="hub-col side">
          {steps?.length > 0 && (
            <Panel title="Kanalni tayyorlash" right={`${steps.filter((s) => s.done_at).length} / ${steps.length}`}>
              <ol className="steps-list compact">
                {steps.map((s, i) => (
                  <li key={s.id} className={s.done_at ? 'done' : 'next'}>
                    <button className="step-dot" onClick={() => toggleStep(s)} aria-label={s.done_at ? 'Bajarilmagan deb belgilash' : 'Bajarildi deb belgilash'}>{s.done_at ? '✓' : i + 1}</button>
                    <div className="grow"><p className="step-title">{s.title}</p></div>
                  </li>
                ))}
              </ol>
            </Panel>
          )}
          {hasMoney || showMoney ? <MoneyPanel space={space} onChange={load} /> : (
            <Panel title="Moliya">
              <p className="muted small">Monetizatsiya hali aniq emas. Birinchi xarajat yoki tushum bo'lganda yozing.</p>
              <button className="link-btn" onClick={() => setShowMoney(true)}>+ yozuv</button>
            </Panel>
          )}
        </div>
      </div>
    </>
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

  async function setStage(stage) {
    haptic();
    await api(`items/${ep.id}`, { method: 'PATCH', body: { stage } });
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
        <button className="link-btn" onClick={() => setEdit(true)}>tahrirlash</button>
      </header>
      <div className="chips ep-stages" role="group" aria-label="Holat">
        {EP_STAGES.map(([k, l]) => <button key={k} className={`chip ${ep.stage === k ? 'on' : ''}`} onClick={() => setStage(k)}>{l}</button>)}
      </div>
      <div className="hub-grid even">
        <ItemList space={space} kind="roadmap" extra={{ parent_id: ep.id }} title="Roadmap" placeholder="Mehmon yozib beradigan qadam…"
          empty="Mutaxassis beradigan aniq qadamlar, tartib bilan."
          render={(it) => <span className="grow">{it.title}</span>} />
        <ItemList space={space} kind="question" extra={{ parent_id: ep.id }} title="Savollar" placeholder="Vaziyatli savol… masalan: byudjet $300 bo'lsa nima qilaman?"
          empty="Orada beradigan savollaringiz."
          render={(it) => <span className="grow">{it.title}</span>} />
      </div>
      <SpaceTasks space={space} itemId={ep.id} title="Epizod vazifalari" placeholder={`${ep.title} epizodi uchun vazifa…`} />
      {ep.body && <Panel title="Izoh"><p className="pre small">{ep.body}</p></Panel>}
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
          <label className="field"><span>Soha</span><input value={f.format} onChange={(e) => setF({ ...f, format: e.target.value })} placeholder="Masalan: savdo bo'limi" maxLength={40} /></label>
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
