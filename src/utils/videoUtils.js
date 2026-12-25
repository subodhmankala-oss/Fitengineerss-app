// Video and Form Guide Utility Helpers

import { exerciseNameKey } from './exerciseName';

/**
 * Extracts the YouTube video ID from standard links and returns an embeddable URL.
 * Supports standard watch links, youtu.be short links, and embed paths.
 * 
 * @param {string} url - The raw video URL
 * @returns {string} The formatted YouTube embed URL, or an empty string if not a YouTube link.
 */
export const getYouTubeEmbedUrl = (url) => {
  if (!url) return '';
  
  // Try matching Shorts format first
  const shortsRegExp = /^.*youtube\.com\/shorts\/([^#&?/]+).*/;
  const shortsMatch = url.match(shortsRegExp);
  if (shortsMatch && shortsMatch[1].length === 11) {
    return `https://www.youtube.com/embed/${shortsMatch[1]}`;
  }

  // Fallback to standard YouTube regex
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.match(regExp);
  return (match && match[2].length === 11) 
    ? `https://www.youtube.com/embed/${match[2]}`
    : '';
};

// Squash a name down to just its letters/digits, lowercased — collapses
// case, spacing, hyphen, and punctuation differences ("Pull Over" /
// "Pull-Over" / "pullover" all squash to the same string).
const squash = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Breaks a name into its lowercase word tokens (dropping punctuation
// entirely, not just squashing it away) and sorts them, so two names built
// from the same words in a different order squash to the same key — "Calf
// Raise (Standing)" and "Standing Calf Raise" are the same movement logged
// under two different word orders (one in the generic workout library, one
// in the admin exercise library that owns the video), and plain squash()
// keeps their original order so it never catches this.
const tokenSort = (s) => (s || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).sort().join(' ');

/**
 * Finds a logged/planned exercise's matching entry in the curated exercise
 * library (the one with real video_url/setup/execution/tip data), used to
 * open the Form Guide. A plain case-insensitive `.find()` was the only
 * lookup here before — reliable when the logged name is byte-for-byte
 * identical to the library entry, but a coach typing "Pull over" against a
 * library entry saved as "Pullover" (or any other spacing/hyphen/case
 * difference) silently missed, and the client saw the generic no-video
 * fallback even though a real video existed. This tries progressively
 * looser matches instead of giving up after the first exact-match miss:
 *   1. Exact, case-insensitive (unchanged from before).
 *   2. Squashed — same letters, different spacing/punctuation/case.
 *      Then the same with plurals dropped (exerciseNameKey): "Face Pulls"
 *      finds the library's "Face Pull".
 *   3. Base-name — the logged name has no variant qualifier ("Bench
 *      Press") but the library only has qualified versions ("Bench Press
 *      (Barbell)") — showing *a* real video beats showing none.
 *   4. Word-order-insensitive — same words, reordered ("Calf Raise
 *      (Standing)" vs "Standing Calf Raise"). Tried last since it's the
 *      loosest tier and only kicks in once the tighter ones have failed.
 * Returns null if nothing matches at any tier (still falls through to the
 * generic guide, same as before).
 *
 * `exerciseId` (the plan/log entry's library id, when it has one) is tried
 * before any name tier: it names the exact record, whatever either side is
 * spelled like now. An id not in `list` (a custom exercise, or a record
 * since deleted) falls through to the name tiers.
 */
export function findExerciseGuideMatch(list, name, exerciseId = null) {
  if (!Array.isArray(list) || list.length === 0) return null;
  let cached = guideMatchCache.get(list);
  if (!cached || cached.length !== list.length) {
    cached = { length: list.length, matches: new Map() };
    guideMatchCache.set(list, cached);
  }
  const cacheKey = `${exerciseId || ''}|${name || ''}`;
  if (!cached.matches.has(cacheKey)) cached.matches.set(cacheKey, searchGuideMatch(list, name, exerciseId));
  return cached.matches.get(cacheKey);
}

// Asked for every card on every logger render, and a name the list doesn't
// have falls through all six tiers of it — so answers are kept per list.
const guideMatchCache = new WeakMap();

function searchGuideMatch(list, name, exerciseId) {
  let match = exerciseId ? list.find(pe => pe.id === exerciseId) : null;
  if (match) return match;
  if (!name) return null;
  const target = name.trim().toLowerCase();

  match = list.find(pe => (pe.name || '').trim().toLowerCase() === target);
  if (match) return match;

  const targetSquashed = squash(name);
  match = list.find(pe => squash(pe.name) === targetSquashed);
  if (match) return match;

  const targetKey = exerciseNameKey(name);
  match = list.find(pe => exerciseNameKey(pe.name) === targetKey);
  if (match) return match;

  match = list.find(pe => squash((pe.name || '').replace(/\(.*?\)/g, '')) === targetSquashed);
  if (match) return match;

  const targetTokenSorted = tokenSort(name);
  match = list.find(pe => tokenSort(pe.name) === targetTokenSorted);
  return match || null;
}

/**
 * Normalizes an exercise object into a standard format used by guide bottom sheets.
 * Handles both the legacy local presets schema and the database exercises schema.
 * 
 * @param {object} ex - The raw exercise object
 * @returns {object} The normalized exercise object with standard fields
 */
export const normalizeExerciseForGuide = (ex) => {
  if (!ex) return null;
  const video = ex.video_url || ex.videoFile || '';
  const setupVal = ex.setup || ex.guide?.setup || '';
  const executionVal = ex.execution || ex.guide?.execution || '';
  const tipVal = ex.tip || ex.guide?.tip || '';
  
  return {
    // The library record's id, when it has one — picks the 3D demo.
    id: ex.id || null,
    name: ex.name,
    category: ex.category,
    primary: ex.primary_muscle || ex.primary || ex.category,
    secondary: ex.secondary_muscle || ex.secondary || '',
    videoFile: video,
    guide: {
      target: ex.primary_muscle || ex.primary || ex.category,
      setup: setupVal,
      execution: executionVal,
      tip: tipVal
    }
  };
};
