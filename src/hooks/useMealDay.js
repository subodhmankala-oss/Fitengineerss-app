import { useEffect, useState } from 'react';
import { readMealDay, MEAL_DAY_EVENT } from '../utils/mealDay';

// Today's meals / ticks / Veg toggle on this phone (utils/mealDay.js), kept
// in step across the Profile row and the meal chat. A new day starts empty.
export function useMealDay() {
  const [day, setDay] = useState(() => readMealDay());
  useEffect(() => {
    const sync = () => setDay(readMealDay());
    window.addEventListener(MEAL_DAY_EVENT, sync);
    window.addEventListener('focus', sync);
    return () => {
      window.removeEventListener(MEAL_DAY_EVENT, sync);
      window.removeEventListener('focus', sync);
    };
  }, []);
  return day;
}
