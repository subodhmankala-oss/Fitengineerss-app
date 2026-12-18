import { useMemo } from 'react';
import { HeatBodyFigure } from './MuscleAnalytics/MuscleThumbnail';
import { ZONES, muscleEffort, zoneFor } from '../utils/exerciseHeart';
import './WorkoutHeartCards.css';

// Daily tab, when a watch recorded the workout: how hard the heart worked for
// each muscle (on the same body drawing as the muscle map), and heart rate by
// exercise with how fast it settled between sets. `heart` = workout_heart row.
const VERDICTS = {
  good: { label: 'Rest just right', color: '#34d399' },
  short: { label: 'Rest a bit short', color: '#fbbf24' },
  slow: { label: 'Slow to settle', color: '#94a3b8' },
};

function HeartLine({ hr, startedAt, endedAt, setTimes }) {
  const W = 292;
  const H = 96;
  const totalSec = Math.max(1, (Date.parse(endedAt) - Date.parse(startedAt)) / 1000);
  const bpms = hr.line.map((p) => p[1]);
  const lo = Math.max(40, Math.min(...bpms) - 10);
  const hi = Math.max(...bpms) + 10;
  const X = (sec) => 6 + (sec / totalSec) * (W - 12);
  const Y = (bpm) => H - 8 - ((bpm - lo) / Math.max(1, hi - lo)) * (H - 18);
  const d = hr.line.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('');
  const startMs = Date.parse(startedAt);
  const bands = (setTimes || []).map((ex) => {
    const t = ex.times || [];
    if (!t.length) return null;
    const row = hr.exercises.find((e) => e.name === ex.name);
    const zone = row?.avg ? zoneFor(row.avg, hr.hrMax) : null;
    return { name: ex.name, from: (Math.min(...t) - startMs) / 1000 - 45, to: (Math.max(...t) - startMs) / 1000 + 15, color: zone?.color || '#94a3b8' };
  }).filter(Boolean);
  return (
    <svg className="whc-line" viewBox={`0 0 ${W} ${H + 14}`} role="img" aria-label="Heart rate across the workout">
      <path d={d} fill="none" stroke="#f87171" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {bands.map((b) => (
        <rect key={b.name} x={X(Math.max(0, b.from)) + 1} y={H + 4} width={Math.max(2, X(Math.min(totalSec, b.to)) - X(Math.max(0, b.from)) - 2)} height="5" rx="2.5" fill={b.color} />
      ))}
    </svg>
  );
}

export default function WorkoutHeartCards({ heart }) {
  const hr = heart?.hr;
  const effort = useMemo(() => (hr ? muscleEffort(hr.exercises, hr.hrMax) : {}), [hr]);
  if (!hr || !hr.line?.length) return null;
  const colorFor = (m) => effort[m]?.zone?.color || null;
  const muscles = Object.entries(effort).sort((a, b) => b[1].avg - a[1].avg).slice(0, 5);
  return (
    <>
      {muscles.length > 0 && (
        <section className="whc-card" aria-label="Effort by muscle">
          <div className="whc-head"><b>Effort by muscle</b><small>heart rate while each muscle worked</small></div>
          <div className="whc-bodies">
            <HeatBodyFigure view="front" height={200} colorFor={colorFor} />
            <HeatBodyFigure view="back" height={200} colorFor={colorFor} />
          </div>
          <div className="whc-legend">
            {ZONES.map((z) => <span key={z.key}><i style={{ background: z.color }} />{z.label}</span>)}
          </div>
          <ul className="whc-muscles">
            {muscles.map(([m, e]) => (
              <li key={m}><i style={{ background: e.zone?.color }} /><b>{m}</b><span>avg {e.avg} bpm</span></li>
            ))}
          </ul>
        </section>
      )}
      <section className="whc-card" aria-label="Heart rate by exercise">
        <div className="whc-head"><b>Heart rate by exercise</b><small>avg {hr.avg} · peak {hr.peak} bpm</small></div>
        <HeartLine hr={hr} startedAt={heart.started_at} endedAt={heart.ended_at} setTimes={heart.set_times} />
        {hr.exercises.filter((e) => e.avg).map((e) => {
          const v = VERDICTS[e.verdict];
          return (
            <div key={e.name} className="whc-ex">
              <div className="whc-ex-main">
                <b>{e.name}</b>
                <small>{e.sets} {e.sets === 1 ? 'set' : 'sets'} · avg {e.avg} · peak {e.peak} bpm</small>
                {v && <span className="whc-verdict" style={{ '--c': v.color }}>{v.label}</span>}
              </div>
              {e.drop != null && <small className="whc-drop">down {e.drop} bpm{e.restSec ? ` in ${e.restSec} s` : ''}</small>}
            </div>
          );
        })}
        <p className="whc-tip">Recovery is how far your heart rate falls while you rest between sets. A faster drop means a fitter heart.</p>
      </section>
    </>
  );
}
