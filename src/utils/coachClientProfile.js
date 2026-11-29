// Rows of the coach's Profile tab for a client (CoachClientProfile.jsx).

export const LEVELS = [
  { key: 'beginner', label: 'Beginner' },
  { key: 'intermediate', label: 'Intermediate' },
  { key: 'advanced', label: 'Advanced' },
];

// client_training_profiles stores 'Beginner' / 'Intermediate' / 'Advanced'
// (a database check); screens here work with the lower-case keys.
export const levelKey = (value) => {
  const key = String(value || '').toLowerCase();
  return LEVELS.some(l => l.key === key) ? key : '';
};
export const storedLevel = (value) => LEVELS.find(l => l.key === levelKey(value))?.label || '';
const num = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));

/** The rows of the details list, in order — blanks show a dash. */
export function profileRows({ client, level, weight, injuries, plan }) {
  const goals = [client.userGoal, client.userSecondaryGoal].filter(Boolean).join(' · ');
  const w = num(weight);
  const kcal = num(client.userCalorieTarget);
  const protein = num(client.userProteinTarget);
  return [
    ['Goal', goals || '-'],
    ['Level', storedLevel(level) || '-'],
    ['Weight', w != null ? `${Math.round(w * 10) / 10} kg` : '-'],
    ['Height', num(client.userHeight) != null ? `${num(client.userHeight)} cm` : '-'],
    ['Age', num(client.userAge) != null ? String(num(client.userAge)) : '-'],
    ['Calories', kcal != null ? `${Math.round(kcal)} kcal / day` : '-'],
    ['Protein', protein != null ? `${Math.round(protein)} g / day` : '-'],
    ['Plan', plan || 'Not set'],
    ['Injuries', (injuries || '').trim() || 'None'],
  ];
}
