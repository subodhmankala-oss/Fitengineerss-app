// Which camera angle a looping 3D demo shows. Changes only when the loop
// starts over, so a rep is never cut in half, and keeps each angle for at
// least `minFrames` (30 per second). next(frame) returns the angle to cut to,
// or null to stay.
export function createAngleSwitcher(angles, frames, minFrames = 150) {
  const loopsPerAngle = Math.max(1, Math.ceil(minFrames / Math.max(1, frames)));
  let last = 0;
  let loops = 0;
  let at = 0;
  return {
    next(frame) {
      const startedOver = frame < last;
      last = frame;
      if (!startedOver || ++loops < loopsPerAngle || angles.length < 2) return null;
      loops = 0;
      at = (at + 1) % angles.length;
      return angles[at];
    }
  };
}
