import { STEP_GOALS, stepsStats } from '../utils/stepsWeek';
import './StepsDetail.css';

// Progress tab, Steps open: seven day bars with the goal line, the best day
// and how many days reached the goal. `goal` and `onGoal` are owned by the
// dashboard so the Steps row above shows the same target.
export default function StepsDetail({ days, goal, onGoal }) {
  const stats = stepsStats(days, goal);
  const top = Math.max(goal, ...days.map((d) => d.steps), 1);
  const weekday = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short' });
  return (
    <div className="steps-detail">
      <div className="sd-card">
        <div className="sd-head"><b>Steps · last 7 days</b><small>avg {stats.avg.toLocaleString()}</small></div>
        <div className="sd-bars">
          {days.map((d, i) => (
            <div key={d.day} className={`sd-bar${d.steps >= goal ? ' hit' : ''}${i === days.length - 1 ? ' today' : ''}`} style={{ height: `${Math.max(3, (d.steps / top) * 100)}%` }} title={`${d.steps.toLocaleString()} steps`} />
          ))}
          <span className="sd-goal" style={{ bottom: `${(goal / top) * 100}%` }} />
        </div>
        <div className="sd-days">
          {days.map((d, i) => <span key={d.day} className={i === days.length - 1 ? 't' : ''}>{i === days.length - 1 ? 'Today' : weekday(d.day)}</span>)}
        </div>
        <div className="sd-note">Dashed line is your goal. Orange bars reached it.</div>
        <div className="sd-goals" role="group" aria-label="Daily step goal">
          {STEP_GOALS.map((g) => (
            <button key={g} type="button" className={g === goal ? 'on' : ''} onClick={() => onGoal(g)}>{g.toLocaleString()}</button>
          ))}
        </div>
      </div>
      <div className="sd-two">
        <div className="sd-card"><small>Best day</small><b className="sd-orange">{stats.best.toLocaleString()}</b></div>
        <div className="sd-card"><small>Goal reached</small><b>{stats.hit} of {stats.count}</b></div>
      </div>
      <div className="sd-source">From Apple Health</div>
    </div>
  );
}
