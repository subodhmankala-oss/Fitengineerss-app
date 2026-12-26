import React, { useEffect, useRef, useState } from 'react';
import { demo3dFolder } from '../utils/exercise3dDemo';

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
    const giveUp = (error) => {
      if (closed) return;
      console.warn('3D demo could not be shown:', error);
      fail.current?.();
    };
    (async () => {
      try {
        const { openPlayer } = await import('../utils/exercise3dPlayer');
        if (closed) return;
        player = openPlayer(
          holder.current,
          { data: demo3dFolder() },
          () => giveUp(new Error('WebGL context lost'))
        );
        await player.load(clip, sex, muscles);
        if (!closed) setReady(true);
      } catch (error) {
        giveUp(error);
      }
    })();

    return () => {
      closed = true;
      player?.close();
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
