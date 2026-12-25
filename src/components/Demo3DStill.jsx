import React, { useState } from 'react';
import { demo3dStill } from '../utils/exercise3dDemo';
import { useBodySex } from './MuscleAnalytics/bodySex';

// A still of an exercise's 3D demo with a play icon; tapping it opens the
// moving one in the Form Guide. A still because several live demos on one
// screen are too heavy for a phone. Shows `fallback` if it can't load.
export default function Demo3DStill({ clip, name, onOpen, fallback = null }) {
  const sex = useBodySex();
  const [failed, setFailed] = useState(false);
  if (failed) return fallback;
  return (
    <button type="button" className="demo-3d-still" aria-label={`Play the 3D demo of ${name}`} onClick={onOpen}>
      <img src={demo3dStill(clip, sex)} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
      <span className="demo-3d-still-play" aria-hidden="true">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="#fff"><polygon points="7 4 20 12 7 20" /></svg>
      </span>
    </button>
  );
}
