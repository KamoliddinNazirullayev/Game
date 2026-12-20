export default function Stats({ s }) {
  const byDay = {};
  for (const d of s.daily) byDay[d.day] = (byDay[d.day] || 0) + d.xp;
  const days = [];
  for (let i = 83; i >= 0; i--) days.push(shift(s.today, -i));
  const max = Math.max(1, ...days.map((d) => byDay[d] || 0));
  const last7 = days.slice(-7);
  const week = last7.reduce((a, d) => a + (byDay[d] || 0), 0);
  const prevWeek = days.slice(-14, -7).reduce((a, d) => a + (byDay[d] || 0), 0);
  const activeDays = days.slice(-30).filter((d) => byDay[d]).length;

  const areaWeek = s.areas.map((a) => ({
    ...a,
    w: s.daily.filter((d) => d.area === a.key && d.day >= last7[0]).reduce((x, d) => x + d.xp, 0),
  }));
  const maxA = Math.max(1, ...areaWeek.map((a) => a.w));

  return (
    <>
      <section className="card">
        <div className="kpis">
          <div><b>{week}</b><span>XP shu hafta</span></div>
          <div><b>{prevWeek ? `${week >= prevWeek ? '+' : ''}${Math.round(((week - prevWeek) / prevWeek) * 100)}%` : '—'}</b><span>o'tgan haftaga</span></div>
          <div><b>{activeDays}/30</b><span>faol kunlar</span></div>
        </div>
      </section>
      <section className="card">
        <h2>Faollik (12 hafta)</h2>
        <div className="heat">
          {days.map((d) => {
            const v = byDay[d] || 0;
            return <div key={d} title={`${d}: ${v} XP`} style={{ opacity: v ? 0.25 + 0.75 * (v / max) : 1 }} className={v ? 'on' : ''} />;
          })}
        </div>
      </section>
      <section className="card">
        <h2>Shu hafta sohalar bo'yicha</h2>
        {areaWeek.map((a) => (
          <div key={a.key} className="hbar">
            <span className="lbl">{a.icon} {a.name}</span>
            <div className="track"><div style={{ width: `${(a.w / maxA) * 100}%` }} /></div>
            <span className="num">{a.w}</span>
          </div>
        ))}
      </section>
    </>
  );
}

function shift(day, n) {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
