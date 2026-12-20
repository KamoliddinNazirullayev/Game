import { useTimer, useElapsed, stopTimer } from '../timer.js';

export default function TimerBar() {
  const timer = useTimer();
  const elapsed = useElapsed(timer?.started_at);
  if (!timer) return null;
  return (
    <div className="timer-bar" role="status">
      <span className="dot" aria-hidden="true" />
      <span className="grow ellipsis">{timer.task_title}</span>
      <b className="mono">{elapsed}</b>
      <button className="btn sm" onClick={() => stopTimer()}>To'xtatish</button>
    </div>
  );
}
