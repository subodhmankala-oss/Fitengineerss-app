import { useEffect } from 'react';

// iPhone (iOS 26) lays its own soft blur over the top edge of the page, tinted
// from the page's background colour. Our pages are white, so normally it's
// invisible — but when a bottom sheet dims the page, that blur stays white and
// shows as a white band fading into the grey (2026-11-29, coach client screen
// + "This week's muscles"). While `active`, this tells the browser the top is
// the dimmed colour instead:
//   - theme-color meta (status bar / browser chrome)
//   - html background (what Safari falls back to)
//   - the sheet itself should render <div className="top-edge-tint" /> so a
//     solid fixed strip sits at the very top for Safari to sample.
// Everything is put back when the sheet closes.

// Page background blended under a rgba(0,0,0,0.45) backdrop.
const DIMMED = { light: '#888a8b', dark: '#06090f' };

export function topEdgeDimmedColour() {
  const theme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  return DIMMED[theme];
}

export default function useTopEdgeTint(active) {
  useEffect(() => {
    if (!active) return undefined;
    const colour = topEdgeDimmedColour();
    const meta = document.querySelector('meta[name="theme-color"]');
    const prevMeta = meta ? meta.getAttribute('content') : null;
    const html = document.documentElement;
    const prevBg = html.style.backgroundColor;
    if (meta) meta.setAttribute('content', colour);
    html.style.backgroundColor = colour;
    return () => {
      if (meta && prevMeta != null) meta.setAttribute('content', prevMeta);
      html.style.backgroundColor = prevBg;
    };
  }, [active]);
}
