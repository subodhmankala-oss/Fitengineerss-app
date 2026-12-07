// Small pieces shared by the client's MealCheckSheet and the coach's
// MealCheckCoachSheet. Line icons only (see feedback-ui-style).
import { macroFlags } from '../utils/mealCheck';

const svg = (children, size = 18) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

export const BowlIcon = ({ size }) => svg(<><path d="M4 11h16a1 1 0 0 1 1 1v.5c0 1.5-2.5 5.5-9 5.5s-9-4-9-5.5V12a1 1 0 0 1 1-1z" /><path d="M18.5 11c.4-2.3-.8-4.3-3-5" /><path d="M12 11c.6-2.5 2-4 4-5" /><path d="M8 20h8" /></>, size);
export const CameraIcon = ({ size }) => svg(<><path d="M5 7h1a2 2 0 0 0 2-2a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2" /><circle cx="12" cy="13" r="3" /></>, size);
export const PhotoIcon = ({ size }) => svg(<><path d="M15 8h.01" /><rect x="3" y="3" width="18" height="18" rx="3" /><path d="m3 16 5-5c.9-.9 2.1-.9 3 0l5 5" /><path d="m14 14 1-1c.9-.9 2.1-.9 3 0l3 3" /></>, size);
export const BulbIcon = ({ size }) => svg(<><path d="M3 12h1m8-9v1m8 8h1M5.6 5.6l.7.7m12.1-.7-.7.7" /><path d="M9 16a5 5 0 1 1 6 0a3.5 3.5 0 0 0-1 3a2 2 0 0 1-4 0a3.5 3.5 0 0 0-1-3" /><path d="M9.7 17h4.6" /></>, size);
export const CloseIcon = ({ size = 18 }) => svg(<path d="M18 6 6 18M6 6l12 12" />, size);
export const CheckIcon = ({ size = 14 }) => svg(<path d="m5 12 5 5L20 7" />, size);
export const ClockIcon = ({ size = 14 }) => svg(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>, size);
export const LockIcon = ({ size = 13 }) => svg(<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>, size);

// Big kcal + three macro tiles.
// "↓ Protein low · ↑ Carbs high · ✓ Fat fine" under a meal's numbers
// (mockup option 1, 2026-12-07). Coach and client see the same tags.
export function MacroTags({ totals }) {
  const f = macroFlags(totals);
  if (!f) return null;
  const tags = [
    f.proteinLow ? ['lo', '↓ Protein low'] : ['ok', '✓ Protein fine'],
    f.carbsHigh ? ['hi', '↑ Carbs high'] : ['ok', '✓ Carbs fine'],
    f.fatHigh ? ['hi', '↑ Fat high'] : ['ok', '✓ Fat fine'],
  ];
  return (
    <div className="mc-tags">
      {tags.map(([kind, text]) => <span key={text} className={`mc-tag ${kind}`}>{text}</span>)}
    </div>
  );
}

export function MealTotals({ totals, compact = false }) {
  const low = !!macroFlags(totals)?.proteinLow;
  const pct = (g, kcalPerG) => (totals.kcal ? Math.min(100, Math.round((g * kcalPerG * 100) / totals.kcal)) : 0);
  return (
    <div className={`mc-totals${compact ? ' mc-totals--compact' : ''}`}>
      <div className="mc-kcal">
        <b>{totals.kcal}</b><span>kcal</span>
        <span className="mc-est">estimate</span>
      </div>
      <div className="mc-macros">
        <div className={`mc-macro mc-p${low ? ' mc-low' : ''}`}>
          <span>Protein{low ? ' · low' : ''}</span><b>{totals.protein} g</b>
          <i><em style={{ width: `${pct(totals.protein, 4)}%` }} /></i>
        </div>
        <div className="mc-macro mc-c">
          <span>Carbs</span><b>{totals.carbs} g</b>
          <i><em style={{ width: `${pct(totals.carbs, 4)}%` }} /></i>
        </div>
        <div className="mc-macro mc-f">
          <span>Fat</span><b>{totals.fat} g</b>
          <i><em style={{ width: `${pct(totals.fat, 9)}%` }} /></i>
        </div>
      </div>
    </div>
  );
}

export function MealTip({ tip }) {
  if (!tip) return null;
  return (
    <div className="mc-tip">
      <span className="mc-tip-icon"><BulbIcon size={20} /></span>
      <div>{tip}</div>
    </div>
  );
}
