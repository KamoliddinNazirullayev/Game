import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import Sheet from '../components/Sheet.jsx';
import GoalForm from '../components/GoalForm.jsx';
import GoalRow from '../components/GoalRow.jsx';
import ProjectForm, { PROJECT_STATUS } from '../components/ProjectForm.jsx';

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

  const sugOpen = showSug ?? (goals ? goals.length === 0 : false);
  const byArea = areas.map((a) => ({ area: a, goals: (goals || []).filter((g) => g.area_id === a.id) })).filter((x) => x.goals.length);
  const close = () => setSheet(null);
  const saved = () => { close(); load(); };

  return (
    <>
      <header className="page-head">
        <h1>Maqsadlar</h1>
        <p className="muted">Qayerga borayotganingiz. Progress faqat haqiqiy raqamlardan hisoblanadi.</p>
      </header>

      <div className="row between toolbar">
        <div className="seg" role="tablist">
          {FILTERS.map(([k, l]) => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)} role="tab" aria-selected={filter === k}>{l}</button>)}
        </div>
        <button className="btn sm" onClick={() => setSheet({ type: 'goal' })}>Maqsad qo'shish</button>
      </div>

      {error && <p className="error">{error}</p>}
      {!goals && !error && <p className="muted">Yuklanmoqda…</p>}
      {goals && goals.length === 0 && (
        <section className="card empty">
          <p className="muted">{filter === 'open' ? "Faol maqsad yo'q. Quyidagi Spec ro'yxatidan tasdiqlang yoki o'zingiz qo'shing." : "Bu ro'yxat bo'sh."}</p>
        </section>
      )}
      {byArea.map(({ area, goals: list }) => (
        <section key={area.id} className="card">
          <h2><a className="plain-link" href={`#/areas/${area.key}`}>{area.name}</a></h2>
          <div className="list">{list.map((g) => <GoalRow key={g.id} goal={g} />)}</div>
        </section>
      ))}

      {suggestions.length > 0 && filter === 'open' && (
        <button className="glass disclosure" onClick={() => setShowSug((v) => !v)} aria-expanded={sugOpen}>
          <span>Spec'dagi maqsadlar: {suggestions.length} ta tasdiqlash kutilmoqda</span><span className="chev" aria-hidden="true">›</span>
        </button>
      )}
      {suggestions.length > 0 && filter === 'open' && sugOpen && (
        <section className="card">
          <p className="muted small">Bular siz Product Spec'da yozgan maqsadlar. Tasdiqlamaguningizcha tizimda maqsad hisoblanmaydi. Qo'shishdan oldin raqam va muddatni tekshiring.</p>
          <ul className="suggestions">
            {suggestions.map((s) => (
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
