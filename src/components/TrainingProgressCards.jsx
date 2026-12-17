import React from 'react';
import './TrainingProgressCards.css';

const TIERS = [
  ['Beginner', '0-12wk'],
  ['Intermediate', '12-24wk'],
  ['Advanced', '24-36wk'],
  ['Elite', '36wk+'],
];

/**
 * Training Level bar (Beginner → Elite) on the Progress tab. `skillLevel`
 * comes from utils/trainingProgress computeSkillLevel. Idle weeks show three
 * cues: the lost stretch striped amber, an amber marker with a "↓ N" tag, and
 * −N beside the score.
 */
export function TrainingLevelCard({ skillLevel }) {
  const dropping = skillLevel.decay > 0;
  return (
    <div className="tp-card glass-panel">
      <div className="skill-level-heading-row">
        <span className="skill-level-heading">Training Level</span>
        <span className={`skill-level-score ${dropping ? 'is-dropping' : ''}`}>
          {Math.round(skillLevel.score)}<small>/100</small>
          {dropping && <span className="skill-level-score-drop">−{skillLevel.decay}</span>}
        </span>
      </div>
      <div className="skill-level-bar" title={`${Math.round(skillLevel.score)}/100 — earned from consistency and progressive overload over your whole training history, not just recent activity`}>
        <div className={`skill-level-track ${dropping ? 'is-dropping' : ''}`}>
          {TIERS.map(([tier], i) => (
            <div key={tier} className={`skill-level-segment ${i < skillLevel.tierIndex ? 'filled' : ''}`}>
              {/* The current tier fills only up to the marker. */}
              {i === skillLevel.tierIndex && (
                <div className="skill-level-segment-fill" style={{ width: `${skillLevel.withinTierPct * 100}%` }} />
              )}
              {skillLevel.lostTo > i && skillLevel.lostFrom < i + 1 && skillLevel.lostTo > skillLevel.lostFrom && (
                <div
                  className="skill-level-lost"
                  data-testid="skill-level-lost"
                  style={{
                    left: `${Math.max(0, skillLevel.lostFrom - i) * 100}%`,
                    width: `${(Math.min(1, skillLevel.lostTo - i) - Math.max(0, skillLevel.lostFrom - i)) * 100}%`
                  }}
                />
              )}
              {i === skillLevel.tierIndex && (
                <div className={`skill-level-marker ${dropping ? 'is-dropping' : ''}`} style={{ left: `${skillLevel.withinTierPct * 100}%` }} />
              )}
              {i === skillLevel.tierIndex && dropping && (
                <span
                  className="skill-level-drop-tag"
                  style={{ left: `clamp(16px, ${skillLevel.withinTierPct * 100}%, calc(100% - 16px))` }}
                  aria-label={`Down ${skillLevel.decay} ${skillLevel.decay === 1 ? 'point' : 'points'}`}
                >
                  <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M5 12l7 7 7-7" /></svg>
                  {skillLevel.decay}
                </span>
              )}
            </div>
          ))}
        </div>
        <div className="skill-level-labels">
          {TIERS.map(([tier, weeks], i) => (
            <span key={tier} className={`skill-level-label-item ${i === skillLevel.tierIndex ? 'active' : ''}`}>
              {tier}
              <em>{weeks}</em>
            </span>
          ))}
        </div>
        {dropping && (
          <p className="skill-level-decay">
            −{skillLevel.decay} {skillLevel.decay === 1 ? 'point' : 'points'}: {skillLevel.decay === 1 ? 'a week' : `${skillLevel.decay} weeks`} without a workout. Log one to stop the drop.
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Best Lift on the Progress tab: the top PR highlighted, then up to 9 more
 * exercises' own PRs (10 in all, no "more" link). `lifts` comes from
 * utils/trainingProgress computeBestLifts.
 */
export function BestLiftCard({ lifts }) {
  return (
    <div className="tp-card best-lift-card glass-panel">
      <span className="best-lift-eyebrow">Best Lift</span>
      <strong>{lifts.label}</strong>
      {lifts.dateLabel && <span className="best-lift-date">{lifts.dateLabel}</span>}
      {lifts.otherPRs.length > 0 && (
        <div className="other-prs-list">
          {lifts.otherPRs.slice(0, 9).map(p => (
            <div key={p.name} className="other-pr-row">
              <span>{p.name}</span>
              <strong>{p.weight}kg</strong>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
