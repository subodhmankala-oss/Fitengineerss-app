import React from 'react';
import StatsStrip from './StatsStrip';
import { getLocalDateString, parseLocalDateString } from '../utils/dateUtils';
import { buildWeekSummary } from '../utils/weekSummary';
import './DateBar.css';
import './WeekHistoryPanel.css';

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

// "725kg" under a tonne, "18.1t" above — keeps the stat cell short.
const formatLifted = (kg) => (kg >= 1000 ? `${(kg / 1000).toFixed(1)}t` : `${Math.round(kg)}kg`);

const formatMins = (sec) => {
  if (sec == null) return null;
  const mins = Math.round(sec / 60);
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`;
};

const Chevron = ({ dir }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={dir === 'left' ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} />
  </svg>
);

const FLAME = 'M12 12c2-2.96 0-7-1-8 0 3.04-1.77 4.74-3 6-1.23 1.26-2 3.24-2 5a6 6 0 1 0 12 0c0-1.53-1.06-3.94-2-5-1.79 3-2.79 3-4 2z';

/**
 * One saved workout as a slim row: weekday + day, name, "sets · kg · time",
 * kcal and a chevron. Used by Weekly and by Monthly's "All workouts" list so
 * both look the same.
 */
export const HistoryRow = ({ dateKey, isToday, name, sets, volume, durationSeconds, kcal, onOpen }) => {
  const date = parseLocalDateString(dateKey);
  const sub = [
    `${sets} ${sets === 1 ? 'set' : 'sets'}`,
    volume > 0 ? `${Math.round(volume).toLocaleString('en-IN')} kg` : null,
    formatMins(durationSeconds),
  ].filter(Boolean).join(' · ');
  return (
    <button type="button" className="cwp-row" onClick={onOpen}>
      <span className={`cwp-date${isToday ? ' cwp-date--today' : ''}`}>
        <small>{isToday ? 'Today' : date.toLocaleDateString('en-US', { weekday: 'short' })}</small>
        <b>{date.getDate()}</b>
      </span>
      <span className="cwp-row-main">
        <b>{name || 'Workout'}</b>
        <small>{sub}</small>
      </span>
      {kcal > 0 && (
        <span className="cwp-kcal" title="kcal burned">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={FLAME} /></svg>
          {Math.round(kcal)}
        </span>
      )}
      <span className="cwp-chev" aria-hidden="true"><Chevron dir="right" /></span>
    </button>
  );
};

const WeekBars = ({ weekDays, sets, lastWeekSets, todayStr }) => {
  const max = Math.max(...sets, ...lastWeekSets, 5);
  const anyLastWeek = lastWeekSets.some(v => v > 0);
  return (
    <div className="cwp-chart">
      <div className="cwp-bars">
        {weekDays.map((d, i) => {
          const v = sets[i];
          const last = lastWeekSets[i];
          const isToday = d === todayStr;
          return (
            <div key={d} className="cwp-col" title={`${v} sets${last ? ` · last week ${last}` : ''}`}>
              {last > 0 && <div className="cwp-ghost" style={{ height: `${(last / max) * 100}%` }} />}
              {v > 0 ? (
                <div className={`cwp-bar${isToday ? ' cwp-bar--today' : ''}`} style={{ height: `${(v / max) * 100}%` }}>
                  <span className="cwp-val">{v}</span>
                </div>
              ) : (
                <div className="cwp-stub" />
              )}
            </div>
          );
        })}
      </div>
      <div className="cwp-days">
        {weekDays.map((d, i) => (
          <span key={d} className={d === todayStr ? 'cwp-day--today' : sets[i] > 0 ? 'cwp-day--on' : ''}>{DAY_LETTERS[i]}</span>
        ))}
      </div>
      {anyLastWeek && <div className="cwp-legend"><i className="cwp-legend-ghost" /> Last week</div>}
    </div>
  );
};

/**
 * History → Weekly, for the client's own dashboard and the coach's view of
 * a client. One panel (title, ‹ week ›, four stats,
 * sets per day against last week) and the week's sessions as slim rows; a row
 * opens that day in the Daily tab.
 */
const WeekHistoryPanel = ({ weekDays, groupedByDate, weekOffset, onWeekOffset, title, onOpenDay }) => {
  const todayStr = getLocalDateString();
  const w = buildWeekSummary(weekDays, groupedByDate, todayStr);
  const ws = parseLocalDateString(weekDays[0]);
  const we = parseLocalDateString(weekDays[6]);
  const sameMonth = ws.getMonth() === we.getMonth();
  const range = `${ws.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${we.toLocaleDateString('en-US', sameMonth ? { day: 'numeric' } : { month: 'short', day: 'numeric' })}`;
  const sessions = [...weekDays].reverse().filter(d => groupedByDate[d]);
  const atNow = weekOffset >= 0;

  return (
    <div className="timeframe-content cwp-wrap">
      <div className="cwp-panel">
        <div className="cwp-head">
          <h3>{title}</h3>
          {w.changePct != null && (
            <span className="cwp-change">
              vs last week <b className={w.changePct >= 0 ? 'up' : 'down'}>{w.changePct >= 0 ? '+' : '−'}{Math.abs(w.changePct)}%</b>
            </span>
          )}
        </div>
        <div className="date-bar cwp-range">
          <button type="button" className="date-bar-step" onClick={() => onWeekOffset(weekOffset - 1)} aria-label="Previous week" title="Previous week">
            <Chevron dir="left" />
          </button>
          <span className="date-bar-label">{range}</span>
          <button type="button" className="date-bar-step" onClick={() => onWeekOffset(Math.min(0, weekOffset + 1))} disabled={atNow} aria-label="Next week" title={atNow ? 'Already on the current week' : 'Next week'}>
            <Chevron dir="right" />
          </button>
        </div>
        <StatsStrip className="mt-2" items={[
          { icon: 'workouts', label: w.days === 1 ? 'day' : 'days', value: w.days },
          { icon: 'sets', label: 'sets', value: w.totalSets },
          { icon: 'volume', label: 'lifted', text: formatLifted(w.volume), value: w.volume },
          { icon: 'kcal', label: 'kcal', value: w.kcal },
        ]} />
        <WeekBars weekDays={weekDays} sets={w.sets} lastWeekSets={w.lastWeekSets} todayStr={todayStr} />
      </div>

      <div className="cwp-list">
        {sessions.length === 0 ? (
          <p className="cwp-empty">{weekOffset === 0 ? 'No workouts logged this week yet.' : 'No workouts logged in this week.'}</p>
        ) : sessions.map(d => {
          const s = groupedByDate[d];
          return (
            <HistoryRow
              key={d}
              dateKey={d}
              isToday={d === todayStr}
              name={s.planName}
              sets={s.sets}
              volume={s.volume}
              durationSeconds={s.durationSeconds}
              kcal={s.caloriesBurned}
              onOpen={() => onOpenDay(d)}
            />
          );
        })}
      </div>
    </div>
  );
};

export default WeekHistoryPanel;
