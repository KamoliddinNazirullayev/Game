import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import Sheet from '../components/Sheet.jsx';
import GoalForm from '../components/GoalForm.jsx';
import GoalRow from '../components/GoalRow.jsx';
import ProjectForm, { PROJECT_STATUS } from '../components/ProjectForm.jsx';

const MAX_FOCUS = 3;
const FILTERS = [['open', 'Faol'], ['achieved', 'Erishilgan'], ['dropped', 'Voz kechilgan']];

export default function Goals({ areas = [] }) {
  const [filter, setFilter] = useState('open');
  const [showSug, setShowSug] = useState(null);
  const [goals, setGoals] = useState(null);
  const [projects, setProjects] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [sheet, setSheet] = useState(null); // {type:'goal'|'suggestion'|'project', data}
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api(`goals?status=${filter}`).then((d) => setGoals(d.goals)).catch((e) => setError(e.message));
    api('projects?status=open').then((d) => setProjects(d.projects)).catch(() => {});
    api('goals/suggestions').then((d) => setSuggestions(d.suggestions)).catch(() => {});
  }, [filter]);
  useEffect(() => { load(); }, [load]);

  async function dismiss(s) {
    const d = await api(`goals/suggestions/${s.key}`, { method: 'POST' });
    setSuggestions(d.suggestions);
  }

  const specSug = suggestions.filter((s) => !s.focus);
  const focusSug = suggestions.filter((s) => s.focus);
  const sugOpen = showSug ?? (goals ? goals.length === 0 : false);
  const list = goals || [];
  const isOpen = filter === 'open';
  const focus = isOpen ? list.filter((g) => g.is_focus) : [];
  const milestones = isOpen ? list.filter((g) => !g.is_focus && g.level === 'milestone') : [];
  const longTerm = isOpen ? list.filter((g) => !g.is_focus && g.level !== 'milestone') : [];
  const byArea = areas.map((a) => ({ area: a, goals: list.filter((g) => g.area_id === a.id) })).filter((x) => x.goals.length);
  const close = () => setSheet(null);
  const saved = () => { close(); load(); };

  return (
    <>
      <header className="page-head">
        <h1>Maqsadlar</h1>
        <p className="muted">Uzoq muddatli maqsad → bosqich → 1–3 ta faol fokus. Progress faqat haqiqiy raqamlardan hisoblanadi.</p>
      </header>

      <div className="row between toolbar">
        <div className="seg" role="tablist">
          {FILTERS.map(([k, l]) => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)} role="tab" aria-selected={filter === k}>{l}</button>)}
        </div>
        <button className="btn sm" onClick={() => setSheet({ type: 'goal' })}>Maqsad qo'shish</button>
      </div>

      {error && <p className="error">{error}</p>}
      {!goals && !error && <p className="muted">Yuklanmoqda…</p>}

      {goals && isOpen && (
        <section className="card">
          <div className="row between"><h2>Faol fokus</h2><span className="muted small">{focus.length}/{MAX_FOCUS}</span></div>
          <div className="focus-slots" aria-hidden="true">{Array.from({ length: MAX_FOCUS }, (_, i) => <span key={i} className={i < focus.length ? 'on' : ''} />)}</div>
          {focus.length === 0 && (
            <p className="muted small">Hozir fokus tanlanmagan. Fokus — shu chorakda asosiy kuch ketadigan 1–3 ta maqsad. Maqsad fokusga olinishi uchun natija, o'lchov, boshlang'ich va maqsad qiymat, muddat hamda kamida bitta keyingi qadam kerak.</p>
          )}
          {focus.length > 0 && <div className="list">{focus.map((g) => <GoalRow key={g.id} goal={g} showArea />)}</div>}
          {focusSug.length > 0 && (
            <>
              <p className="muted small section-note">Audit asosida taklif qilingan fokuslar. Raqamlar yo'q: ularni o'zingiz kiritasiz.</p>
              <ul className="suggestions">
                {focusSug.map((s) => (
                  <li key={s.key}>
                    <div className="grow">
                      <div>{s.title}</div>
                      <div className="muted small">{areas.find((a) => a.key === s.area)?.name} · o'lchov: {s.measure}</div>
                    </div>
                    <button className="btn sm" onClick={() => setSheet({ type: 'suggestion', data: s })}>Ko'rib qo'shish</button>
                    <button className="link small" onClick={() => dismiss(s)}>Kerak emas</button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {isOpen && milestones.length > 0 && (
        <section className="card">
          <h2>Bosqichlar</h2>
          <p className="muted small section-note">Yillik yoki choraklik natijalar. Fokusdan tashqaridagilar.</p>
          <div className="list">{milestones.map((g) => <GoalRow key={g.id} goal={g} showArea />)}</div>
        </section>
      )}
      {isOpen && longTerm.length > 0 && (
        <section className="card">
          <h2>Uzoq muddatli</h2>
          <p className="muted small section-note">Yo'nalish beradi, har kuni ishlash shart emas.</p>
          <div className="list">{longTerm.map((g) => <GoalRow key={g.id} goal={g} showArea />)}</div>
        </section>
      )}

      {goals && goals.length === 0 && !isOpen && (
        <section className="card empty"><p className="muted">Bu ro'yxat bo'sh.</p></section>
      )}
      {!isOpen && byArea.map(({ area, goals: items }) => (
        <section key={area.id} className="card">
          <h2><a className="plain-link" href={`#/areas/${area.key}`}>{area.name}</a></h2>
          <div className="list">{items.map((g) => <GoalRow key={g.id} goal={g} />)}</div>
        </section>
      ))}

      {specSug.length > 0 && isOpen && (
        <button className="glass disclosure" onClick={() => setShowSug((v) => !v)} aria-expanded={sugOpen}>
          <span>Spec'dagi maqsadlar: {specSug.length} ta tasdiqlash kutilmoqda</span><span className="chev" aria-hidden="true">›</span>
        </button>
      )}
      {specSug.length > 0 && isOpen && sugOpen && (
        <section className="card">
          <p className="muted small">Bular siz Product Spec'da yozgan maqsadlar. Tasdiqlamaguningizcha tizimda maqsad hisoblanmaydi. Qo'shishdan oldin raqam va muddatni tekshiring.</p>
          <ul className="suggestions">
            {specSug.map((s) => (
              <li key={s.key}>
                <div className="grow">
                  <div>{s.title}</div>
                  <div className="muted small">{areas.find((a) => a.key === s.area)?.name}{s.target_date ? ` · ${s.target_date.slice(0, 4)}-yil oxirigacha` : ''}{s.target_value == null ? ' · raqam yo\'q' : ''}</div>
                </div>
                <button className="btn sm" onClick={() => setSheet({ type: 'suggestion', data: s })}>Ko'rib qo'shish</button>
                <button className="link small" onClick={() => dismiss(s)}>Kerak emas</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {filter === 'open' && (
        <section className="card">
          <div className="row between">
            <h2>Faol loyihalar</h2>
            <button className="link small" onClick={() => setSheet({ type: 'project' })}>+ Loyiha</button>
          </div>
          {projects.length === 0 ? <p className="muted small">Loyiha yo'q. Loyiha — maqsadga olib boradigan, boshi va oxiri bor ish.</p> : (
            <ul className="plain">
              {projects.map((p) => (
                <li key={p.id} className="row between">
                  <button className="link-row" onClick={() => setSheet({ type: 'project', data: p })}>
                    {p.title}
                    <span className="muted small"> · {p.goal_title || p.area_name}</span>
                  </button>
                  <span className="tag">{PROJECT_STATUS[p.status]}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {sheet?.type === 'goal' && <Sheet title="Yangi maqsad" onClose={close}><GoalForm areas={areas} onSaved={saved} /></Sheet>}
      {sheet?.type === 'suggestion' && (
        <Sheet title="Maqsadni tasdiqlash" onClose={close}>
          <GoalForm areas={areas} initial={sheet.data} onSaved={saved} submitLabel="Tasdiqlash va qo'shish" />
        </Sheet>
      )}
      {sheet?.type === 'project' && (
        <Sheet title={sheet.data ? 'Loyiha' : 'Yangi loyiha'} onClose={close}>
          <ProjectForm areas={areas} goals={goals || []} project={sheet.data} onSaved={saved} />
        </Sheet>
      )}
    </>
  );
}
