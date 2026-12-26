import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import VIEWS from './exercise3dViews.json';
import { EXERCISE_3D_CLIPS, EXERCISE_3D_DATA, getExercise3d } from './exercise3d';

const folder = join(process.cwd(), 'public', EXERCISE_3D_DATA);
const clips = Object.values(EXERCISE_3D_CLIPS);

describe('3D exercise demos', () => {
  it('lists 30 exercises, each with its own clip', () => {
    expect(clips).toHaveLength(30);
    expect(new Set(clips).size).toBe(30);
  });

  it.each(clips)('ships every file %s needs, for both bodies', (clip) => {
    for (const sex of ['male', 'female']) {
      const bytes = readFileSync(join(folder, `clips/${clip}-${sex}.bin`));
      const h = JSON.parse(bytes.subarray(8, bytes.readUInt32LE(4)).toString('utf8'));
      const equipment = [h.prop, h.stationary, ...(h.pieces || []).map(p => p[0]), ...(h.rigid || [])].filter(Boolean);
      const needed = [`skins/${sex}.jpg`, `stills/${clip}-${sex}.webp`, ...[`rigs/${h.rig}`, ...equipment.map(e => `equipment/${e}`)].flatMap(f => [`${f}.json`, `${f}.bin`])];
      expect(needed.filter(f => !existsSync(join(folder, f)))).toEqual([]);
      // counts: the rest of the body, then one group per muscle.
      expect(getExercise3d(Object.keys(EXERCISE_3D_CLIPS).find(id => EXERCISE_3D_CLIPS[id] === clip)).muscles).toHaveLength(h.counts.length - 1);
    }
  });

  it('has two camera angles for every clip and body', () => {
    expect(Object.keys(VIEWS).sort()).toEqual([...clips].sort());
    for (const v of Object.values(VIEWS)) {
      for (const sex of ['male', 'female']) expect(v[sex].map(a => a.size > 0 && a.center.length + a.from.length)).toEqual([6, 6]);
    }
  });

  it('has nothing for an unlisted or missing id', () => {
    for (const id of [null, undefined, '', 'Plank', 'constructor']) expect(getExercise3d(id)).toBeNull();
  });
});
