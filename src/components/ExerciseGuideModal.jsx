import React, { useState } from 'react';
import { getYouTubeEmbedUrl } from '../utils/videoUtils';
import { isSlowConnection } from '../utils/networkQuality';
import { getExercise3d } from '../data/exercise3d';
import { isNativeApp } from '../native/platform';
import { useBodySex } from './MuscleAnalytics/bodySex';
import Exercise3DViewer from './Exercise3DViewer';

// Hevy-style "how to perform this exercise" bottom sheet — video (where one
// exists), primary/secondary muscle summary, and a 3-step setup/execution/
// tip breakdown. Shared by the client (WorkoutTracker's own "🎬 Form Guide"
// button on a logged exercise) and the exercise picker's clickable
// thumbnail icon on both coach and client sides, so every "how do I do
// this" entry point in the app opens the exact same sheet. `exercise` is
// the shape normalizeExerciseForGuide() produces; pass null to keep it
// unmounted (no exercise selected).
//
// Keyed by exercise name so each exercise opens a fresh sheet (Summary tab,
// video state reset) instead of an effect resetting state after the
// previous exercise's tab and video had already rendered once.
//
// `action` ({ label, icon, onClick }) adds one full-width button under the
// tabs — the live Swap sheet opens the guide from a row's icon with
// "Swap to <name>" here, so watching and swapping is one step.
export default function ExerciseGuideModal({ exercise, onClose, action = null }) {
  if (!exercise) return null;
  return <ExerciseGuideSheet key={exercise.name} exercise={exercise} onClose={onClose} action={action} />;
}

function ExerciseGuideSheet({ exercise, onClose, action }) {
  const [guideTab, setGuideTab] = useState('summary');
  // On a detected-slow connection (or Data Saver on), don't autoplay the raw
  // MP4 the moment the sheet opens — a user tapping through several
  // exercises' Form Guides back-to-back on 2G would otherwise download a
  // full video for each one whether they watch it or not. Gate behind a
  // tap; YouTube embeds already don't autoplay so they're unaffected.
  const [videoTapped, setVideoTapped] = useState(() => !isSlowConnection());
  // Shown over the black video square while the MP4 buffers its first
  // playable frame, so the sheet reads as "opening" instead of "stuck" —
  // the raw <video> gives no visual feedback on its own until it has
  // enough data to paint a frame, which on a cold cache can take a beat.
  const [videoLoading, setVideoLoading] = useState(true);
  // The media box used to be locked to 16/9 with the video cropped to `cover`,
  // which quietly threw away most of a portrait clip: the demo footage is
  // 384x848, so a 16/9 box showed a ~25%-tall horizontal band of it — a strip
  // of torso, with the actual movement cut off above and below. Rather than
  // trade one hardcoded ratio for another, shape the box to whatever the
  // media actually is (read off the loaded video) and let `contain` guarantee
  // nothing is ever cropped. 16/9 footage then fills the box edge to edge as
  // before, so this needs no revisiting when real per-exercise clips land.
  const [mediaAspect, setMediaAspect] = useState(null);

  // Exercises listed in data/exercise3d.js open on a 3D demo, with the video
  // one tap away. The video stays first on a slow connection (a demo is
  // 2-3 MB), and takes over for good if the 3D can't be shown. Website only
  // for now: the iOS/Android apps keep the video.
  const demo3d = isNativeApp() ? null : getExercise3d(exercise.id);
  const [show3d, setShow3d] = useState(() => !isSlowConnection());
  const [failed3d, setFailed3d] = useState(false);
  const has3d = !!demo3d && !failed3d;
  const in3d = has3d && show3d;
  const sex = useBodySex() === 'female' ? 'female' : 'male';

  return (
    <div className="guide-sheet-backdrop" onClick={onClose}>
      <div className="guide-sheet animate-slide-up" onClick={(e) => e.stopPropagation()}>
        <div className="guide-sheet-handle" />

        <div
          className="guide-image-section"
          // Only a raw <video> reports its dimensions; a YouTube embed can't
          // be measured cross-origin, so those keep the stylesheet's 16/9.
          style={mediaAspect && !in3d ? { aspectRatio: String(mediaAspect) } : undefined}
        >
          {in3d ? (
            <Exercise3DViewer
              clip={demo3d.clip}
              muscles={demo3d.muscles}
              sex={sex}
              name={exercise.name}
              onFail={() => setFailed3d(true)}
            />
          ) : exercise.videoFile ? (
            getYouTubeEmbedUrl(exercise.videoFile) ? (
              <iframe
                key={exercise.videoFile}
                src={getYouTubeEmbedUrl(exercise.videoFile)}
                title="Exercise Form Guide"
                frameBorder="0"
                allowFullScreen
                style={{ width: '100%', height: '100%', border: 'none', display: 'block', background: 'var(--bg-app)' }}
              />
            ) : videoTapped ? (
              <>
                <video
                  key={exercise.videoFile}
                  src={exercise.videoFile}
                  autoPlay
                  muted
                  loop
                  playsInline
                  controls
                  preload="auto"
                  onLoadedMetadata={(e) => {
                    const { videoWidth, videoHeight } = e.currentTarget;
                    if (videoWidth && videoHeight) setMediaAspect(videoWidth / videoHeight);
                  }}
                  onLoadedData={() => setVideoLoading(false)}
                  onCanPlay={() => setVideoLoading(false)}
                  onError={() => setVideoLoading(false)}
                  style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
                />
                {videoLoading && (
                  <div className="guide-image-placeholder guide-image-loading" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
                    <span className="guide-spinner" />
                  </div>
                )}
              </>
            ) : (
              <button
                type="button"
                className="guide-video-gate"
                onClick={() => setVideoTapped(true)}
                style={{
                  width: '100%', height: '100%', display: 'flex', flexDirection: 'column',
                  alignItems: 'center', justifyContent: 'center', gap: '8px',
                  background: 'var(--bg-app)', color: '#fff', border: 'none', cursor: 'pointer'
                }}
              >
                <span style={{ fontSize: '1.75rem' }}>▶️</span>
                <span style={{ fontSize: '0.8125rem', opacity: 0.85 }}>Tap to load video · slow connection detected</span>
              </button>
            )
          ) : (
            <div className="guide-image-placeholder">
              <span className="guide-image-icon">🏋️</span>
            </div>
          )}
          <button type="button" className="guide-sheet-close" onClick={onClose}>✕</button>
        </div>

        {has3d && exercise.videoFile && (
          <div className="guide-media-switch" role="group" aria-label="Demo type">
            <button type="button" aria-pressed={in3d} onClick={() => setShow3d(true)}>3D demo</button>
            <button type="button" aria-pressed={!in3d} onClick={() => { setVideoLoading(true); setShow3d(false); }}>Video</button>
          </div>
        )}

        <div className="guide-tab-bar">
          {['summary', 'howto'].map(tab => (
            <button
              key={tab}
              type="button"
              className={`guide-tab-btn ${guideTab === tab ? 'guide-tab-btn--active' : ''}`}
              onClick={() => setGuideTab(tab)}
            >
              {tab === 'summary' ? 'Summary' : 'How to'}
            </button>
          ))}
        </div>

        <div className="guide-tab-content">
          {guideTab === 'summary' && (
            <div className="guide-summary">
              <h2 className="guide-ex-name">{exercise.name}</h2>
              <div className="guide-muscle-row">
                <span className="guide-muscle-label">Primary:</span>
                <span className="guide-muscle-value">{exercise.primary || exercise.category}</span>
              </div>
              {exercise.secondary && (
                <div className="guide-muscle-row">
                  <span className="guide-muscle-label">Secondary:</span>
                  <span className="guide-muscle-value guide-muscle-secondary">{exercise.secondary}</span>
                </div>
              )}
              <div className="guide-log-tip">
                <span className="guide-log-tip-icon">💡</span>
                <span>Focus on mind-muscle connection — feel the primary muscle work each rep.</span>
              </div>
            </div>
          )}
          {guideTab === 'howto' && (
            <div className="guide-howto">
              <div className="guide-howto-step">
                <span className="guide-step-num">1</span>
                <div>
                  <div className="guide-step-label">Setup</div>
                  <div className="guide-step-text">{exercise.guide?.setup}</div>
                </div>
              </div>
              <div className="guide-howto-step">
                <span className="guide-step-num">2</span>
                <div>
                  <div className="guide-step-label">Execution</div>
                  <div className="guide-step-text">{exercise.guide?.execution}</div>
                </div>
              </div>
              <div className="guide-howto-step">
                <span className="guide-step-num">3</span>
                <div>
                  <div className="guide-step-label">Coach's Tip</div>
                  <div className="guide-step-text">{exercise.guide?.tip}</div>
                </div>
              </div>
            </div>
          )}
        </div>
        {action && (
          <div className="guide-swap-action">
            <button type="button" className="lss-go" onClick={action.onClick}>
              {action.icon}<span>{action.label}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
