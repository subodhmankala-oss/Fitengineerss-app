import React from 'react';
import { monthDateStr, monthTotals, heatLevels, volumeChangePct } from '../utils/historyHeat';
import { formatNoteDuration } from '../utils/liveWorkoutTimer';
import './HistoryMonth.css';

const Icon = ({ d, size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const I_LEFT = 'M15 6l-6 6 6 6';
const I_RIGHT = 'M9 6l6 6-6 6';
const I_UP = 'M3 17l6-6 4 4 8-8M14 7h7v7';
const I_DOWN = 'M3 7l6 6 4-4 8 8M14 17h7v-7';
const I_CLOCK = 'M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0M12 7v5l3 3';

const fmt = n => Math.round(n || 0).toLocaleString('en-IN');

/**
 * Monthly History card (option 1 "heat calendar", 2026-11-29): month nav, kg
 * lifted as the headline with a change vs last month, a line of sets /
 * workouts / kcal, and a calendar where each logged day is shaded by effort.
 * Shared by the coach's client History tab and the client's own Monthly tab.
 *
 * byDate: { 'YYYY-MM-DD': { volume, sets, kcal } }
 */
export function HistoryMonthCard({ byDate, monthOffset, setMonthOffset, selectedDateStr, todayStr, onPickDay }) {
  const now = new Date();
  const viewed = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
  const year = viewed.getFullYear();
  const month = viewed.getMonth();
  const days = new Date(year, month + 1, 0).getDate();
  const lead = new Date(year, month, 1).getDay();
  const t = monthTotals(byDate, year, month, todayStr);
  const levels = heatLevels(byDate, year, month);
  const change = volumeChangePct(byDate, year, month, todayStr);

  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(<span key={`b${i}`} className="hm-cell is-blank" />);
  for (let d = 1; d <= days; d++) {
    const key = monthDateStr(year, month, d);
    const future = key > todayStr;
    const lv = levels[key];
    const cls = ['hm-cell'];
    if (lv) cls.push(`lv${lv}`);
    if (key === todayStr) cls.push('is-today');
    if (key === selectedDateStr && key !== todayStr) cls.push('is-selected');
    if (future) cls.push('is-future');
    cells.push(
      <button
        key={key}
        type="button"
        className={cls.join(' ')}
        disabled={future}
        onClick={() => onPickDay(key)}
        aria-label={`${viewed.toLocaleDateString('en-US', { month: 'short' })} ${d}: ${lv ? 'workout logged' : 'rest day'}`}
      >
        {d}
      </button>
    );
  }

  return (
    <div className="hm-card">
      <div className="hm-nav">
        <button type="button" className="hm-nav-btn" onClick={() => setMonthOffset(monthOffset - 1)} aria-label="Previous month"><Icon d={I_LEFT} size={16} /></button>
        <span className="hm-month">{viewed.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</span>
        <button type="button" className="hm-nav-btn" onClick={() => setMonthOffset(Math.min(monthOffset + 1, 0))} disabled={monthOffset >= 0} aria-label="Next month"><Icon d={I_RIGHT} size={16} /></button>
      </div>

      <div className="hm-hero">
        <strong>{fmt(t.volume)}</strong>
        <span className="hm-hero-unit">kg lifted</span>
        {change != null && change !== 0 && (
          <span className={`hm-change ${change > 0 ? 'up' : 'down'}`} title="Compared with the same days last month">
            <Icon d={change > 0 ? I_UP : I_DOWN} size={12} />{change > 0 ? '+' : ''}{change}%
          </span>
        )}
      </div>
      <div className="hm-sub">
        <span><b>{fmt(t.sets)}</b> sets</span>
        <span><b>{t.workouts}</b> {t.workouts === 1 ? 'workout' : 'workouts'}</span>
        {t.kcal > 0 && <span><b>{fmt(t.kcal)}</b> kcal</span>}
      </div>

      <div className="hm-grid hm-weekdays" aria-hidden="true">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((w, i) => <span key={i}>{w}</span>)}
      </div>
      <div className="hm-grid">{cells}</div>
      <div className="hm-legend" aria-hidden="true">
        less <i className="lv1" /><i className="lv2" /><i className="lv3" /><i className="lv4" /> more
      </div>
    </div>
  );
}

/**
 * One saved workout in the history list: date block on the left, name and
 * time, one stats line, then the exercises on a single line ("+4").
 */
export function HistorySessionCard({ dateKey, name, durationSeconds, sets, volume, kcal, exerciseNames = [], isToday, onOpen }) {
  const d = new Date(`${dateKey}T00:00:00`);
  const shown = exerciseNames.slice(0, 3);
  const more = exerciseNames.length - shown.length;
  return (
    <button type="button" className={`hm-session${isToday ? ' is-today' : ''}`} onClick={onOpen}>
      <span className="hm-date">
        <span className="hm-date-wd">{isToday ? 'TODAY' : d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase()}</span>
        <span className="hm-date-d">{d.getDate()}</span>
        <span className="hm-date-m">{d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()}</span>
      </span>
      <span className="hm-session-main">
        <span className="hm-session-top">
          <span className="hm-session-name">{name || 'Custom Routine'}</span>
          {durationSeconds != null && (
            <span className="hm-session-time"><Icon d={I_CLOCK} size={12} />{formatNoteDuration(durationSeconds)}</span>
          )}
        </span>
        <span className="hm-session-stats">
          {sets} {sets === 1 ? 'set' : 'sets'} · {fmt(volume)} kg
          {kcal > 0 && <> · <span className="hm-kcal">{fmt(kcal)} kcal</span></>}
        </span>
        {shown.length > 0 && (
          <span className="hm-session-ex">
            {shown.join(' · ')}{more > 0 && <b> +{more}</b>}
          </span>
        )}
      </span>
    </button>
  );
}
