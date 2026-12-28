// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import CoachNoteComposer from '../components/CoachNoteComposer';

const setTouch = (touch) => { window.matchMedia = () => ({ matches: touch }); };
const setup = (props = {}) => {
  const onSend = vi.fn();
  render(<CoachNoteComposer clientLabel="Pavani" title="t" value="Great work" onChange={() => {}} onSend={onSend} {...props} />);
  return { onSend, box: screen.getByRole('textbox') };
};

// fireEvent returns false when the key's default (a new line) was prevented.
describe('coach note: Enter to send', () => {
  afterEach(() => { cleanup(); delete window.matchMedia; });

  it('desktop: Enter sends, with no new line', () => {
    setTouch(false);
    const { onSend, box } = setup();
    expect(fireEvent.keyDown(box, { key: 'Enter' })).toBe(false);
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('desktop: Shift+Enter makes a new line', () => {
    setTouch(false);
    const { onSend, box } = setup();
    expect(fireEvent.keyDown(box, { key: 'Enter', shiftKey: true })).toBe(true);
    expect(onSend).not.toHaveBeenCalled();
  });

  it('desktop: Enter on an empty note sends nothing', () => {
    setTouch(false);
    const { onSend, box } = setup({ value: '  ' });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();
  });

  it('phone: Enter stays a new line', () => {
    setTouch(true);
    const { onSend, box } = setup();
    expect(fireEvent.keyDown(box, { key: 'Enter' })).toBe(true);
    expect(onSend).not.toHaveBeenCalled();
  });

  it('Live Log note (no Send button): Enter stays a new line', () => {
    setTouch(false);
    const { onSend, box } = setup({ mode: 'attach' });
    expect(fireEvent.keyDown(box, { key: 'Enter' })).toBe(true);
    expect(onSend).not.toHaveBeenCalled();
  });
});
