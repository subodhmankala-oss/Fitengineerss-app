import { useState } from 'react';
import { readStepGoal, saveStepGoal } from '../utils/stepsWeek';

// The client's daily step goal (6k to 12k), kept on this phone.
export function useStepGoal() {
  const [goal, setGoal] = useState(() => readStepGoal());
  const choose = (g) => { saveStepGoal(g); setGoal(g); };
  return [goal, choose];
}
