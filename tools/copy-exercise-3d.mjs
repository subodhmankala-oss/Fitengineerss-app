// Copies the 3D files for every clip listed in src/data/exercise3d.js.
//   git clone https://github.com/cihataykas/talktofit-3d-exercises <folder>
//   (check out the commit named in src/vendor/exercise-player/README.md)
//   node tools/copy-exercise-3d.mjs <folder>
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXERCISE_3D_CLIPS, EXERCISE_3D_DATA } from '../src/data/exercise3d.js';

const source = process.argv[2];
if (!source) throw new Error('Usage: node tools/copy-exercise-3d.mjs <talktofit-3d-exercises folder>');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = join(source, 'data');
const out = join(root, 'public', EXERCISE_3D_DATA);
const catalog = JSON.parse(readFileSync(join(data, 'catalog.json'), 'utf8'));

const files = new Set(['equipment/gym3d-LICENSE.txt']);
const pair = (path) => { files.add(`${path}.json`); files.add(`${path}.bin`); };
const muscles = {};
for (const clip of Object.values(EXERCISE_3D_CLIPS).sort()) {
  const entry = catalog.find((e) => e.id === clip);
  if (!entry) throw new Error(`No clip "${clip}" in the catalog`);
  muscles[clip] = entry.muscles.map((m) => m.share);
  for (const sex of ['male', 'female']) {
    const file = `clips/${clip}-${sex}.bin`;
    const bytes = readFileSync(join(data, file));
    const header = JSON.parse(bytes.subarray(8, bytes.readUInt32LE(4)).toString('utf8'));
    files.add(file).add(`skins/${sex}.jpg`);
    pair(`rigs/${header.rig}`);
    [header.prop, header.stationary, ...(header.pieces || []).map((p) => p[0]), ...(header.rigid || [])]
      .filter(Boolean).forEach((name) => pair(`equipment/${name}`));
  }
}

// stills/ (one picture per clip and body, drawn by us) is kept.
for (const dir of ['clips', 'equipment', 'rigs', 'skins']) rmSync(join(out, dir), { recursive: true, force: true });
for (const file of files) {
  mkdirSync(dirname(join(out, file)), { recursive: true });
  copyFileSync(join(data, file), join(out, file));
}
copyFileSync(join(source, 'LICENSE'), join(out, 'LICENSE.txt'));
// Quarter the graphics memory of the skin pictures (needs ImageMagick).
for (const sex of ['male', 'female']) {
  execFileSync('convert', [join(data, `skins/${sex}.jpg`), '-filter', 'Lanczos', '-resize', '1024x1024', '-quality', '88', join(out, `skins/${sex}.jpg`)]);
}
writeFileSync(join(root, 'src/data/exercise3dMuscles.json'), `${JSON.stringify(muscles, null, 2)}\n`);
console.log(`${files.size} files copied for ${Object.keys(muscles).length} clips`);
