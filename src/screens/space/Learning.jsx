import { useCallback, useEffect, useState } from 'react';
import { api, haptic } from '../../api.js';
import { SpaceHead, Panel, SpaceTasks, ItemList, AddLine } from '../../components/ui.jsx';
import Sheet from '../../components/Sheet.jsx';
import { saveSetting } from '../SpacePage.jsx';

/**
 * Bilim: bitta o'rganish yo'li (masalan, Performance Marketing Strateg), bosqichlarga bo'lingan.
 * Har bosqichda o'rganish va amaliy ishlar vazifa sifatida turadi; bosqich ishlari tugagach yopiladi.
 */
export default function Learning({ space }) {
  const [stages, setStages] = useState(null);
  const [counts, setCounts] = useState({});
  const [sel, setSel] = useState(null);
  const [title, setTitle] = useState(false);
  const load = useCallback(async () => {
    const d = await api(`items?space_id=${space.id}&kind=stage`).catch(() => ({ items: [] }));
    setStages(d.items);
    const [open, done] = await Promise.all([
      api(`tasks?view=open&space_id=${space.id}`).catch(() => ({ tasks: [] })),
      api(`tasks?view=done&space_id=${space.id}`).catch(() => ({ tasks: [] })),
    ]);
    const c = {};
    for (const t of open.tasks) if (t.item_id) (c[t.item_id] ||= { open: 0, done: 0 }).open++;
    for (const t of done.tasks) if (t.item_id) (c[t.item_id] ||= { open: 0, done: 0 }).done++;
    setCounts(c);
  }, [space.id]);
  useEffect(() => { load(); }, [load]);
  const list = stages || [];
  const current = list.find((s) => !s.done_at);
  const active = list.find((s) => s.id === sel) || current || list[list.length - 1];
  const doneN = list.filter((s) => s.done_at).length;
  const pct = (s) => {
    if (s.done_at) return 100;
    const c = counts[s.id];
    return c && c.open + c.done ? Math.round((c.done / (c.open + c.done)) * 100) : 0;
  };

  async function toggle(s) {
    haptic();
    await api(`items/${s.id}`, { method: 'PATCH', body: { done: !s.done_at } });
    load();
  }
  async function addStage(t) {
    await api('items', { method: 'POST', body: { space_id: space.id, kind: 'stage', title: t, position: list.length + 1 } });
    load();
  }

  return (
    <>
      <SpaceHead space={space} sub="o'rganish yo'li" right={
        <button className="head-goal" onClick={() => setTitle(true)}>
          <p className="head-title">{space.settings?.path_title || "Yo'l nomini yozing"}</p>
          <p className="muted small">{list.length ? `${Math.min(doneN + 1, list.length)}-bosqich / ${list.length}` : ''}</p>
        </button>
      } />
      <div className="hub-grid">
        <Panel title="Yo'l" right={`${doneN} / ${list.length} yopildi`}>
          <ol className="steps-list learn">
            {list.map((s, i) => {
              const state = s.done_at ? 'done' : s.id === current?.id ? 'now' : 'next';
              return (
                <li key={s.id} className={`${state} ${active?.id === s.id ? 'sel' : ''}`}>
                  <button className="step-dot" onClick={() => toggle(s)} aria-label={s.done_at ? 'Qayta ochish' : 'Bosqichni yopish'}>{s.done_at ? '✓' : i + 1}</button>
                  <button className="grow step-body" onClick={() => setSel(s.id)}>
                    <span className="row between"><span className="step-title">{s.title}</span><span className="muted small">{pct(s)}%</span></span>
                    {state !== 'next' && <span className="bar thin"><i style={{ width: `${pct(s)}%` }} /></span>}
                  </button>
                </li>
              );
            })}
          </ol>
          <AddLine placeholder="Yangi bosqich…" onSubmit={addStage} />
        </Panel>
        <div className="hub-col side">
          {active && (
            <Panel title={`${list.indexOf(active) + 1}-bosqich: ${active.title}`}>
              <SpaceTasks key={active.id} space={space} itemId={active.id} bare placeholder="Dars, kitob bobi yoki amaliy ish…" />
              {!active.done_at && <div className="row between"><span className="muted small">Bosqich amaliy ish bajarilganda yopiladi.</span><button className="btn sm" onClick={() => toggle(active)}>Bosqichni yopish</button></div>}
            </Panel>
          )}
          <SpaceTasks space={space} itemId="none" title="Bosqichsiz ishlar" placeholder="Boshqa o'rganish ishi…" showDone={false} />
          <ItemList space={space} kind="course" title="Kurslar kutubxonasi" placeholder="Kurs yoki kitob nomi…" empty="Video kurslar va kitoblar shu yerda."
            render={(it, { patch }) => (
              <>
                <span className={`grow ${it.done_at ? 'muted' : ''}`}>{it.title}</span>
                {it.done_at ? <button className="pill ok" onClick={() => patch({ done: false })}>tugadi ✓</button> : (
                  <span className="row gap">
                    <button className="icon-btn" onClick={() => patch({ progress_done: Math.max(0, (it.progress_done || 0) - 1) })} aria-label="Kamaytirish">−</button>
                    <span className="muted small">{it.progress_done || 0}{it.progress_total ? `/${it.progress_total}` : ''} dars</span>
                    <button className="icon-btn" onClick={() => {
                      const n = (it.progress_done || 0) + 1;
                      patch(it.progress_total && n >= it.progress_total ? { progress_done: n, done: true } : { progress_done: n });
                    }} aria-label="Ko'paytirish">＋</button>
                  </span>
                )}
              </>
            )} />
        </div>
      </div>
      {title && <PathTitle space={space} onClose={() => setTitle(false)} />}
    </>
  );
}

function PathTitle({ space, onClose }) {
  const [v, setV] = useState(space.settings?.path_title || '');
  async function save(e) {
    e.preventDefault();
    await saveSetting(space, { path_title: v || null });
    onClose();
  }
  return (
    <Sheet title="Yo'l nomi" onClose={onClose}>
      <form onSubmit={save}>
        <label className="field"><span>Qayerga borayapsiz</span><input value={v} onChange={(e) => setV(e.target.value)} maxLength={100} autoFocus placeholder="Performance Marketing Strateg" /></label>
        <button className="btn wide">Saqlash</button>
      </form>
    </Sheet>
  );
}
