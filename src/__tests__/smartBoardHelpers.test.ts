import { describe, expect, it } from 'vitest';
import { resolveDecisionAutoLabel } from '../lib/connectorEngine';
import { computeLassoCornerResizeBox, type NormalizedBox } from '../lib/lassoEngine';
import type { CanvasItem } from '../types';

function makeDecisionItem(overrides?: { yesLabel?: string; noLabel?: string }): Pick<CanvasItem, 'data'> {
  return {
    data: {
      kind: 'element',
      data: {
        elementId: 'flowchart_decision',
        accentColor: '#ec4899',
        ...overrides,
      },
    },
  };
}

describe('resolveDecisionAutoLabel', () => {
  it('returns default Thai labels for bottom and right ports on flowchart_decision', () => {
    const decision = makeDecisionItem();
    expect(resolveDecisionAutoLabel(decision, 'bottom')).toBe('จริง');
    expect(resolveDecisionAutoLabel(decision, 'right')).toBe('เท็จ');
  });

  it('uses custom yesLabel and noLabel when non-empty and falls back when empty', () => {
    const custom = makeDecisionItem({ yesLabel: 'YES', noLabel: 'NO' });
    expect(resolveDecisionAutoLabel(custom, 'bottom')).toBe('YES');
    expect(resolveDecisionAutoLabel(custom, 'right')).toBe('NO');

    const empty = makeDecisionItem({ yesLabel: '', noLabel: '' });
    expect(resolveDecisionAutoLabel(empty, 'bottom')).toBe('จริง');
    expect(resolveDecisionAutoLabel(empty, 'right')).toBe('เท็จ');
  });

  it('returns undefined for top, left, and null ports on flowchart_decision', () => {
    const decision = makeDecisionItem({ yesLabel: 'Yes', noLabel: 'No' });
    expect(resolveDecisionAutoLabel(decision, 'top')).toBeUndefined();
    expect(resolveDecisionAutoLabel(decision, 'left')).toBeUndefined();
    expect(resolveDecisionAutoLabel(decision, null)).toBeUndefined();
  });

  it('returns undefined for missing items, non-element items, and other element types', () => {
    expect(resolveDecisionAutoLabel(undefined, 'bottom')).toBeUndefined();

    const textItem: Pick<CanvasItem, 'data'> = {
      data: {
        kind: 'text',
        data: {
          text: 'Hello',
          fontSize: 24,
          fontFamily: 'sans',
          color: '#ffffff',
          bold: false,
          italic: false,
          underline: false,
          align: 'left',
          bgStyle: 'none',
        },
      },
    };
    expect(resolveDecisionAutoLabel(textItem, 'bottom')).toBeUndefined();

    const processItem: Pick<CanvasItem, 'data'> = {
      data: {
        kind: 'element',
        data: {
          elementId: 'flowchart_process',
          accentColor: '#38bdf8',
        },
      },
    };
    expect(resolveDecisionAutoLabel(processItem, 'right')).toBeUndefined();
  });
});

describe('computeLassoCornerResizeBox', () => {
  const orig: NormalizedBox = { x: 0.2, y: 0.3, w: 0.4, h: 0.3 };

  it('resizes from se corner and clamps to min size and board edge', () => {
    expect(computeLassoCornerResizeBox(orig, 'se', 0.1, 0.2)).toEqual({
      x: 0.2,
      y: 0.3,
      w: 0.5,
      h: 0.5,
    });

    // Shrink below minW/minH
    expect(computeLassoCornerResizeBox(orig, 'se', -0.5, -0.5)).toEqual({
      x: 0.2,
      y: 0.3,
      w: 0.04,
      h: 0.04,
    });

    // Grow past right/bottom bounds (1 - orig.x, 1 - orig.y)
    const clampedMax = computeLassoCornerResizeBox(orig, 'se', 1, 1);
    expect(clampedMax.x).toBeCloseTo(0.2);
    expect(clampedMax.y).toBeCloseTo(0.3);
    expect(clampedMax.w).toBeCloseTo(0.8);
    expect(clampedMax.h).toBeCloseTo(0.7);
  });

  it('resizes from nw corner while preserving right and bottom edges', () => {
    const grown = computeLassoCornerResizeBox(orig, 'nw', -0.1, -0.1);
    expect(grown.x).toBeCloseTo(0.1);
    expect(grown.y).toBeCloseTo(0.2);
    expect(grown.w).toBeCloseTo(0.5);
    expect(grown.h).toBeCloseTo(0.4);

    // Clamp to 0 on top-left
    const atZero = computeLassoCornerResizeBox(orig, 'nw', -0.5, -0.5);
    expect(atZero.x).toBeCloseTo(0);
    expect(atZero.y).toBeCloseTo(0);
    expect(atZero.w).toBeCloseTo(0.6);
    expect(atZero.h).toBeCloseTo(0.6);

    // Clamp to right - minW and bottom - minH
    const atMin = computeLassoCornerResizeBox(orig, 'nw', 0.9, 0.9);
    expect(atMin.x).toBeCloseTo(0.56);
    expect(atMin.y).toBeCloseTo(0.56);
    expect(atMin.w).toBeCloseTo(0.04);
    expect(atMin.h).toBeCloseTo(0.04);
  });

  it('resizes from ne corner while preserving x and bottom edge', () => {
    const res = computeLassoCornerResizeBox(orig, 'ne', 0.15, -0.1);
    expect(res.x).toBeCloseTo(0.2);
    expect(res.y).toBeCloseTo(0.2);
    expect(res.w).toBeCloseTo(0.55);
    expect(res.h).toBeCloseTo(0.4);

    const clamped = computeLassoCornerResizeBox(orig, 'ne', 1, 0.8);
    expect(clamped.x).toBeCloseTo(0.2);
    expect(clamped.y).toBeCloseTo(0.56);
    expect(clamped.w).toBeCloseTo(0.8);
    expect(clamped.h).toBeCloseTo(0.04);
  });

  it('resizes from sw corner while preserving right edge and y', () => {
    const res = computeLassoCornerResizeBox(orig, 'sw', -0.05, 0.15);
    expect(res.x).toBeCloseTo(0.15);
    expect(res.y).toBeCloseTo(0.3);
    expect(res.w).toBeCloseTo(0.45);
    expect(res.h).toBeCloseTo(0.45);

    const clamped = computeLassoCornerResizeBox(orig, 'sw', 0.9, 1);
    expect(clamped.x).toBeCloseTo(0.56);
    expect(clamped.y).toBeCloseTo(0.3);
    expect(clamped.w).toBeCloseTo(0.04);
    expect(clamped.h).toBeCloseTo(0.7);
  });

  it('respects custom minW and minH overrides', () => {
    const res = computeLassoCornerResizeBox(orig, 'nw', 0.9, 0.9, 0.1, 0.12);
    expect(res.x).toBeCloseTo(0.5);
    expect(res.y).toBeCloseTo(0.48);
    expect(res.w).toBeCloseTo(0.1);
    expect(res.h).toBeCloseTo(0.12);
  });
});
