// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import PickedBar from './PickedBar';

const muscleOf = { 'cable fly': 'Chest', 'lat pulldown': 'Back', 'barbell row': 'Back' };

describe('PickedBar', () => {
  afterEach(cleanup);

  it('sheet: count, per-muscle line, Another muscle and Add', () => {
    const onAnother = vi.fn(), onAdd = vi.fn();
    render(<PickedBar variant="sheet" names={['Cable Fly', 'Lat Pulldown', 'Barbell Row']} muscleOf={muscleOf} onAnotherMuscle={onAnother} onAdd={onAdd} />);
    expect(screen.getByText('3 picked')).toBeTruthy();
    expect(screen.getByText('Chest 1 · Back 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '+ Another muscle' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add 3 →' }));
    expect(onAnother).toHaveBeenCalledOnce();
    expect(onAdd).toHaveBeenCalledOnce();
  });

  it('page: removable chips and one wide Add button', () => {
    const onRemove = vi.fn();
    render(<PickedBar variant="page" names={['Cable Fly']} muscleOf={muscleOf} onAdd={() => {}} onRemove={onRemove} />);
    expect(screen.queryByRole('button', { name: '+ Another muscle' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add 1 exercise to my workout →' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Cable Fly' }));
    expect(onRemove).toHaveBeenCalledWith('Cable Fly');
  });

  it('shows nothing with no picks', () => {
    const { container } = render(<PickedBar names={[]} onAdd={() => {}} />);
    expect(container.firstChild).toBeNull();
  });
});
