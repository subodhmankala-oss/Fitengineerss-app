// Numbers for the Steps detail on the Progress tab. days = [{ day, steps }]
// oldest first, today last. Pure, so it can be tested without a phone.
export const STEP_GOALS = [6000, 8000, 10000, 12000];
export const DEFAULT_STEP_GOAL = 10000;
const GOAL_KEY = 'stepGoal';

export const readStepGoal = (storage = localStorage) => {
  try {
    const n = Number(storage.getItem(GOAL_KEY));
    return STEP_GOALS.includes(n) ? n : DEFAULT_STEP_GOAL;
  } catch { return DEFAULT_STEP_GOAL; }
};
export const saveStepGoal = (n, storage = localStorage) => {
  try { if (STEP_GOALS.includes(n)) storage.setItem(GOAL_KEY, String(n)); } catch { /* storage blocked */ }
};

export function stepsStats(days, goal = DEFAULT_STEP_GOAL) {
  const list = (days || []).filter((d) => Number.isFinite(d?.steps));
  if (!list.length) return { today: 0, avg: 0, best: 0, hit: 0, count: 0 };
  const today = list.at(-1).steps;
  const past = list.slice(0, -1);
  const basis = past.length ? past : list;
  const avg = Math.round(basis.reduce((a, d) => a + d.steps, 0) / basis.length);
  return {
    today,
    avg,
    best: Math.max(...list.map((d) => d.steps)),
    hit: list.filter((d) => d.steps >= goal).length,
    count: list.length,
  };
}
