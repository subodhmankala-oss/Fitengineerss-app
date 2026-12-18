import React from 'react';
import './ProgressPeriodBars.css';

/**
 * Progress tab: Today / This week / This month bars, always all three, each
 * its own colour. The open one has a tint + ring and its detail (Daily,
 * Weekly or Monthly) shows below. `bars`: [{ key, label, done, target, unit,
 * color }] — done/target are numbers, unit is the plural noun ("sets").
 */
export default function ProgressPeriodBars({ bars, active, onSelect }) {
  return (
    <div className="ppb-card glass-panel" role="tablist" aria-label="Progress period">
      {bars.map(({ key, label, done, target, unit, color }) => {
        const pct = target > 0 ? Math.min(100, Math.round((done / target) * 100)) : 0;
        const isOn = key === active;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={isOn}
            className={`ppb-row${isOn ? ' active' : ''}`}
            style={{ '--ppb-color': color }}
            onClick={() => onSelect(key)}
          >
            <span className="ppb-top">
              <span className="ppb-label">{label}</span>
              <span className="ppb-value">
                {done.toLocaleString()} / {target.toLocaleString()} {unit}
              </span>
            </span>
            <span className="ppb-track" aria-hidden="true">
              <span className="ppb-fill" style={{ width: `${pct}%` }} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
