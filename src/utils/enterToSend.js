import { isTouchPrimaryDevice } from './setInputUtils';

// onKeyDown for a multi-line message box: on a computer, Enter sends and
// Shift+Enter starts a new line. On phones/tablets Enter stays a new line —
// their keyboards have no easy Shift+Enter, and Send is a thumb away.
// Ctrl/Cmd+Enter sends everywhere.
export function sendOnEnter(e, send) {
  if (e.key !== 'Enter' || e.shiftKey) return;
  // Enter that picks a word in an input-method popup (Hindi, Japanese…).
  if (e.nativeEvent?.isComposing || e.keyCode === 229) return;
  if (!(e.ctrlKey || e.metaKey) && isTouchPrimaryDevice()) return;
  e.preventDefault();
  send();
}
