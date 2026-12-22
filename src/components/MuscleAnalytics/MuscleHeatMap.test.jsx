// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, cleanup, fireEvent, waitFor } from '@testing-library/react';
import MuscleHeatMap, { BodyDiagram } from './MuscleHeatMap';

const optimal = { key: 'optimal', color: '#10b981', label: 'Optimal' };
const notTrained = { key: 'not_trained', color: '#64748b', label: 'Not Trained' };

// Deep Core sits under the abs, so it has no part of its own on the map:
// once trained it glows in its color from underneath the abs and obliques.
describe('BodyDiagram — Deep Core glow', () => {
  afterEach(cleanup);

  const glows = (deepCore) => {
    const { container } = render(
      <BodyDiagram view="front" onSelectMuscle={() => {}}
        regionSplit={{ Core: { 'Upper Abs': notTrained, 'Deep Core': deepCore } }} />
    );
    return { container, layers: [...container.querySelectorAll('.muscle-hidden-glow')] };
  };

  it('glows in its own color under the abs once it has sets', () => {
    const { container, layers } = glows(optimal);
    expect(layers.length).toBeGreaterThan(0);
    expect(layers[0].firstElementChild.style.filter).toContain('#10b981');
    expect(layers[0].closest('.interactive')).toBeNull(); // taps go to the abs
    // Drawn before (under) the abs layer, not on top of it.
    const abs = container.querySelector('[aria-label^="Core, Upper Abs"]');
    expect(layers[0].compareDocumentPosition(abs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelector('rect[stroke-dasharray]')).toBeNull();
  });

  it('draws nothing for Deep Core while it is untrained', () => {
    expect(glows(notTrained).layers).toHaveLength(0);
  });
});

// Muscle tab: front and back side by side. A finger tap on a body swaps
// in that side full width and zoomed in, like the single view; a mouse
// click still opens the part straight away.
describe('MuscleHeatMap bothSides — tap to zoom', () => {
  // jsdom has no layout: give every box a size and hit-test nothing.
  const realRect = Element.prototype.getBoundingClientRect;
  beforeEach(() => {
    Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, right: 100, bottom: 200, width: 100, height: 200, x: 0, y: 0 });
    document.elementFromPoint = () => null;
    document.elementsFromPoint = () => [];
  });
  afterEach(() => { cleanup(); Element.prototype.getBoundingClientRect = realRect; });

  const tapBody = (container, index, pointerType) => {
    const stack = container.querySelectorAll('.muscle-body-pair .muscle-body-stack')[index];
    fireEvent.pointerDown(stack, { pointerType, isPrimary: true, pointerId: 1, clientX: 50, clientY: 60 });
    fireEvent.pointerUp(stack, { pointerType, pointerId: 1, clientX: 50, clientY: 60 });
    fireEvent.click(stack, { clientX: 50, clientY: 60 });
  };

  it('a touch tap opens that side zoomable, and Whole body brings the pair back', async () => {
    const { container, getByText } = render(<MuscleHeatMap bothSides muscleStats={[]} onSelectMuscle={() => {}} />);
    expect(container.querySelectorAll('.muscle-body-pair .muscle-body-stack')).toHaveLength(2);
    tapBody(container, 1, 'touch');
    expect(container.querySelector('.muscle-body-pair')).toBeNull();
    expect(container.querySelector('.muscle-body-viewport')).not.toBeNull();
    await waitFor(() => expect(container.querySelector('.muscle-body-viewport.zoomed')).not.toBeNull());
    fireEvent.click(getByText('← Whole body'));
    await waitFor(() => expect(container.querySelector('.muscle-body-pair')).not.toBeNull());
  });

  it('a mouse click does not zoom', () => {
    const { container } = render(<MuscleHeatMap bothSides muscleStats={[]} onSelectMuscle={() => {}} />);
    tapBody(container, 0, 'mouse');
    expect(container.querySelector('.muscle-body-pair')).not.toBeNull();
    expect(container.querySelector('.muscle-body-viewport')).toBeNull();
  });
});
