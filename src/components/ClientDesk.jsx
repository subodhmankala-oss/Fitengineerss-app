import { getLocalDateString, parseLocalDateString } from '../utils/dateUtils';
import { getWeeklyMuscleStats } from '../utils/muscleAnalytics';
import { formatMeas, formatMeasDelta } from '../utils/lengthUnits';
import './ClientDesk.css';

// Desktop-only pieces of the coach's client screen (wide layout, 2026-12-04):
// the sidebar's This week strip, the Live Log's exercise list and week
// muscles rail, History → Weekly's past weeks, and Measurements' chart +
// tiles + table. Phones never render these.

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

// Monday-start week holding `date`, shifted by `offset` whole weeks.
function weekOf(date = new Date(), offset = 0) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  d.setDate(d.getDate() - (day === 0 ? 6 : day - 1) + offset * 7);
  return Array.from({ length: 7 }, (_, i) => {
    const c = new Date(d);
    c.setDate(d.getDate() + i);
    return getLocalDateString(c);
  });
}

const kcalOf = (s) => Math.round(Number(s?.caloriesBurned) || 0);
const shortDay = (iso) => parseLocalDateString(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

// Sidebar: Mon–Sun, a filled day for each workout (darker = more kcal).
// A day opens in History → Daily.
export function ClientWeekStrip({ sessions, onOpenDay }) {
  const days = weekOf();
  const todayStr = getLocalDateString();
  const byDate = {};
  (sessions || []).forEach(s => { if (s?.date) byDate[s.date] = s; });
  const done = days.filter(d => byDate[d]);
  const kcal = done.reduce((n, d) => n + kcalOf(byDate[d]), 0);
  const maxKcal = Math.max(1, ...done.map(d => kcalOf(byDate[d])));
  return (
    <div className="cdk-week">
      <div className="cdk-label">This week</div>
      <div className="cdk-week-days">
        {days.map((d, i) => {
          const s = byDate[d];
          const level = s ? 0.35 + 0.65 * (kcalOf(s) / maxKcal) : 0;
          return (
            <button
              key={d}
              type="button"
              className={`cdk-week-day${s ? ' is-done' : ''}${d === todayStr ? ' is-today' : ''}`}
              disabled={!s}
              onClick={() => s && onOpenDay?.(d)}
              title={s ? `${s.planName || 'Workout'} · ${shortDay(d)}` : shortDay(d)}
              aria-label={s ? `${s.planName || 'Workout'} on ${shortDay(d)}` : `${shortDay(d)}, no workout`}
            >
              <span className="cdk-week-letter">{DAY_LETTERS[i]}</span>
              <span className="cdk-week-cell" style={s ? { '--lvl': level } : undefined} />
            </button>
          );
        })}
      </div>
      <div className="cdk-muted">
        {done.length === 0
          ? 'No workouts yet this week'
          : `${done.length} workout${done.length === 1 ? '' : 's'}${kcal ? ` · ${kcal.toLocaleString()} kcal` : ''}`}
      </div>
    </div>
  );
}

// Live Log, left column: the day's exercises with sets done; a click scrolls
// that exercise's card into view. "Next" = first exercise with sets to go.
export function LiveExerciseNav({ exercises, onJump }) {
  const list = exercises || [];
  const nextIdx = list.findIndex(ex => (ex.sets || []).some(s => !s.isCompleted));
  const doneSets = list.reduce((n, ex) => n + (ex.sets || []).filter(s => s.isCompleted).length, 0);
  const totalSets = list.reduce((n, ex) => n + (ex.sets || []).length, 0);
  return (
    <nav className="cdk-card cdk-exnav" aria-label="Exercises in this workout">
      <div className="cdk-exnav-head">
        <span className="cdk-label">Exercises</span>
        <span className="cdk-muted">{doneSets} / {totalSets} sets</span>
      </div>
      <div className="cdk-bar"><span style={{ width: `${totalSets ? (doneSets / totalSets) * 100 : 0}%` }} /></div>
      {list.length === 0 && <div className="cdk-muted">No exercises yet</div>}
      {list.map((ex, i) => {
        const sets = ex.sets || [];
        const d = sets.filter(s => s.isCompleted).length;
        const all = sets.length > 0 && d === sets.length;
        return (
          <button
            key={`${ex.name}-${i}`}
            type="button"
            className={`cdk-exnav-row${i === nextIdx ? ' is-next' : ''}${all ? ' is-done' : ''}`}
            onClick={() => onJump?.(i)}
          >
            <span className="cdk-exnav-tick" aria-hidden="true">
              {all ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>
              ) : null}
            </span>
            <span className="cdk-exnav-name">{ex.name}</span>
            <span className="cdk-exnav-count">{d}/{sets.length}</span>
          </button>
        );
      })}
    </nav>
  );
}

const STATUS_TONE = {
  neglected: 'neg', undertrained: 'low', slightly_low: 'low', optimal: 'ok', high_volume: 'hi',
};

// Live Log, right column: this week's sets per muscle (saved workouts + the
// sets ticked so far), against the client's level targets.
export function LiveWeekMuscles({ logs, level, onOpenMap }) {
  const days = weekOf();
  const stats = getWeeklyMuscleStats(logs || [], days[0], days[6], { level })
    .slice()
    .sort((a, b) => (a.completionPercent - b.completionPercent));
  return (
    <div className="cdk-card cdk-muscles">
      <div className="cdk-label">This week's muscles</div>
      {stats.map(s => {
        const tone = STATUS_TONE[s.status.key] || 'low';
        return (
          <div key={s.muscle} className="cdk-mrow" title={`${s.sets} of ${s.target} sets · ${s.status.label}`}>
            <span className="cdk-mrow-name">{s.muscle}</span>
            <span className={`cdk-mrow-bar tone-${tone}`}><span style={{ width: `${Math.min(100, s.completionPercent)}%` }} /></span>
            <span className="cdk-mrow-num">{s.sets}/{s.target}</span>
          </div>
        );
      })}
      {onOpenMap && (
        <button type="button" className="cdk-link" onClick={onOpenMap}>Open muscle map →</button>
      )}
    </div>
  );
}

// History → Weekly, beside the week panel: the weeks before it as bars of
// days trained, so the coach sees how steady the client has been.
export function PastWeeksCard({ sessions, weekOffset, onPickWeek, count = 8 }) {
  const byDate = {};
  (sessions || []).forEach(s => { if (s?.date) byDate[s.date] = s; });
  const weeks = Array.from({ length: count }, (_, i) => {
    const offset = -i;
    const days = weekOf(new Date(), offset);
    const done = days.filter(d => byDate[d]);
    const mins = Math.round(done.reduce((n, d) => n + (Number(byDate[d].durationSeconds) || 0), 0) / 60);
    const kcal = done.reduce((n, d) => n + kcalOf(byDate[d]), 0);
    const ws = parseLocalDateString(days[0]);
    const we = parseLocalDateString(days[6]);
    const label = offset === 0 ? 'This week' : offset === -1 ? 'Last week'
      : `${ws.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${we.toLocaleDateString('en-US', ws.getMonth() === we.getMonth() ? { day: 'numeric' } : { month: 'short', day: 'numeric' })}`;
    return { offset, label, days: done.length, mins, kcal };
  });
  const most = Math.max(3, ...weeks.map(w => w.days));
  return (
    <div className="cdk-card cdk-past">
      <div className="cdk-label">Week by week</div>
      {weeks.map(w => (
        <button
          key={w.offset}
          type="button"
          className={`cdk-past-row${w.offset === weekOffset ? ' is-on' : ''}`}
          onClick={() => onPickWeek?.(w.offset)}
        >
          <span className="cdk-past-name">{w.label}</span>
          <span className="cdk-past-bar"><span style={{ width: `${(w.days / most) * 100}%` }} /></span>
          <span className="cdk-past-num">
            {w.days ? `${w.days} day${w.days === 1 ? '' : 's'}${w.mins ? ` · ${w.mins} min` : ''}${w.kcal ? ` · ${w.kcal} kcal` : ''}` : '—'}
          </span>
        </button>
      ))}
    </div>
  );
}

// Measurements (desktop): weight trend, latest tiles with change since the
// entry before, and every entry as a table row.
export function MeasurementsDesk({ entries, fields, units, onDelete }) {
  const list = entries || [];
  const latest = list[0];
  const previous = list[1];
  const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
  const weights = list
    .filter(e => Number.isFinite(parseFloat(e.measurements?.weight)))
    .map(e => ({ at: e.measuredAt, kg: parseFloat(e.measurements.weight) }))
    .reverse();
  const tileFields = fields.filter(f => f.key !== 'weight' && latest?.measurements?.[f.key] != null && latest.measurements[f.key] !== '');
  const tableFields = fields.filter(f => list.some(e => e.measurements?.[f.key] != null && e.measurements[f.key] !== ''));

  return (
    <div className="cdk-meas">
      <div className="cdk-meas-top">
        <WeightChart points={weights} />
        <div className="cdk-card cdk-meas-latest">
          <div className="cdk-meas-latest-head">
            <strong>Latest · {fmtDate(latest.measuredAt)}</strong>
            {previous && <span className="cdk-muted">vs {fmtDate(previous.measuredAt)}</span>}
          </div>
          {tileFields.length === 0 ? (
            <div className="cdk-muted">Only weight was recorded.</div>
          ) : (
            <div className="cdk-meas-tiles">
              {tileFields.map(({ key, label }) => {
                const cur = latest.measurements[key];
                const prev = previous?.measurements?.[key];
                const delta = (prev != null && prev !== '') ? parseFloat(cur) - parseFloat(prev) : null;
                const flat = delta != null && Math.abs(delta) < 0.001;
                return (
                  <div key={key} className="cdk-tile">
                    <span className="cdk-muted">{label}</span>
                    <b>{formatMeas(key, cur, units)}</b>
                    <span className={`cdk-delta${delta == null || flat ? '' : delta > 0 ? ' is-up' : ' is-down'}`}>
                      {delta == null ? 'first entry' : flat ? 'no change' : `${formatMeasDelta(key, delta, units)} since last`}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="cdk-card cdk-meas-table-wrap">
        <table className="cdk-meas-table">
          <thead>
            <tr>
              <th>Date</th>
              {tableFields.map(f => <th key={f.key}>{f.key === 'weight' ? 'Weight' : f.label}</th>)}
              <th aria-label="Delete" />
            </tr>
          </thead>
          <tbody>
            {list.map((entry, idx) => (
              <tr key={entry.id}>
                <td className="cdk-muted">
                  {fmtDate(entry.measuredAt)}
                  {idx === 0 && <span className="cdk-latest-tag">Latest</span>}
                </td>
                {tableFields.map(f => {
                  const v = entry.measurements?.[f.key];
                  return <td key={f.key}>{v != null && v !== '' ? formatMeas(f.key, v, units) : '—'}</td>;
                })}
                <td>
                  <button type="button" className="cdk-del" onClick={() => onDelete(entry)} title="Delete this entry" aria-label={`Delete entry from ${fmtDate(entry.measuredAt)}`}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function WeightChart({ points }) {
  const W = 560;
  const H = 190;
  const pad = { l: 34, r: 14, t: 14, b: 26 };
  if (points.length === 0) {
    return (
      <div className="cdk-card cdk-chart">
        <div className="cdk-muted">Weight</div>
        <div className="cdk-muted" style={{ marginTop: 12 }}>No weight recorded yet.</div>
      </div>
    );
  }
  const first = points[0].kg;
  const last = points[points.length - 1].kg;
  const change = Math.round((last - first) * 10) / 10;
  const lo = Math.min(...points.map(p => p.kg)) - 0.5;
  const hi = Math.max(...points.map(p => p.kg)) + 0.5;
  const x = (i) => pad.l + (points.length === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (points.length - 1));
  const y = (kg) => pad.t + ((hi - kg) / (hi - lo)) * (H - pad.t - pad.b);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.kg).toFixed(1)}`).join(' ');
  const labelEvery = Math.max(1, Math.ceil(points.length / 7));
  const since = new Date(points[0].at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return (
    <div className="cdk-card cdk-chart">
      <div className="cdk-muted">Weight</div>
      <div className="cdk-chart-head">
        <b>{last}</b> kg
        {points.length > 1 && (
          <span className={`cdk-delta${change === 0 ? '' : change > 0 ? ' is-up' : ' is-down'}`}>
            {change === 0 ? 'no change' : `${change > 0 ? '+' : '−'}${Math.abs(change)} kg`} since {since}
          </span>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="cdk-chart-svg" role="img" aria-label={`Weight from ${first} to ${last} kg`}>
        {[lo + 0.5, (lo + hi) / 2, hi - 0.5].map((v, i) => (
          <g key={i}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="cdk-grid" />
            <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" className="cdk-axis">{Math.round(v * 10) / 10}</text>
          </g>
        ))}
        <path d={path} className="cdk-line" />
        {points.map((p, i) => (
          <g key={i}>
            <circle cx={x(i)} cy={y(p.kg)} r="4" className="cdk-dot"><title>{`${p.kg} kg · ${new Date(p.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`}</title></circle>
            {(i % labelEvery === 0 || i === points.length - 1) && (
              <text x={x(i)} y={H - 6} textAnchor="middle" className="cdk-axis">
                {new Date(p.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}
