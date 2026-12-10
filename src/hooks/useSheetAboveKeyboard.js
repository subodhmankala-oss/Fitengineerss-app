import { useEffect } from 'react';
import { keyboardHeight } from './useFieldAboveKeyboard';

// Bottom sheets (the meal chat) are fixed to the bottom of the screen, and a
// phone keyboard slides over them without moving them — so the message box
// sat under the keys and you couldn't see what you typed (2026-12-08). While
// the keyboard is open, fit the backdrop to the part of the screen that is
// still visible; the sheet (aligned to the backdrop's bottom) then sits right
// on top of the keyboard. kb-open lets CSS shrink the sheet to fit.
export default function useSheetAboveKeyboard(backdropRef) {
  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    const el = backdropRef.current;
    if (!vv || !el) return undefined;
    const sync = () => {
      const kb = keyboardHeight(vv, window.innerHeight);
      if (kb > 80) {
        el.style.top = `${vv.offsetTop}px`;
        el.style.bottom = 'auto';
        el.style.height = `${vv.height}px`;
        el.classList.add('kb-open');
      } else {
        el.style.top = '';
        el.style.bottom = '';
        el.style.height = '';
        el.classList.remove('kb-open');
      }
    };
    sync();
    vv.addEventListener('resize', sync);
    vv.addEventListener('scroll', sync);
    return () => {
      vv.removeEventListener('resize', sync);
      vv.removeEventListener('scroll', sync);
    };
  }, [backdropRef]);
}
