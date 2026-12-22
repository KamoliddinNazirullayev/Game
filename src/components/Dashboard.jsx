import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { minutesLabel, shortDate } from '../format.js';

const pctLabel = (x) => (x === null || x === undefined ? '—' : `${Math.round(x * 100)}%`);

/** Hafta: bitta xulosa, 3 ta raqam, bitta tavsiya va haftalik xulosaga kirish. */
export default function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { api('analytics?weeks=4').then(setData).catch((e) => setError(e.message)); }, []);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Yuklanmoqda…</p>;
  const w = data.weeks;
  const label = (x) => shortDate(x.week);

  const stale = data.areas.filter((a) => a.days_since === null || a.days_since >= 7);
  const shared = data.areas.filter((a) => a.share_28d > 0).sort((x, y) => y.share_28d - x.share_28d);
  const unassignedFocus = shared.length ? 0 : w.slice(-4).reduce((sum, x) => sum + (x.focus_min || 0), 0);
  const has = (x) => Boolean(x && (x.focus_min > 0 || x.tasks_done > 0 || x.plan_rate !== null || x.habit_rate !== null));
  const cur = w.at(-1);
  const prev = w.at(-2);
  const advice = pickAdvice({ data, cur, prev, shared, stale, unassignedFocus });

  return (
    <>
      <section className="card verdict">
        <p className="label">Bu hafta · {label(cur)} dan, hali tugamagan</p>
        <p className="verdict-text">{verdict(cur, prev)}</p>
        {has(cur) || has(prev) ? (
          <div className="verdict-stats">
            <Kpi value={pctLabel(cur.plan_rate)} label="reja bajarildi" prev={prev && prev.plan_rate !== null ? pctLabel(prev.plan_rate) : null} />
            <Kpi value={cur.focus_min ? minutesLabel(cur.focus_min) : '—'} label="fokus vaqti" prev={prev?.focus_min ? minutesLabel(prev.focus_min) : null} />
            <Kpi value={pctLabel(cur.habit_rate)} label="odatlar" prev={prev && prev.habit_rate !== null ? pctLabel(prev.habit_rate) : null} />
          </div>
        ) : null}
      </section>

      {advice && (
        <section className="card advice">
          <p className="label">E'tibor bering</p>
          <p>{advice.text}</p>
          {advice.href && <a className="btn sm ghost" href={advice.href}>{advice.action}</a>}
        </section>
      )}

      <a className="card weekly-cta plain-link" href="#/review/weekly">
        <p className="label">Haftalik xulosa · 10 daqiqa</p>
        <p>Nima ishladi, nima xalaqit berdi va keyingi haftaning asosiy natijasi.</p>
        <span className="btn sm dark">Boshlash</span>
      </a>
    </>
  );
}

function Kpi({ value, label, prev }) {
  return (
    <div className="kpi">
      <p className="kpi-value">{value}</p>
      <p className="muted small">{label}</p>
      {prev && <p className="muted small kpi-prev">o'tgan hafta {prev}</p>}
    </div>
  );
}

/** Bitta jumlali xulosa: asosiy ko'rsatkich va o'tgan hafta bilan solishtirish. */
function verdict(cur, prev) {
  if (cur.plan_rate !== null) {
    let s = `Hozircha rejadagi ishlarning ${pctLabel(cur.plan_rate)}i bajarildi.`;
    if (prev && prev.plan_rate !== null) {
      const d = cur.plan_rate - prev.plan_rate;
      s += d >= 0.05 ? " O'tgan haftadan yaxshiroq." : d <= -0.05 ? " O'tgan haftadan pastroq." : " O'tgan hafta bilan deyarli bir xil.";
    }
    return s;
  }
  if (cur.focus_min > 0) return `${minutesLabel(cur.focus_min)} fokus vaqti yozildi, lekin bu hafta kunlik reja tuzilmagan.`;
  if (prev && prev.plan_rate !== null) return `Bu hafta hali reja yo'q. O'tgan hafta rejaning ${pctLabel(prev.plan_rate)}i bajarilgan edi.`;
  return "Hali xulosa uchun ma'lumot kam. Har kuni reja tuzib, kunni yakunlasangiz, shu yerda haftalik xulosa chiqadi.";
}

/** Eng muhim bitta tavsiya. Hech narsa topilmasa, hech narsa ko'rsatilmaydi. */
function pickAdvice({ data, cur, prev, shared, stale, unassignedFocus }) {
  const behind = data.goals.find((g) => g.pace === 'behind' || g.pace === 'overdue');
  if (behind) {
    const exp = behind.expected !== null ? `, shu kungacha ${pctLabel(behind.expected)} kutilgan` : '';
    return { text: `"${behind.title}" maqsadi ${behind.pace === 'overdue' ? "muddatidan o'tib ketgan" : 'orqada qolyapti'}: ${pctLabel(behind.progress)} bajarilgan${exp}.`, href: `#/goals/${behind.id}`, action: 'Maqsadni ochish' };
  }
  if (unassignedFocus > 0) {
    return { text: `So'nggi 4 haftadagi ${minutesLabel(unassignedFocus)} ish vaqti hech bir yo'nalishga bog'lanmagan. Shuning uchun vaqt qayerga ketayotgani ko'rinmaydi.`, href: '#/tasks', action: "Vazifalarga yo'nalish berish" };
  }
  // Past bajarilish haqida faqat tugagan hafta bo'yicha gapiramiz: joriy hafta hali davom etyapti
  if (prev && prev.plan_rate !== null && prev.plan_rate < 0.5) {
    return { text: `O'tgan hafta rejadagi ishlarning ${pctLabel(prev.plan_rate)}i bajarilgan. Kuniga kamroq ish oling: 1–3 ta asosiy ish yetarli.`, href: '#/today', action: 'Bugungi rejani ko\u2018rish' };
  }
  if (prev && prev.habit_rate !== null && prev.habit_rate < 0.5) {
    return { text: "O'tgan hafta odatlar yarmidan kam bajarilgan. Hammasini emas, eng muhim bittasini ushlab turing.", href: '#/habits', action: 'Odatlarni ochish' };
  }
  if (shared.length > 0 && stale.length > 0) {
    return { text: `7 kundan beri harakat yo'q: ${stale.map((a) => a.name).join(', ')}. Hammasi shart emas: 1–2 tasiga e'tibor bering.`, href: '#/areas', action: "Yo'nalishlarni ochish" };
  }
  return null;
}
