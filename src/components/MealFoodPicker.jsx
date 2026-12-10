import { useState } from 'react';
import { searchFoods, amountText } from '../utils/foodTable';

// Pick a food from the fixed food table — used to fix a scan before sending
// (change a wrong food, or add one the AI missed). No AI call: the numbers
// come straight from utils/foodTable.js.
export default function MealFoodPicker({ title, onPick, onCancel }) {
  const [q, setQ] = useState('');
  const foods = searchFoods(q, 6);
  return (
    <div className="mc-picker" role="group" aria-label={title}>
      <div className="mc-picker-head">
        <b>{title}</b>
        <button type="button" className="mc-picker-cancel" onClick={onCancel}>Cancel</button>
      </div>
      <input
        type="search"
        className="mc-picker-input"
        value={q}
        autoFocus
        placeholder="Search: poha, egg, chole…"
        onChange={e => setQ(e.target.value)}
        aria-label="Search foods"
      />
      <div className="mc-picker-list">
        {foods.length === 0 && <div className="mc-picker-empty">Not in our list. Pick the closest food.</div>}
        {foods.map(f => (
          <button key={f.key} type="button" className="mc-picker-opt" onClick={() => onPick(f)}>
            <span>{f.name}</span>
            <small>per {amountText(f, 1)}</small>
          </button>
        ))}
      </div>
    </div>
  );
}
