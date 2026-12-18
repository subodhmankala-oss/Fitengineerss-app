import { formatSecondsToTimeString } from '../utils/liveWorkoutTimer';
import { calorieSource } from '../utils/watchCalories';
import './WatchCaloriesCard.css';

// "Calories burned" on the Daily tab when a watch measured the workout.
// A workout the watch did not measure is left to the kcal tile above, so
// nobody sees a made-up comparison. A day with both kinds says "Mixed".
const R = 42;
const C = 2 * Math.PI * R;

export default function WatchCaloriesCard({ kcal, durationSeconds, avgHr, maxHr, watchSessions, sessions }) {
  const source = calorieSource(watchSessions, sessions);
  if (source === 'calculated' || !(kcal > 0)) return null;
  const goal = Math.max(kcal, 600); // ring fills against 600 kcal, a full ring from there up
  const filled = Math.min(1, kcal / goal) * C;
  return (
    <div className="wcc" role="group" aria-label="Calories burned">
      <div className="wcc-head">
        <b>Calories burned</b>
        <span className="wcc-chip">{source === 'watch' ? 'Measured by watch' : 'Mixed'}</span>
      </div>
      <div className="wcc-body">
        <div className="wcc-ring">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r={R} className="wcc-track" />
            <circle cx="50" cy="50" r={R} className="wcc-fill" strokeDasharray={`${filled} ${C}`} transform="rotate(-90 50 50)" />
          </svg>
          <div className="wcc-num"><b>{Math.round(kcal)}</b><small>kcal burned</small></div>
        </div>
        <div className="wcc-rows">
          {durationSeconds > 0 && <div><span>Workout time</span><b>{formatSecondsToTimeString(durationSeconds)}</b></div>}
          {avgHr > 0 && <div><span>Avg heart rate</span><b className="wcc-hr">{Math.round(avgHr)} bpm</b></div>}
          {maxHr > 0 && <div><span>Peak heart rate</span><b className="wcc-hr">{Math.round(maxHr)} bpm</b></div>}
        </div>
      </div>
    </div>
  );
}
