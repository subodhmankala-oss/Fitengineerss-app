import React, { useState, useMemo, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { MUSCLE_BODY_VIEW } from '../../utils/muscleGroups';
import { getHeatMapTier } from '../../utils/muscleAnalytics';
import { useBodySex } from './bodySex';
import { getRegionShape, clipStylePct, clipBox, REGION_SHAPES } from './regionShapes';
import {
  getBodyArt, FACE_MASK, FACE_MASK_GRADIENT, SCALP_MASK, SCALP_MASK_GRADIENT, recolorSvg, svgHtml, LAYER_REGIONS,
  FRONT_MUSCLE_LAYERS, BACK_MUSCLE_LAYERS
} from './muscleBodyShapes';

// The un-warped overlay files, to tell which of a muscle's layers its regions
// are cut from (the female figure's layers are warped copies, so compare by
// index against these).
const MALE_LAYERS = { front: FRONT_MUSCLE_LAYERS, back: BACK_MUSCLE_LAYERS };

const LEGEND = [
  { key: 'not_trained', color: 'var(--text-subtle)', label: 'Not Trained' },
  { key: 'low', color: '#3b82f6', label: 'Low' },
  { key: 'optimal', color: '#10b981', label: 'Optimal' }, // same green the map paints (getHeatMapTier)
  { key: 'high', color: '#f97316', label: 'High' },
  { key: 'very_high', color: '#ef4444', label: 'Very High' },
];

// Taps are resolved by BodyDiagram (snap to the nearest part), so a layer
// only names what it is (data-muscle / data-region / data-clip) and handles
// the keyboard itself.
const layerProps = ({ muscle, region, clip, flash, ariaLabel, onSelect }) => ({
  className: `muscle-region interactive muscle-svg-layer${flash ? ' tap-flash' : ''}`,
  style: clip ? { clipPath: clipStylePct(clip, 200, CANVAS_H, SEAM_GAP) } : undefined,
  'data-muscle': muscle,
  'data-region': region || '',
  'data-clip': clip ? clipBox(clip).join(',') : undefined,
  role: 'button',
  tabIndex: 0,
  'aria-label': ariaLabel,
  onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(); } },
});

const MuscleLayer = ({ rawSvg, color, isActive, ...rest }) => (
  <div {...layerProps(rest)} dangerouslySetInnerHTML={svgHtml(recolorSvg(rawSvg, color, isActive))} />
);

const CANVAS_H = 369.03;
// Hairline between two parts cut from one overlay (units of the art), and
// the color it shows — the same dark as the seams between muscles.
const SEAM_GAP = 0.35;
const SEAM_COLOR = '#0f1420';

// The seam copy is clipped to everything EXCEPT the parts (each part a hole
// in one evenodd polygon, joined to the canvas corner by a there-and-back
// bridge), so it only shows in the hairline gaps. The overlays are
// see-through, so an unclipped dark copy under the parts darkened every
// split muscle. Null when a part takes the whole overlay (no seam needed).
function seamClipStyle(clips) {
  if (!clips.length || clips.some(c => !c)) return null;
  const pt = ([x, y]) => `${+((x / 200) * 100).toFixed(3)}% ${+((y / CANVAS_H) * 100).toFixed(3)}%`;
  const holes = clips.map(c => {
    if (Array.isArray(c[0])) return c;
    const [x0, y0, x1, y1] = c.map((v, k) => v + (k < 2 ? SEAM_GAP : -SEAM_GAP));
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  });
  const pts = [[0, 0], [200, 0], [200, CANVAS_H], [0, CANVAS_H], [0, 0]];
  holes.forEach(h => pts.push(...h, h[0], [0, 0]));
  return `polygon(evenodd, ${pts.map(pt).join(', ')})`;
}
// How far from a part a tap may land and still pick it (screen px, about a
// fingertip). Searched outward in rings, so the closest part wins.
const SNAP_PX = 22;
const ZOOM_IN = 2.5;
const ZOOM_MAX = 4;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Mask that keeps everything EXCEPT the shape itself: a full layer with the
// shape cut out. Put on a layer whose child is the filled, drop-shadowed
// shape, only the glow outside the outline survives (the Deep Core halo).
const glowMaskCache = new Map();
function hiddenGlowMask(rawSvg) {
  if (!glowMaskCache.has(rawSvg)) {
    // The artwork's shapes are ~52% opaque; the cut-out has to be solid or
    // half the glow shows through inside the muscle.
    const solid = recolorSvg(rawSvg, '#000', false).replace(/opacity:[\d.]+/g, 'opacity:1');
    const shapeUrl = `url("data:image/svg+xml,${encodeURIComponent(solid)}")`;
    const mask = `linear-gradient(#000 0 0), ${shapeUrl}`;
    glowMaskCache.set(rawSvg, {
      WebkitMaskImage: mask, maskImage: mask,
      WebkitMaskSize: '100% 100%', maskSize: '100% 100%',
      WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
      WebkitMaskComposite: 'xor', maskComposite: 'exclude',
    });
  }
  return glowMaskCache.get(rawSvg);
}

// The part layer under (x, y), or the nearest one within SNAP_PX. Uses the
// browser's own hit-testing, so clip windows and exact shapes count.
function findPartAt(root, x, y) {
  for (let r = 0; r <= SNAP_PX; r += 3) {
    const steps = r === 0 ? 1 : 16;
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * 2 * Math.PI;
      const el = document.elementFromPoint(x + r * Math.cos(a), y + r * Math.sin(a));
      const layer = el?.closest?.('.muscle-region.interactive');
      if (layer && root.contains(layer)) return layer;
    }
  }
  return null;
}

// Where each part sits, for the zoomed view's "parts in view" chips: the
// visible pieces of each part (both sides of a pair), as fractions of the figure.
// Measured from the drawn paths, so it works for every overlay, clip window
// and the female warp alike — and at any zoom, since the stack scales evenly.
function measureAnchors(stack) {
  const box = stack.getBoundingClientRect();
  if (!box.width) return [];
  const best = new Map();
  stack.querySelectorAll('.muscle-region.interactive').forEach(layer => {
    const { muscle, region, clip } = layer.dataset;
    const c = clip ? clip.split(',').map(Number) : null;
    layer.querySelectorAll('path').forEach(p => {
      const r = p.getBoundingClientRect();
      let x0 = (r.left - box.left) / box.width, x1 = (r.right - box.left) / box.width;
      let y0 = (r.top - box.top) / box.height, y1 = (r.bottom - box.top) / box.height;
      if (c) {
        x0 = Math.max(x0, c[0] / 200); x1 = Math.min(x1, c[2] / 200);
        y0 = Math.max(y0, c[1] / CANVAS_H); y1 = Math.min(y1, c[3] / CANVAS_H);
      }
      if (x1 <= x0 || y1 <= y0) return;
      const key = `${muscle}|${region}`;
      if (!best.has(key)) best.set(key, { key, label: region || muscle, area: 0, pieces: [] });
      const a = best.get(key);
      a.pieces.push({ x0, y0, x1, y1, area: (x1 - x0) * (y1 - y0) });
      a.area = Math.max(a.area, (x1 - x0) * (y1 - y0));
    });
  });
  // Spots that count as "in view", best first: the middle of each piece
  // (biggest first), then a quarter up / down it, so a part half in view
  // still makes the list.
  return [...best.values()].map(({ pieces, ...a }) => {
    pieces.sort((p, q) => q.area - p.area);
    const spot = (p, f) => ({ cx: (p.x0 + p.x1) / 2, cy: p.y0 + (p.y1 - p.y0) * f });
    return { ...a, spots: [...pieces.map(p => spot(p, 0.5)), ...pieces.flatMap(p => [spot(p, 0.25), spot(p, 0.75)])] };
  }).sort((a, b) => b.area - a.area);
}

// Also used by the Add Exercise picker's body filter, which has no weekly
// stats: it passes colorFor/labelFor to color and label muscles itself.
// Male or female figure per the viewed client's profile sex (useBodySex).
// regionSplit: { Back: { Lats: tier, Trapezius: tier, ... }, Glutes: {...} }
// draws each listed muscle as its separate regions (regionShapes.js), each in
// its own heat-map color and each opening the muscle with that region picked
// out, instead of one block in the whole muscle's color. Regions that can't
// be seen (Deep Core, under the abs) are left off (`hiddenOnMap`).
//
// Tapping: a tap picks the part under the finger or, failing that, the
// nearest one within a fingertip (SNAP_PX), which flashes before it opens.
// `zoomable` (the heat map) adds touch zoom: the first tap zooms in around
// that spot, tags the parts in view with small see-through names (where
// they fit) and lists them all as chips under the figure; a tap on a part
// or a chip opens it. Drag pans, pinch zooms, "Whole body" zooms
// out. A mouse click skips the zoom step. onZoomChange(bool) lets the
// parent swap its own chips out. Remount (key) per view to reset the zoom.
//
// onTapZoom (not zoomable): a finger tap on the figure hands the spot (as
// fractions of the figure) to the parent instead of opening a part, so it
// can swap in a zoomable copy. startAt {fx, fy} (zoomable): open already
// zoomed in on that spot. Together they give the Muscle tab's small
// side-by-side bodies the same tap-to-zoom as the single big one.
export const BodyDiagram = ({ view, statByMuscle = {}, activeMuscle, onSelectMuscle, colorFor, labelFor, regionSplit = null, zoomable = false, onZoomChange = null, onTapZoom = null, startAt = null }) => {
  const sex = useBodySex();
  const { bodySvg, fillUrl: bodyFillUrl, layers: layerMap, underlayUrl, bodyMaskStyle } = getBodyArt(sex)[view];

  const viewportRef = useRef(null);
  const stackRef = useRef(null);
  const [flash, setFlash] = useState(null); // "muscle|region" just tapped
  const [zoom, setZoom] = useState(null); // { s, tx, ty, geo } — see geometry()
  const [anchors, setAnchors] = useState(null); // parts and where they sit
  // Gesture state lives in a ref and moves the figure straight through the
  // DOM (one frame at a time), so a drag never waits on a React render; the
  // result is committed to `zoom` when the fingers lift.
  const g = useRef({ pointers: new Map(), moved: false, type: 'mouse', start: null, pinch: null, live: null, base: null, frame: 0, settle: 0 });
  const flashTimer = useRef(null);
  // Where the figure was on screen just before a tap zoomed in or out, so the
  // change can glide from there (see the layout effect below).
  const flip = useRef(null);
  useEffect(() => {
    const s = g.current;
    return () => { clearTimeout(flashTimer.current); clearTimeout(s.settle); cancelAnimationFrame(s.frame); };
  }, []);

  const zoomed = Boolean(zoom);
  useEffect(() => {
    if (!zoomable || !onZoomChange) return undefined;
    onZoomChange(zoomed);
    return () => onZoomChange(false);
  }, [zoomable, zoomed, onZoomChange]);

  // Where each part sits, measured once the layers are drawn.
  useEffect(() => {
    if (!zoomable || !zoomed) return undefined;
    const t = setTimeout(() => stackRef.current && setAnchors(measureAnchors(stackRef.current)), 0);
    return () => clearTimeout(t);
  }, [zoomable, zoomed, regionSplit, sex, view]);

  const select = (muscle, region) => {
    setFlash(`${muscle}|${region || ''}`);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => { setFlash(null); onSelectMuscle(muscle, region || null); }, 160);
  };

  // Zoom is a scale + offset in px inside the viewport, which is the full
  // width of the card: the figure sits centered at rest, and once zoomed it
  // fills the whole width instead of the figure's own narrow box. `geo` is
  // the layout it was worked out against (stack offset/size, viewport size);
  // tx/ty are relative to the figure's resting spot (geo.L, geo.T).
  //
  // A zoom at rest is drawn at its REAL size (width = w·s, moved by a plain
  // translate), not with transform: scale. A scaled element is painted once
  // at 1× and magnified as a picture — iPhones keep that, so every edge went
  // blocky. Laid out at full size, the vector art is redrawn sharp. Only the
  // in-between moments (the glide in/out, a drag or pinch) use a scale.
  const geometry = () => {
    const v = viewportRef.current, st = stackRef.current;
    return { L: st.offsetLeft, T: st.offsetTop, w: st.offsetWidth, h: st.offsetHeight, vw: v.clientWidth, vh: v.clientHeight };
  };
  // Keep the figure covering the viewport (or centered, when it's smaller).
  const fit = (s, tx, ty, geo) => {
    const axis = (t, size, vsize, off) => {
      const scaled = size * s;
      return scaled <= vsize ? (vsize - scaled) / 2 - off : clamp(t, vsize - off - scaled, -off);
    };
    return { s, tx: axis(tx, geo.w, geo.vw, geo.L), ty: axis(ty, geo.h, geo.vh, geo.T), geo };
  };
  const local = (x, y) => {
    const r = viewportRef.current.getBoundingClientRect();
    return { vx: x - r.left, vy: y - r.top };
  };
  // The figure's on-screen box relative to the viewport, before a tap
  // changes the zoom.
  const rememberSpot = () => {
    const v = viewportRef.current.getBoundingClientRect(), r = stackRef.current.getBoundingClientRect();
    flip.current = { x: r.left - v.left, y: r.top - v.top, w: r.width };
  };
  const zoomTo = z => { rememberSpot(); setZoom(z); };

  // Glide from the remembered box to the new one: start the figure where it
  // was (a scale on top of its new size), then let the CSS transition run to
  // its resting transform — which is scale-free, so it ends up sharp.
  useLayoutEffect(() => {
    const el = stackRef.current, from = flip.current;
    flip.current = null;
    if (!el || !from) return;
    // From the layout, not getBoundingClientRect: React's new transform has
    // already started a CSS transition, so the measured box would be its
    // starting point. Layout box (offset*) + transform origin 0 0: a
    // translate(x, y) scale(k) puts the figure at offset + (x, y), k wide.
    const rest = el.style.transform;
    el.style.transition = 'none';
    el.style.transform = `translate(${from.x - el.offsetLeft}px, ${from.y - el.offsetTop}px) scale(${from.w / el.offsetWidth})`;
    void el.offsetWidth; // commit the start position before transitioning
    el.style.transition = '';
    el.style.transform = rest;
  }, [zoom]);

  const restTransform = z => `translate(${Math.round(z.geo.L + z.tx)}px, ${Math.round(z.geo.T + z.ty)}px)`;
  const stackStyle = z => (z ? {
    position: 'absolute', left: 0, top: 0, margin: 0, maxWidth: 'none',
    width: z.geo.w * z.s, height: z.geo.h * z.s, transform: restTransform(z),
  } : undefined);
  // Mid-gesture `live` zoom, drawn as a scale on top of whatever the figure
  // is laid out as right now (`base`: the zoom at rest, or none).
  const liveTransform = (live, base) => (base
    ? `translate(${base.geo.L + live.tx}px, ${base.geo.T + live.ty}px) scale(${live.s / base.s})`
    : `translate(${live.tx}px, ${live.ty}px) scale(${live.s})`);

  const zoomAt = (px, py, geo) => zoomTo(fit(ZOOM_IN, geo.vw / 2 - geo.L - px * ZOOM_IN, geo.vh / 2 - geo.T - py * ZOOM_IN, geo));

  // startAt: once the viewport is on the page, glide in on that spot (a tick
  // later, so the figure is laid out at rest first). Once only — the parent
  // remounts (key) for a new spot.
  const started = useRef(false);
  const attachViewport = (node) => {
    viewportRef.current = node;
    if (!node || !startAt || started.current) return;
    started.current = true;
    setTimeout(() => {
      if (!viewportRef.current || !stackRef.current) return;
      const geo = geometry();
      zoomAt(startAt.fx * geo.w, startAt.fy * geo.h, geo);
    }, 0);
  };

  const onClick = (e) => {
    if (g.current.moved) { g.current.moved = false; return; }
    if (!zoomable && onTapZoom && g.current.type !== 'mouse') {
      const r = stackRef.current.getBoundingClientRect();
      const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
      if (fx >= 0 && fy >= 0 && fx <= 1 && fy <= 1) onTapZoom(fx, fy);
      return;
    }
    if (zoomable && !zoom && g.current.type !== 'mouse') {
      // Zoom in centered on the tapped spot — only for taps on the figure.
      const geo = geometry();
      const { vx, vy } = local(e.clientX, e.clientY);
      const px = vx - geo.L, py = vy - geo.T;
      if (px < 0 || py < 0 || px > geo.w || py > geo.h) return;
      zoomAt(px, py, geo);
      return;
    }
    const direct = e.target.closest?.('.muscle-region.interactive');
    const layer = direct || findPartAt(stackRef.current, e.clientX, e.clientY);
    if (layer) select(layer.dataset.muscle, layer.dataset.region);
    else if (zoom) zoomTo(null);
  };

  // Mid-gesture: write the transform straight onto the figure.
  const applyLive = () => {
    const s = g.current;
    cancelAnimationFrame(s.frame);
    s.frame = requestAnimationFrame(() => {
      if (stackRef.current && s.live) stackRef.current.style.transform = liveTransform(s.live, s.base);
    });
  };
  const beginGesture = () => {
    const s = g.current;
    if (!s.moved) {
      s.moved = true;
      clearTimeout(s.settle);
      stackRef.current?.classList.add('gesturing');
    }
  };

  const onPointerDown = (e) => {
    const s = g.current;
    s.type = e.pointerType || 'mouse';
    // A new touch starts a fresh gesture. Without this, a finger whose
    // "up" never reached the figure (lifted outside it, or while the
    // detail sheet was opening) stayed counted, and every later one-finger
    // drag was read as a pinch — the figure stopped moving.
    if (e.isPrimary) { s.pointers.clear(); s.pinch = null; }
    s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!zoomable) return;
    // Keep receiving this finger's moves and lift even off the figure.
    if (s.type !== 'mouse') {
      try { viewportRef.current.setPointerCapture(e.pointerId); } catch { /* already gone */ }
    }
    if (s.pointers.size === 1) {
      s.moved = false;
      s.base = zoom;
      s.live = zoom;
      s.start = { x: e.clientX, y: e.clientY, tx: zoom?.tx ?? 0, ty: zoom?.ty ?? 0 };
    } else if (s.pointers.size === 2) {
      const [a, b] = [...s.pointers.values()];
      const geo = s.live?.geo ?? geometry();
      const cur = s.live ?? { s: 1, tx: 0, ty: 0, geo };
      const { vx, vy } = local((a.x + b.x) / 2, (a.y + b.y) / 2);
      // The spot of the figure between the fingers stays between them.
      s.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: cur.s, vx, vy, cx: (vx - geo.L - cur.tx) / cur.s, cy: (vy - geo.T - cur.ty) / cur.s, geo };
    }
  };

  const onPointerMove = (e) => {
    const s = g.current;
    if (!zoomable || !s.pointers.has(e.pointerId)) return;
    s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (s.pointers.size === 2 && s.pinch) {
      const [a, b] = [...s.pointers.values()];
      const p = s.pinch;
      const scale = clamp(p.s * (Math.hypot(a.x - b.x, a.y - b.y) / p.dist), 1, ZOOM_MAX);
      beginGesture();
      s.live = fit(scale, p.vx - p.geo.L - p.cx * scale, p.vy - p.geo.T - p.cy * scale, p.geo);
      applyLive();
    } else if (s.pointers.size === 1 && s.live && s.start) {
      const dx = e.clientX - s.start.x, dy = e.clientY - s.start.y;
      if (!s.moved && Math.hypot(dx, dy) < 6) return;
      beginGesture();
      s.live = fit(s.live.s, s.start.tx + dx, s.start.ty + dy, s.live.geo);
      applyLive();
    }
  };

  const onPointerUp = (e) => {
    const s = g.current;
    s.pointers.delete(e.pointerId);
    if (!zoomable) return;
    if (s.pointers.size === 1) {
      // Pinch → one finger left: carry on as a pan from where it is now.
      const [p] = [...s.pointers.values()];
      s.pinch = null;
      s.start = { x: p.x, y: p.y, tx: s.live?.tx ?? 0, ty: s.live?.ty ?? 0 };
    } else if (s.pointers.size === 0) {
      s.pinch = null;
      const el = stackRef.current;
      if (s.moved && s.live) {
        cancelAnimationFrame(s.frame);
        if (s.live.s < 1.15) {
          // Pinched back to full size. React may never have set the
          // transform (a pinch from 1×), so clear it here too.
          if (el) el.style.transform = '';
          setZoom(null);
        } else {
          // Re-laid out at the new size; the scale goes away (sharp again).
          setZoom(s.live);
        }
      }
      // Transitions stay off until that new layout has been drawn, so it
      // doesn't animate from the gesture's scaled look.
      clearTimeout(s.settle);
      s.settle = setTimeout(() => el?.classList.remove('gesturing'), 60);
    }
  };

  const colorOf = (muscle, region) => {
    if (region && regionSplit?.[muscle]) return regionSplit[muscle][region]?.color ?? '#64748b';
    const stat = statByMuscle[muscle];
    return (stat ? getHeatMapTier(stat) : null)?.color ?? '#64748b';
  };

  // The parts in view, top to bottom, as tap targets under the figure. A
  // muscle's leftover overlay (Biceps' brachialis) is skipped when its named
  // parts are listed.
  //
  // Names on the figure too: small see-through tags (taps pass through
  // them) in the first of each part's spots that is in view and clear of
  // the tags already placed, bigger parts first; a part with no room just
  // keeps its chip. Sizes are in figure fractions at the current zoom.
  let inView = [];
  const tags = [];
  if (zoom && anchors) {
    const { s: k, tx, ty, geo } = zoom;
    const vis = [(-geo.L - tx) / (k * geo.w), (-geo.T - ty) / (k * geo.h), (geo.vw - geo.L - tx) / (k * geo.w), (geo.vh - geo.T - ty) / (k * geo.h)];
    const inside = p => p.cx >= vis[0] && p.cx <= vis[2] && p.cy >= vis[1] && p.cy <= vis[3];
    inView = anchors.flatMap(a => {
      const spot = a.spots.find(inside);
      if (!spot) return [];
      const [muscle, region] = a.key.split('|');
      return [{ key: a.key, muscle, region, label: a.label, y: spot.cy, x: spot.cx, spots: a.spots }];
    });
    inView = inView.filter(p => p.region || !inView.some(o => o.muscle === p.muscle && o.region));

    const fx = px => px / (k * geo.w), fy = px => px / (k * geo.h);
    const overlaps = (b, t) => b[0] < t[2] && t[0] < b[2] && b[1] < t[3] && t[1] < b[3];
    // Keep clear of the "Whole body" button (top-left, ~120×40 px).
    const taken = [[vis[0], vis[1], vis[0] + fx(124), vis[1] + fy(42)]];
    inView.forEach(p => {
      const w = fx(p.label.length * 6 + 12), h = fy(17);
      for (const sp of p.spots) {
        if (!inside(sp)) continue;
        const cx = clamp(sp.cx, vis[0] + w / 2, vis[2] - w / 2), cy = clamp(sp.cy, vis[1] + h / 2, vis[3] - h / 2);
        const box = [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
        if (taken.some(t => overlaps(box, t))) continue;
        taken.push(box);
        tags.push({ key: p.key, label: p.label, cx, cy });
        break;
      }
    });
    inView.sort((p, q) => (Math.abs(p.y - q.y) < 0.02 ? p.x - q.x : p.y - q.y));
  }

  const stack = (
    <div
      ref={stackRef}
      className={`muscle-body-stack${zoomable ? ' zoomable' : ''}`}
      style={stackStyle(zoom)}
      onClick={zoomable ? undefined : onClick}
      onPointerDown={zoomable ? undefined : onPointerDown}
      onPointerUp={zoomable ? undefined : onPointerUp}
      onPointerCancel={zoomable ? undefined : onPointerUp}
    >
      {/* Behind the body: fills the artwork's gaps (see BODY_FRONT_FILL_URL
          in muscleBodyShapes.js) so they read as pale skin instead of the
          dark card showing through. Masked by the body artwork itself, same
          as the SVG layers below it. */}
      <img src={bodyFillUrl} alt="" className="muscle-svg-layer" aria-hidden="true" style={bodyMaskStyle ?? undefined} />

      <div className="muscle-svg-layer" style={bodyMaskStyle ?? undefined} dangerouslySetInnerHTML={svgHtml(bodySvg)} />

      {/* Featureless-face patch (front view only) — see FACE_MASK in
          muscleBodyShapes.js for why the vendored face is masked instead of
          shown as-is. Sits on TOP of the body, unlike the hole-patch layer
          above, and never intercepts taps (aria-hidden, no click handler). */}
      {view === 'front' && (
        <svg viewBox="0 0 200 369.03" className="muscle-svg-layer" aria-hidden="true" focusable="false">
          <defs>
            <radialGradient id="faceMask" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={FACE_MASK_GRADIENT.center} stopOpacity="1" />
              <stop offset="65%" stopColor={FACE_MASK_GRADIENT.mid} stopOpacity="1" />
              <stop offset="100%" stopColor={FACE_MASK_GRADIENT.edge} stopOpacity="0" />
            </radialGradient>
          </defs>
          <ellipse
            cx={FACE_MASK.cx} cy={FACE_MASK.cy} rx={FACE_MASK.rx} ry={FACE_MASK.ry}
            fill="url(#faceMask)"
          />
        </svg>
      )}

      {/* Scalp dim (back view only) — see SCALP_MASK in muscleBodyShapes.js.
          A translucent wash, not a color swap, so it dims the real painted
          highlight AND the gap-fill beneath it together without needing to
          tell those two apart. */}
      {view === 'back' && (
        <svg viewBox="0 0 200 369.03" className="muscle-svg-layer" aria-hidden="true" focusable="false">
          <defs>
            <radialGradient id="scalpMask" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={SCALP_MASK_GRADIENT.center} />
              <stop offset="70%" stopColor={SCALP_MASK_GRADIENT.mid} />
              <stop offset="100%" stopColor={SCALP_MASK_GRADIENT.edge} />
            </radialGradient>
          </defs>
          <ellipse
            cx={SCALP_MASK.cx} cy={SCALP_MASK.cy} rx={SCALP_MASK.rx} ry={SCALP_MASK.ry}
            fill="url(#scalpMask)"
          />
        </svg>
      )}

      {/* Female figure, front only: the bust (soft shading), beneath the
          muscle overlays so a colored Chest still sits on top of it. */}
      {underlayUrl && <img src={underlayUrl} alt="" className="muscle-svg-layer" aria-hidden="true" />}

      {Object.entries(layerMap).map(([muscle, rawFiles]) => {
        const split = regionSplit?.[muscle];
        if (split) {
          // Overlays no region is cut from (Biceps' brachialis) still show,
          // in the whole muscle's color, under the regions.
          const covered = new Set(Object.keys(split).flatMap(r => (REGION_SHAPES[r]?.parts || []).map(p => p.raw)));
          const stat = statByMuscle[muscle];
          const tier = stat ? getHeatMapTier(stat) : null;
          // The overlays the regions ARE cut from are drawn once underneath in
          // the seam color: the hairline gap between two parts (SEAM_GAP,
          // or built into a polygon clip) shows it as a dividing line, so
          // two parts in the same color still read as two.
          // Only the gaps show it (seamClipStyle).
          const partClips = maleRaw => Object.keys(split).flatMap(r => {
            const sexParts = getRegionShape(r, sex)?.parts || [];
            return (REGION_SHAPES[r]?.parts || []).flatMap((p, k) => (p.raw === maleRaw ? [sexParts[k]?.clip ?? null] : []));
          });
          const rest = rawFiles.flatMap((rawSvg, i) => (covered.has(MALE_LAYERS[view][muscle]?.[i]) ? (() => {
            const clipPath = seamClipStyle(partClips(MALE_LAYERS[view][muscle][i]));
            return clipPath ? [
              <div key={`${muscle}-seam-${i}`} className="muscle-svg-layer" aria-hidden="true" style={{ clipPath }}
                dangerouslySetInnerHTML={svgHtml(recolorSvg(rawSvg, SEAM_COLOR, false))} />,
            ] : [];
          })() : [
            <MuscleLayer key={`${muscle}-${i}`} rawSvg={rawSvg} color={tier?.color ?? '#64748b'} isActive={muscle === activeMuscle}
              muscle={muscle} flash={flash === `${muscle}|`} onSelect={() => onSelectMuscle(muscle)} ariaLabel={`${muscle}: ${tier?.label ?? 'Not Trained'}`} />,
          ]));
          // Regions that can't be drawn as a part of their own (Deep Core
          // sits under the abs and obliques): once trained, the shapes it lies
          // beneath glow in its color, masked to OUTSIDE their own outline
          // (hiddenGlowMask), so the parts keep their own colors and only a
          // soft halo following their real shape shows. Taps go through.
          const glow = Object.entries(split).flatMap(([region, regionTier]) => {
            const shape = getRegionShape(region, sex);
            if (!shape || shape.view !== view || !shape.hiddenOnMap) return [];
            if (!regionTier || regionTier.key === 'not_trained') return [];
            const c = regionTier.color;
            // Mask on the outer layer, glow on the inner one: on one element
            // Chrome masks first and the glow then refills the cut-out.
            return (shape.parts || []).map((part, i) => (
              <div key={`${region}-glow-${i}`} className="muscle-svg-layer muscle-hidden-glow" aria-hidden="true" data-region={region}
                style={{ pointerEvents: 'none', ...hiddenGlowMask(part.raw) }}>
                <div className="muscle-svg-layer" style={{ filter: `drop-shadow(0 0 2px ${c}) drop-shadow(0 0 5px ${c})` }}
                  dangerouslySetInnerHTML={svgHtml(recolorSvg(part.raw, c, false))} />
              </div>
            ));
          });
          return glow.concat(rest, Object.entries(split).flatMap(([region, regionTier]) => {
            const shape = getRegionShape(region, sex);
            if (!shape || shape.view !== view || shape.hiddenOnMap) return [];
            const color = regionTier?.color ?? '#64748b';
            const select = () => onSelectMuscle(muscle, region);
            const label = `${muscle}, ${region}: ${regionTier?.label ?? 'Not Trained'}`;
            const isFlash = flash === `${muscle}|${region}`;
            const layers = (shape.parts || []).map((part, i) => (
              <MuscleLayer key={`${region}-${i}`} rawSvg={part.raw} clip={part.clip} color={color} isActive={muscle === activeMuscle}
                muscle={muscle} region={region} flash={isFlash} onSelect={select} ariaLabel={label} />
            ));
            if (shape.paths) {
              layers.push(
                // Wrapped like MuscleLayer: the CSS only lets paths INSIDE an
                // .interactive layer take taps.
                <div key={`${region}-paths`} {...layerProps({ muscle, region, flash: isFlash, ariaLabel: label, onSelect: select })}>
                  <svg viewBox="0 0 200 369.03">
                    {shape.paths.map((d, i) => (
                      <path key={i} d={d} fill={color} stroke="#0f1420" strokeWidth={muscle === activeMuscle ? 1.6 : 0.8} strokeOpacity="0.9" />
                    ))}
                  </svg>
                </div>
              );
            }
            return layers;
          }));
        }
        const stat = statByMuscle[muscle];
        const tier = stat ? getHeatMapTier(stat) : null;
        const isActive = muscle === activeMuscle;
        const label = labelFor ? labelFor(muscle) : `${muscle}: ${tier?.label ?? 'Not Trained'}, ${stat?.sets ?? 0} sets this week`;
        return rawFiles.map((rawSvg, i) => {
          const region = LAYER_REGIONS[view]?.[muscle]?.[i] ?? null;
          return (
            <MuscleLayer
              key={`${muscle}-${i}`}
              rawSvg={rawSvg}
              color={colorFor ? colorFor(muscle) : (tier?.color ?? '#64748b')}
              isActive={isActive}
              muscle={muscle}
              region={region}
              flash={flash === `${muscle}|${region || ''}`}
              onSelect={() => onSelectMuscle(muscle, region)}
              ariaLabel={label}
            />
          );
        });
      })}
    </div>
  );

  // The names sit in their own unscaled layer over the figure, placed in
  // viewport px. Inside the scaled figure the phone magnified them as a
  // picture (blurry); here they are drawn at their real size. Keyed by the
  // zoom so they fade in again once the figure settles after each move.
  const tagLayer = zoom && tags.length > 0 && (
    <div key={`${zoom.s}|${zoom.tx}|${zoom.ty}`} className="body-part-tags" aria-hidden="true">
      {tags.map(t => (
        <span
          key={t.key}
          className="body-part-tag"
          style={{ left: zoom.geo.L + zoom.tx + t.cx * zoom.geo.w * zoom.s, top: zoom.geo.T + zoom.ty + t.cy * zoom.geo.h * zoom.s }}
        >
          {t.label}
        </span>
      ))}
    </div>
  );

  if (!zoomable) return stack;
  return (
    <div className="muscle-body-zoom-wrap">
      <div
        ref={attachViewport}
        className={`muscle-body-viewport${zoom ? ' zoomed' : ''}`}
        style={{ touchAction: zoom ? 'none' : 'pan-y', height: zoom ? zoom.geo.vh : undefined }}
        onClick={onClick}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {stack}
        {tagLayer}
        {zoom && (
          <button
            type="button"
            className="muscle-body-zoom-out"
            onPointerDown={e => e.stopPropagation()}
            onClick={e => { e.stopPropagation(); zoomTo(null); }}
          >
            ← Whole body
          </button>
        )}
      </div>
      {zoom && inView.length > 0 && (
        <div className="heatmap-chip-row heatmap-part-chips">
          {inView.map(p => (
            <button
              key={p.key}
              type="button"
              className={`heatmap-chip${flash === p.key ? ' flash' : ''}`}
              style={{ '--chip-color': colorOf(p.muscle, p.region) }}
              onClick={() => select(p.muscle, p.region)}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * Section 2 — Muscle Heat Map. Body artwork is vendored from the wger
 * open-source project (see assets/SOURCES.md) — real anatomical
 * illustration with per-muscle overlay files, recolored live by this
 * week's volume tier (same classification as Section 1 — getHeatMapTier).
 * Tapping a muscle opens the Section 9 detail screen via `onSelectMuscle`.
 *
 * Content-only (no card wrapper/title) — this shares a single card with
 * the Recovery Dashboard via a tab switcher in WeeklyMuscleAnalytics.jsx,
 * so the wrapper/title live there. Keeps its own Front/Back toggle, since
 * that's a distinct, second-level switch (which side of the body), not the
 * same kind of choice as the outer Heat Map/Recovery tab.
 *
 * bothSides (the client's Muscle tab, 2026-12-17): front and back side by
 * side instead of the toggle, no chip row (the Muscle Balance tiles right
 * below open the same screens). A finger tap on either body swaps the pair
 * for that side, full width and zoomed in on the tapped spot, exactly like
 * the single view; "← Whole body" brings the pair back. A mouse click
 * still opens the part straight away.
 */
const MuscleHeatMap = ({ muscleStats, onSelectMuscle, activeMuscle, regionSplit = null, labelFor = undefined, bothSides = false }) => {
  const [view, setView] = useState('front');
  // While zoomed in, the diagram lists the parts in view; these whole-muscle
  // chips step aside so there's one row of targets, not two.
  const [zoomedIn, setZoomedIn] = useState(false);
  // bothSides: the side tapped and where, while it's shown zoomed in.
  const [pairZoom, setPairZoom] = useState(null); // { side, fx, fy, n }
  const pairWasZoomed = useRef(false);
  const onPairZoomChange = useCallback((z) => {
    if (z) pairWasZoomed.current = true;
    else if (pairWasZoomed.current) { pairWasZoomed.current = false; setPairZoom(null); }
  }, []);

  const statByMuscle = useMemo(
    () => Object.fromEntries(muscleStats.map(s => [s.muscle, s])),
    [muscleStats]
  );
  const visibleMuscles = Object.entries(MUSCLE_BODY_VIEW).filter(([, v]) => v === view).map(([m]) => m);

  const legend = (
    <div className="muscle-status-legend" style={{ margin: 0, padding: 0, borderTop: 'none' }}>
      {LEGEND.map(l => (
        <span key={l.key} className="legend-item">
          <span className="legend-dot" style={{ background: l.color }} />
          {l.label}
        </span>
      ))}
    </div>
  );
  // CC BY-SA 3.0 attribution — required by the license on the vendored
  // body/muscle illustration assets (see assets/SOURCES.md).
  const attribution = (
    <p className="heatmap-attribution">
      Body illustration adapted from{' '}
      <a href="https://github.com/wger-project/wger" target="_blank" rel="noopener noreferrer">wger</a>
      {' '}(Termininja, CC BY-SA 3.0)
    </p>
  );

  if (bothSides && pairZoom) {
    return (
      <>
        <div className="muscle-body-wrapper">
          <BodyDiagram
            key={pairZoom.n}
            view={pairZoom.side}
            statByMuscle={statByMuscle}
            activeMuscle={activeMuscle}
            onSelectMuscle={onSelectMuscle}
            regionSplit={regionSplit}
            labelFor={labelFor}
            zoomable
            startAt={pairZoom}
            onZoomChange={onPairZoomChange}
          />
        </div>
        {attribution}
      </>
    );
  }

  if (bothSides) {
    return (
      <>
        <div className="muscle-body-pair">
          {['front', 'back'].map(side => (
            <figure key={side} className="muscle-body-side">
              <BodyDiagram view={side} statByMuscle={statByMuscle} activeMuscle={activeMuscle} onSelectMuscle={onSelectMuscle} regionSplit={regionSplit} labelFor={labelFor}
                onTapZoom={(fx, fy) => setPairZoom(p => ({ side, fx, fy, n: (p?.n || 0) + 1 }))} />
              <figcaption>{side === 'front' ? 'Front' : 'Back'}</figcaption>
            </figure>
          ))}
        </div>
        {attribution}
      </>
    );
  }

  return (
    <>
      {/* How-to sits right under the card heading (like Muscle Balance's
          subtext); the colour legend and Front/Back share the next row. */}
      <p className="muscle-analytics-subtext">Tap the body to zoom in, then tap a part (or its name below). Drag or pinch to move around.</p>

      <div className="widget-header justify-between" style={{ marginBottom: '4px', gap: '8px', alignItems: 'center' }}>
        {legend}
        <div className="heatmap-view-toggle" style={{ flexShrink: 0 }}>
          <button type="button" className={view === 'front' ? 'active' : ''} onClick={() => setView('front')}>Front</button>
          <button type="button" className={view === 'back' ? 'active' : ''} onClick={() => setView('back')}>Back</button>
        </div>
      </div>

      <div className="muscle-body-wrapper">
        <BodyDiagram key={view} view={view} statByMuscle={statByMuscle} activeMuscle={activeMuscle} onSelectMuscle={onSelectMuscle} regionSplit={regionSplit} labelFor={labelFor} zoomable onZoomChange={setZoomedIn} />
      </div>

      {/* Quick-tap chips under the diagram — same regions, easier tap target
          than the small SVG shapes on a phone screen. */}
      {!zoomedIn && <div className="heatmap-chip-row">
        {visibleMuscles.map(muscle => {
          const stat = statByMuscle[muscle];
          const tier = stat ? getHeatMapTier(stat) : null;
          return (
            <button
              key={muscle}
              type="button"
              className="heatmap-chip"
              style={{ '--chip-color': tier?.color }}
              onClick={() => onSelectMuscle(muscle)}
            >
              {muscle}
            </button>
          );
        })}
      </div>}

      {attribution}
    </>
  );
};

export default MuscleHeatMap;
