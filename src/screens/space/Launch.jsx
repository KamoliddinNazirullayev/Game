import { useCallback, useEffect, useState } from 'react';
import { api, haptic } from '../../api.js';
import { SpaceHead, Panel, SpaceTasks, MoneyPanel, AddLine } from '../../components/ui.jsx';

/** Yangi loyiha shabloni (Master-Class): bosqichma-bosqich ishga tushirish, hozirgi qadam. Raqamlar keyin ochiladi. */
export default function Launch({ space }) {
  const [steps, setSteps] = useState(null);
  const [hasMoney, setHasMoney] = useState(false);
  const load = useCallback(() => {
    api(`items?space_id=${space.id}&kind=step`).then((d) => setSteps(d.items)).catch(() => setSteps([]));
    api(`money?space_id=${space.id}`).then((d) => setHasMoney(d.entries.length > 0)).catch(() => {});
  }, [space.id]);
  useEffect(() => { load(); }, [load]);
  const list = steps || [];
  const current = list.find((s) => !s.done_at);
  const doneN = list.filter((s) => s.done_at).length;
  const started = doneN > 0;
  // Pul paneli 4-bosqichdan yoki birinchi yozuvdan keyin ochiladi
  const showMoney = hasMoney || doneN >= Math.min(3, list.length);

  async function toggle(s) {
    haptic();
    await api(`items/${s.id}`, { method: 'PATCH', body: { done: !s.done_at } });
    load();
  }
  async function addStep(title) {
    await api('items', { method: 'POST', body: { space_id: space.id, kind: 'step', title, position: list.length + 1 } });
    load();
  }

  return (
    <>
      <SpaceHead space={space} right={<span className="pill">{started ? `${doneN} / ${list.length} bosqich` : 'Hali boshlanmagan'}</span>} />
      <div className="hub-grid">
        <Panel title="Ishga tushirish yo'li" right={`${Math.min(doneN + 1, list.length)} / ${list.length}`}>
          <ol className="steps-list">
            {list.map((s, i) => {
              const state = s.done_at ? 'done' : s.id === current?.id ? 'now' : 'next';
              return (
                <li key={s.id} className={state}>
                  <button className="step-dot" onClick={() => toggle(s)} aria-label={s.done_at ? 'Bajarilmagan deb belgilash' : 'Bajarildi deb belgilash'}>{s.done_at ? '✓' : i + 1}</button>
                  <div className="grow"><p className="step-title">{s.title}</p>{s.body && <p className="muted small">{s.body}</p>}</div>
                </li>
              );
            })}
          </ol>
          <AddLine placeholder="Yangi bosqich…" onSubmit={addStep} />
        </Panel>
        <div className="hub-col side">
          {current && (
            <Panel title="Hozirgi qadam" right={current.title}>
              <SpaceTasks space={space} itemId={current.id} bare placeholder={`"${current.title}" uchun vazifa…`} showDone={false} />
              <button className="btn sm" onClick={() => toggle(current)}>Bosqich bajarildi</button>
            </Panel>
          )}
          {showMoney ? <MoneyPanel space={space} onChange={load} /> : (
            <Panel title="Raqamlar va moliya"><p className="muted small">Muntazam chiqarish bosqichigacha bo'sh turadi va hech narsa so'ramaydi.</p></Panel>
          )}
        </div>
      </div>
    </>
  );
}
