import { useCallback, useEffect, useState } from 'react';
import { api, haptic, confirmAction } from '../../api.js';
import { SpaceHead, Panel, SpaceTasks, AddLine } from '../../components/ui.jsx';
import Sheet from '../../components/Sheet.jsx';
import { saveSetting } from '../SpacePage.jsx';

/**
 * Bilim: yo'l xaritasi. START → bosqichlar (har birida darslar va oxirida "Sinov") → marra.
 * Bosqich darslar tugaganda emas, amaliy sinov (real natija) bilan yopiladi; sinov topshirilsa, bosqich darslari ham yopiladi.
 * Qattiq qulf yo'q: biladigan bosqichni darhol topshirish mumkin.
 */
const COLORS = ['#F97316', '#8B5CF6', '#22C55E', '#0EA5E9', '#EF4444', '#EAB308', '#EC4899', '#14B8A6'];

/** Bosqich va darslardan ketma-ket tugunlar: har bosqichning darslari, keyin uning sinovi. */
export function buildRoad(stages = [], lessons = []) {
  const rows = stages.map((st, i) => {
    const mine = lessons.filter((l) => l.parent_id === st.id);
    return { stage: st, color: COLORS[i % COLORS.length], nodes: [...mine.map((l) => ({ ...l, type: 'lesson', stageId: st.id })), { ...st, type: 'test', stageId: st.id }] };
  });
  const nodes = rows.flatMap((r) => r.nodes);
  nodes.forEach((n, i) => { n.n = i + 1; });
  return { rows, nodes, current: nodes.find((n) => !n.done_at) || null, done: nodes.filter((n) => n.done_at).length };
}

export default function Learning({ space }) {
  const [stages, setStages] = useState(null);
  const [lessons, setLessons] = useState([]);
  const [courses, setCourses] = useState([]);
  const [node, setNode] = useState(null);
  const [title, setTitle] = useState(false);
  const load = useCallback(async () => {
    const [st, ls, cs] = await Promise.all([
      api(`items?space_id=${space.id}&kind=stage`).catch(() => ({ items: [] })),
      api(`items?space_id=${space.id}&kind=lesson`).catch(() => ({ items: [] })),
      api(`items?space_id=${space.id}&kind=course`).catch(() => ({ items: [] })),
    ]);
    setStages(st.items);
    setLessons(ls.items);
    setCourses(cs.items);
  }, [space.id]);
  useEffect(() => { load(); }, [load]);
  // Telefonda xarita joriy qadamdan ochiladi
  const loaded = stages !== null;
  useEffect(() => {
    if (loaded && window.innerWidth < 700) document.querySelector('.road-node.cur')?.scrollIntoView({ block: 'center' });
  }, [loaded]);

  const road = buildRoad(stages || [], lessons);
  const total = road.nodes.length;
  const pct = total ? Math.round((road.done / total) * 100) : 0;
  const nodeIds = new Set(road.nodes.map((n) => n.id));
  const loose = courses.filter((c) => !c.parent_id || !nodeIds.has(c.parent_id));
  const openNode = node && road.nodes.find((n) => n.id === node);

  async function addStage(t) {
    await api('items', { method: 'POST', body: { space_id: space.id, kind: 'stage', title: t, position: (stages || []).length + 1 } });
    load();
  }

  return (
    <>
      <SpaceHead space={space} sub="o'rganish yo'li" right={
        <button className="head-goal" onClick={() => setTitle(true)}>
          <p className="head-title">{space.settings?.path_title || "Yo'l nomini yozing"}</p>
          <p className="muted small">marra ›</p>
        </button>
      } />
      <section className="card panel road-card">
        <div className="road-top">
          <h2>Mening yo'lim</h2>
          <div className="road-progress"><i style={{ width: `${pct}%` }} /></div>
          <span className="muted small">{road.done} / {total} tugatildi</span>
        </div>
        {stages === null ? <p className="muted small">Yuklanmoqda…</p> : (
          <div className="road">
            <span className="road-start">START</span>
            {road.rows.map((r, ri) => {
              // Yo'lning bosib o'tilgan qismi: boshidan ketma-ket bajarilgan tugunlargacha
              const run = r.nodes.findIndex((n) => !n.done_at);
              const k = run === -1 ? r.nodes.length : run;
              const dp = r.nodes.length > 1 ? Math.max(0, (k - 1) / (r.nodes.length - 1)) : 0;
              const full = k === r.nodes.length && k > 0;
              return (
              <div key={r.stage.id} className={`road-row ${ri % 2 ? 'rev' : ''} ${ri === road.rows.length - 1 ? 'last' : ''} ${full ? 'full' : ''}`} style={{ '--nc': r.color, '--dp': `${dp * 100}%` }}>
                <p className="road-stage-name">{ri + 1}. {r.stage.title}{r.stage.done_at ? ' ✓' : ''}</p>
                <div className="road-nodes">
                  {r.nodes.map((n, k) => {
                    const cur = road.current?.id === n.id;
                    return (
                      <button key={n.id} className={`road-node ${n.type} ${n.done_at ? 'done' : ''} ${cur ? 'cur' : ''}`} style={{ '--zig': [0, 1, 2, 1][(n.n - 1) % 4] }} onClick={() => setNode(n.id)}>
                        <span className="road-dot">{n.type === 'test' ? '★' : n.n}{n.done_at && <b className="road-check">✓</b>}</span>
                        <span className="road-text">
                          <span className="road-label">{n.type === 'test' ? `Sinov: ${r.stage.title}` : n.title}</span>
                          {cur && <span className="road-here">Siz shu yerdasiz</span>}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              );
            })}
            <div className={`road-finish ${road.rows.length % 2 === 0 ? 'left' : ''}`}><span className="road-flag">⚑</span><b>{space.settings?.path_title || 'Marra'}</b></div>
          </div>
        )}
        <AddLine placeholder="Yangi bosqich (oxiriga sinov bilan qo'shiladi)…" onSubmit={addStage} />
      </section>
      <div className="hub-grid">
        <Panel title="Biriktirilmagan kurslar" right={`${loose.length} ta`}>
          {loose.length ? <CourseList courses={loose} nodes={road.nodes} onChanged={load} attach /> : <p className="muted small">Hamma kurslar xaritadagi qadamlarga biriktirilgan.</p>}
          <AddLine placeholder="Kurs yoki kitob nomi…" onSubmit={async (t) => { await api('items', { method: 'POST', body: { space_id: space.id, kind: 'course', title: t } }); load(); }} />
        </Panel>
        <SpaceTasks space={space} itemId="none" title="Qadamsiz ishlar" placeholder="Boshqa o'rganish ishi…" showDone={false} />
      </div>
      {openNode && <NodeSheet space={space} node={openNode} road={road} courses={courses} onClose={() => setNode(null)} onChanged={load} />}
      {title && <PathTitle space={space} onClose={() => setTitle(false)} />}
    </>
  );
}

function NodeSheet({ space, node, road, courses, onClose, onChanged }) {
  const isTest = node.type === 'test';
  const row = road.rows.find((r) => r.stage.id === node.stageId);
  const mine = courses.filter((c) => c.parent_id === node.id);
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ title: node.title, body: node.body || '', proof: '', url: '' });
  const patch = async (id, body) => { await api(`items/${id}`, { method: 'PATCH', body }); onChanged(); };

  async function toggleLesson() {
    haptic();
    await patch(node.id, { done: !node.done_at });
    if (!node.done_at) onClose();
  }
  async function pass(e) {
    e.preventDefault();
    haptic();
    // Sinov topshirildi: bosqich va uning yopilmagan darslari yopiladi
    for (const l of row.nodes.filter((x) => x.type === 'lesson' && !x.done_at)) await api(`items/${l.id}`, { method: 'PATCH', body: { done: true } });
    await patch(node.id, { done: true, proof: f.proof || null, url: f.url || null });
    onClose();
  }
  async function reopen() {
    if (!(await confirmAction('Qayta ochilsinmi?'))) return;
    patch(node.id, { done: false });
  }
  async function saveEdit(e) {
    e.preventDefault();
    await patch(node.id, { title: f.title, body: f.body || null });
    setEdit(false);
  }
  async function remove() {
    if (!(await confirmAction(isTest ? "Butun bosqich (sinov va darslari) o'chirilsinmi? Vazifalar qoladi." : "Dars o'chirilsinmi? Vazifalar qoladi."))) return;
    if (isTest) for (const l of row.nodes.filter((x) => x.type === 'lesson')) await api(`items/${l.id}`, { method: 'DELETE' });
    await api(`items/${node.id}`, { method: 'DELETE' });
    onChanged();
    onClose();
  }
  async function addLesson(t) {
    const pos = row.nodes.filter((x) => x.type === 'lesson').length + 1;
    await api('items', { method: 'POST', body: { space_id: space.id, kind: 'lesson', title: t, parent_id: node.stageId, position: pos } });
    onChanged();
  }

  return (
    <Sheet title={isTest ? `Sinov · ${row.stage.title}` : `${node.n}. ${node.title}`} onClose={onClose}>
      <div className="node-sheet" style={{ '--nc': row.color }}>
        <p className="eyebrow">{isTest ? 'Amaliy sinov: real natija bilan yopiladi' : `Dars · ${row.stage.title}`}</p>
        {edit ? (
          <form onSubmit={saveEdit}>
            <label className="field"><span>Nomi</span><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required maxLength={300} /></label>
            <label className="field"><span>{isTest ? 'Qanday natija bilan yopiladi' : 'Qisqacha nima o\u2018rganiladi'}</span><textarea rows={3} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} maxLength={4000} /></label>
            <div className="row gap"><button className="btn sm">Saqlash</button><button type="button" className="link-btn small" onClick={() => setEdit(false)}>bekor</button><span className="grow" /><button type="button" className="link-btn small danger" onClick={remove}>o'chirish</button></div>
          </form>
        ) : (
          <div className="node-desc">
            <p>{node.body || <span className="muted">{isTest ? 'Sinov matni yozilmagan.' : 'Tavsif yozilmagan.'}</span>}</p>
            <button className="link-btn small" onClick={() => setEdit(true)}>tahrirlash</button>
          </div>
        )}

        {isTest && (node.done_at ? (
          <div className="learn-test passed">
            <p className="small">✓ Topshirildi{node.proof ? `: ${node.proof}` : ''}{node.url && <> · <a href={node.url} target="_blank" rel="noreferrer">havola</a></>}</p>
            <button className="link-btn small" onClick={reopen}>qayta ochish</button>
          </div>
        ) : (
          <form className="learn-test" onSubmit={pass}>
            <label className="field"><span>Natija qisqacha (ixtiyoriy)</span><textarea rows={2} value={f.proof} onChange={(e) => setF({ ...f, proof: e.target.value })} maxLength={1000} /></label>
            <label className="field"><span>Havola (ixtiyoriy)</span><input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} maxLength={500} placeholder="Doc, jadval yoki post" /></label>
            <p className="muted small">Bu bosqichni bilsangiz, darslarni o'tkazib, darhol topshiring: darslari ham yopiladi.</p>
            <button className="btn wide">Sinovni topshirdim</button>
          </form>
        ))}

        <p className="group-label">Kurslar va havolalar</p>
        {mine.length ? <CourseList courses={mine} nodes={road.nodes} onChanged={onChanged} /> : <p className="muted small">Biriktirilmagan. "Biriktirilmagan kurslar"dan shu qadamga ulang yoki shu yerda yozing.</p>}
        <AddLine placeholder="Kurs, kitob yoki havola…" onSubmit={async (t) => { await api('items', { method: 'POST', body: { space_id: space.id, kind: 'course', title: t, parent_id: node.id } }); onChanged(); }} />

        <SpaceTasks key={node.id} space={space} itemId={node.id} title="Vazifalar" placeholder="Dars, mashq yoki amaliy ish…" onChanged={onChanged} />

        {isTest && <AddLine placeholder="Shu bosqichga dars qo'shish…" onSubmit={addLesson} />}
        {!isTest && <button className={`btn wide ${node.done_at ? 'ghost' : ''}`} onClick={toggleLesson}>{node.done_at ? 'Qayta ochish' : 'Bajarildi'}</button>}
      </div>
    </Sheet>
  );
}

function CourseList({ courses, nodes, onChanged, attach = false }) {
  const patch = async (id, body) => { await api(`items/${id}`, { method: 'PATCH', body }); onChanged(); };
  return (
    <ul className="item-list">
      {courses.map((it) => (
        <li key={it.id}>
          <span className={`grow ${it.done_at ? 'muted' : ''}`}>{it.title}</span>
          {attach ? (
            <select className="mini-select" value="" onChange={(e) => e.target.value && patch(it.id, { parent_id: Number(e.target.value) })} aria-label="Qadamga biriktirish">
              <option value="">qadamga ›</option>
              {nodes.map((n) => <option key={n.id} value={n.id}>{n.n}. {n.type === 'test' ? `Sinov: ${n.title}` : n.title}</option>)}
            </select>
          ) : it.done_at ? <button className="pill ok" onClick={() => patch(it.id, { done: false })}>tugadi ✓</button> : (
            <span className="row gap">
              <button className="icon-btn" onClick={() => patch(it.id, { progress_done: Math.max(0, (it.progress_done || 0) - 1) })} aria-label="Kamaytirish">−</button>
              <span className="muted small">{it.progress_done || 0}{it.progress_total ? `/${it.progress_total}` : ''} dars</span>
              <button className="icon-btn" onClick={() => {
                haptic();
                const n = (it.progress_done || 0) + 1;
                patch(it.id, it.progress_total && n >= it.progress_total ? { progress_done: n, done: true } : { progress_done: n });
              }} aria-label="Ko'paytirish">＋</button>
            </span>
          )}
          {!attach && <button className="icon-btn small-x" onClick={() => patch(it.id, { parent_id: null })} aria-label="Ajratish" title="Qadamdan ajratish">✕</button>}
        </li>
      ))}
    </ul>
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
    <Sheet title="Yo'l nomi (marra)" onClose={onClose}>
      <form onSubmit={save}>
        <label className="field"><span>Qayerga borayapsiz</span><input value={v} onChange={(e) => setV(e.target.value)} maxLength={100} autoFocus placeholder="Performance Marketing Strateg" /></label>
        <button className="btn wide">Saqlash</button>
      </form>
    </Sheet>
  );
}
