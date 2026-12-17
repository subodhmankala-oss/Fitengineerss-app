// A screen y (from getBoundingClientRect) -> the `top` for a position:fixed
// element. Usually the same number; in the iPhone app body sits below the
// clock and is the box fixed elements are placed in (index.css,
// html.native-ios), so the clock strip's height is taken off.
export const fixedY = (y) => y - (document.body?.getBoundingClientRect().top || 0);
