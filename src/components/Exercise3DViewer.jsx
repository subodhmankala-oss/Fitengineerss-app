import React, { useEffect, useRef, useState } from 'react';
import { EXERCISE_3D_DATA } from '../data/exercise3d';
import { publicOrigin } from '../native/platform';

// Plays one 3D exercise demo (src/vendor/exercise-player); drag turns the
// body. `onFail` is called when it can't be shown — no WebGL, a failed
// download, a build that has been replaced — so the caller can go back to
// the video.
export default function Exercise3DViewer({ clip, muscles, sex, name, onFail }) {
  const holder = useRef(null);
  const fail = useRef(onFail);
  const [ready, setReady] = useState(false);

  useEffect(() => { fail.current = onFail; });

  useEffect(() => {
    let closed = false;
    let player = null;
    // A new canvas per run: once its WebGL context is given up (below) a
    // canvas can't be used again.
    const canvas = document.createElement('canvas');
    canvas.className = 'guide-3d-canvas';
    holder.current.appendChild(canvas);

    const giveUp = (error) => {
      if (closed) return;
      console.warn('3D demo could not be shown:', error);
      fail.current?.();
    };
    canvas.addEventListener('webglcontextlost', giveUp);

    (async () => {
      try {
        const { DemoPlayer } = await import('../utils/exercise3dPlayer');
        if (closed) return;
        // The iOS/Android apps don't carry these files; they load them from
        // the website (vercel.json allows it).
        player = new DemoPlayer(canvas, { data: publicOrigin() + EXERCISE_3D_DATA });
        await player.load(clip, sex, muscles);
        if (!closed) setReady(true);
      } catch (error) {
        giveUp(error);
      }
    })();

    return () => {
      closed = true;
      if (player) {
        player.dispose();
        // Phones allow only a few live WebGL contexts, and dispose() leaves
        // this one to the garbage collector. Opening guide after guide would
        // run out.
        canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
      }
      canvas.remove();
    };
  }, [clip, muscles, sex]);

  return (
    <div className="guide-3d" ref={holder} role="img" aria-label={`3D demo of ${name}`}>
      {ready ? (
        <span className="guide-3d-hint" aria-hidden="true">Drag to turn</span>
      ) : (
        <div className="guide-image-placeholder guide-image-loading guide-3d-loading">
          <span className="guide-spinner" />
        </div>
      )}
    </div>
  );
}
