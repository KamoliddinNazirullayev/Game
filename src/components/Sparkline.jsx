export default function Sparkline({ points }) {
  if (!points || points.length < 2) return null;
  const W = 72, H = 24;
  const lo = Math.min(...points), hi = Math.max(...points);
  const Y = (v) => (hi === lo ? H / 2 : 2 + (1 - (v - lo) / (hi - lo)) * (H - 4));
  const d = points.map((v, i) => `${i ? 'L' : 'M'}${((i / (points.length - 1)) * W).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ');
  return <svg className="spark" viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><path d={d} /></svg>;
}
