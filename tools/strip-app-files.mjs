// Runs before every `cap copy` / `cap sync` (the capacitor:copy:before script
// in package.json), so no iOS or Android build carries the 27 MB of 3D demo
// files: the apps load those from the website (see
// src/components/Exercise3DViewer.jsx).
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

rmSync(fileURLToPath(new URL('../dist/exercise-3d', import.meta.url)), { recursive: true, force: true });
