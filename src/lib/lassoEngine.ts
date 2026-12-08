import type { CanvasItem, WhiteboardStroke } from '../types';
import { cloneCanvasItemData } from './canvasHelpers';
import { clamp01 } from './whiteboardEngine';

export interface NormalizedBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LassoSelectionState {
  strokeIds: string[];
  itemIds: string[];
  bounds: NormalizedBox;
}

/**
 * Ray-casting point-in-polygon check on normalized `[0, 1]` board coordinates.
 */
export function pointInPolygon(pt: [number, number], polygon: Array<[number, number]>): boolean {
  if (polygon.length < 3) return false;
  const [px, py] = pt;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function getStrokeBounds(stroke: WhiteboardStroke): NormalizedBox | null {
  if (!stroke.points.length) return null;
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const [x, y] of stroke.points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const x = clamp01(minX);
  const y = clamp01(minY);
  return {
    x,
    y,
    w: Math.max(0, Math.min(1 - x, maxX - minX)),
    h: Math.max(0, Math.min(1 - y, maxY - minY)),
  };
}

export function isStrokeSelectedByLasso(
  stroke: WhiteboardStroke,
  polygon: Array<[number, number]>,
): boolean {
  if (polygon.length < 3 || stroke.points.length === 0) return false;
  for (const pt of stroke.points) {
    if (pointInPolygon(pt, polygon)) return true;
  }
  if (
    stroke.tool === 'line' ||
    stroke.tool === 'arrow' ||
    stroke.tool === 'rect' ||
    stroke.tool === 'circle'
  ) {
    const p0 = stroke.points[0];
    const p1 = stroke.points[stroke.points.length - 1];
    const mid: [number, number] = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
    if (pointInPolygon(mid, polygon)) return true;
  }
  return false;
}

export function isItemSelectedByLasso(
  item: CanvasItem,
  polygon: Array<[number, number]>,
): boolean {
  if (item.locked || polygon.length < 3) return false;
  const center: [number, number] = [item.x + item.w / 2, item.y + item.h / 2];
  if (pointInPolygon(center, polygon)) return true;
  const corners: Array<[number, number]> = [
    [item.x, item.y],
    [item.x + item.w, item.y],
    [item.x, item.y + item.h],
    [item.x + item.w, item.y + item.h],
  ];
  let hitCount = 0;
  for (const c of corners) {
    if (pointInPolygon(c, polygon)) hitCount += 1;
  }
  return hitCount >= 2;
}

export function computeSelectionBounds(
  strokes: WhiteboardStroke[],
  items: CanvasItem[],
): NormalizedBox | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let found = false;

  for (const s of strokes) {
    const b = getStrokeBounds(s);
    if (!b) continue;
    found = true;
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }

  for (const it of items) {
    found = true;
    minX = Math.min(minX, it.x);
    minY = Math.min(minY, it.y);
    maxX = Math.max(maxX, it.x + it.w);
    maxY = Math.max(maxY, it.y + it.h);
  }

  if (!found) return null;

  let x = clamp01(minX);
  let y = clamp01(minY);
  const w = Math.max(0.03, Math.min(1, clamp01(maxX) - x));
  const h = Math.max(0.03, Math.min(1, clamp01(maxY) - y));
  if (x + w > 1) x = Math.max(0, 1 - w);
  if (y + h > 1) y = Math.max(0, 1 - h);
  return { x, y, w, h };
}

export function translateSelection(
  strokes: WhiteboardStroke[],
  items: CanvasItem[],
  strokeIds: Set<string>,
  itemIds: Set<string>,
  bounds: NormalizedBox,
  dx: number,
  dy: number,
): { strokes: WhiteboardStroke[]; items: CanvasItem[]; bounds: NormalizedBox } {
  const appliedDx = Math.max(-bounds.x, Math.min(1 - (bounds.x + bounds.w), dx));
  const appliedDy = Math.max(-bounds.y, Math.min(1 - (bounds.y + bounds.h), dy));

  const nextStrokes = strokes.map((s) =>
    strokeIds.has(s.id)
      ? {
          ...s,
          points: s.points.map(([px, py]): [number, number] => [
            clamp01(px + appliedDx),
            clamp01(py + appliedDy),
          ]),
        }
      : s,
  );

  const nextItems = items.map((it) =>
    itemIds.has(it.id) && !it.locked
      ? {
          ...it,
          x: Math.max(0, Math.min(1 - it.w, it.x + appliedDx)),
          y: Math.max(0, Math.min(1 - it.h, it.y + appliedDy)),
        }
      : it,
  );

  return {
    strokes: nextStrokes,
    items: nextItems,
    bounds: {
      x: Math.max(0, Math.min(1 - bounds.w, bounds.x + appliedDx)),
      y: Math.max(0, Math.min(1 - bounds.h, bounds.y + appliedDy)),
      w: bounds.w,
      h: bounds.h,
    },
  };
}

export function resizeSelection(
  origStrokes: WhiteboardStroke[],
  origItems: CanvasItem[],
  strokeIds: Set<string>,
  itemIds: Set<string>,
  origBox: NormalizedBox,
  nextBox: NormalizedBox,
): { strokes: WhiteboardStroke[]; items: CanvasItem[]; bounds: NormalizedBox } {
  const safeOrigW = Math.max(0.01, origBox.w);
  const safeOrigH = Math.max(0.01, origBox.h);
  const sx = nextBox.w / safeOrigW;
  const sy = nextBox.h / safeOrigH;
  const uniformScale = Math.sqrt(Math.max(0.01, sx * sy));

  const nextStrokes = origStrokes.map((s) => {
    if (!strokeIds.has(s.id)) return s;
    const scaledWidth = Math.round(Math.max(1, Math.min(40, s.width * uniformScale)) * 10) / 10;
    return {
      ...s,
      width: scaledWidth,
      points: s.points.map(([px, py]): [number, number] => [
        clamp01(nextBox.x + ((px - origBox.x) / safeOrigW) * nextBox.w),
        clamp01(nextBox.y + ((py - origBox.y) / safeOrigH) * nextBox.h),
      ]),
    };
  });

  const nextItems = origItems.map((it) => {
    if (!itemIds.has(it.id) || it.locked) return it;
    const relX = (it.x - origBox.x) / safeOrigW;
    const relY = (it.y - origBox.y) / safeOrigH;
    const nw = Math.max(0.08, Math.min(1, (it.w / safeOrigW) * nextBox.w));
    const nh = Math.max(0.06, Math.min(1, (it.h / safeOrigH) * nextBox.h));
    const nx = Math.max(0, Math.min(1 - nw, nextBox.x + relX * nextBox.w));
    const ny = Math.max(0, Math.min(1 - nh, nextBox.y + relY * nextBox.h));
    const nextData =
      it.data.kind === 'text'
        ? {
            kind: 'text' as const,
            data: {
              ...it.data.data,
              fontSize: Math.max(16, Math.min(96, Math.round(it.data.data.fontSize * uniformScale))),
            },
          }
        : it.data;
    return {
      ...it,
      x: nx,
      y: ny,
      w: nw,
      h: nh,
      data: nextData,
    };
  });

  return {
    strokes: nextStrokes,
    items: nextItems,
    bounds: nextBox,
  };
}

export function deleteSelection(
  strokes: WhiteboardStroke[],
  items: CanvasItem[],
  strokeIds: Set<string>,
  itemIds: Set<string>,
): { strokes: WhiteboardStroke[]; items: CanvasItem[] } {
  return {
    strokes: strokes.filter((s) => !strokeIds.has(s.id)),
    items: items.filter((it) => it.locked || !itemIds.has(it.id)),
  };
}

function makeFreshId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function duplicateSelection(
  strokes: WhiteboardStroke[],
  items: CanvasItem[],
  strokeIds: Set<string>,
  itemIds: Set<string>,
  bounds: NormalizedBox,
  maxZ: number,
  targetAnchor?: { x: number; y: number },
): {
  nextStrokes: WhiteboardStroke[];
  nextItems: CanvasItem[];
  newSelection: LassoSelectionState;
  clonedSourceMap: Array<{ sourceId: string; cloneId: string }>;
} {
  let rawDx: number;
  let rawDy: number;
  if (targetAnchor) {
    rawDx = targetAnchor.x - bounds.x;
    rawDy = targetAnchor.y - bounds.y;
  } else {
    rawDx = bounds.x + 0.03 + bounds.w <= 0.99 ? 0.03 : -0.03;
    rawDy = bounds.y + 0.04 + bounds.h <= 0.99 ? 0.04 : -0.04;
  }

  const dx = Math.max(-bounds.x, Math.min(1 - (bounds.x + bounds.w), rawDx));
  const dy = Math.max(-bounds.y, Math.min(1 - (bounds.y + bounds.h), rawDy));

  const clonedStrokes: WhiteboardStroke[] = [];
  for (const s of strokes) {
    if (!strokeIds.has(s.id)) continue;
    clonedStrokes.push({
      ...s,
      id: makeFreshId('st'),
      points: s.points.map(([px, py]): [number, number] => [clamp01(px + dx), clamp01(py + dy)]),
    });
  }

  const clonedItems: CanvasItem[] = [];
  const clonedSourceMap: Array<{ sourceId: string; cloneId: string }> = [];
  for (const it of items) {
    if (!itemIds.has(it.id)) continue;
    const cloneId = makeFreshId('item');
    clonedSourceMap.push({ sourceId: it.id, cloneId });
    clonedItems.push({
      ...it,
      id: cloneId,
      x: Math.max(0, Math.min(1 - it.w, it.x + dx)),
      y: Math.max(0, Math.min(1 - it.h, it.y + dy)),
      zIndex: maxZ + 1 + clonedItems.length,
      locked: false,
      data: cloneCanvasItemData(it.data),
    });
  }

  const newBounds: NormalizedBox = {
    x: Math.max(0, Math.min(1 - bounds.w, bounds.x + dx)),
    y: Math.max(0, Math.min(1 - bounds.h, bounds.y + dy)),
    w: bounds.w,
    h: bounds.h,
  };

  return {
    nextStrokes: [...strokes, ...clonedStrokes],
    nextItems: [...items, ...clonedItems],
    newSelection: {
      strokeIds: clonedStrokes.map((s) => s.id),
      itemIds: clonedItems.map((it) => it.id),
      bounds: newBounds,
    },
    clonedSourceMap,
  };
}

/**
 * Computes the clamped normalized box when resizing a lasso selection via a corner handle.
 */
export function computeLassoCornerResizeBox(
  origBox: NormalizedBox,
  mode: 'nw' | 'ne' | 'sw' | 'se',
  dx: number,
  dy: number,
  minW = 0.04,
  minH = 0.04,
): NormalizedBox {
  let nx = origBox.x;
  let ny = origBox.y;
  let nw = origBox.w;
  let nh = origBox.h;

  if (mode === 'se') {
    nw = Math.max(minW, Math.min(1 - origBox.x, origBox.w + dx));
    nh = Math.max(minH, Math.min(1 - origBox.y, origBox.h + dy));
  } else if (mode === 'nw') {
    const right = origBox.x + origBox.w;
    const bottom = origBox.y + origBox.h;
    nx = Math.max(0, Math.min(right - minW, origBox.x + dx));
    ny = Math.max(0, Math.min(bottom - minH, origBox.y + dy));
    nw = right - nx;
    nh = bottom - ny;
  } else if (mode === 'ne') {
    const bottom = origBox.y + origBox.h;
    nw = Math.max(minW, Math.min(1 - origBox.x, origBox.w + dx));
    ny = Math.max(0, Math.min(bottom - minH, origBox.y + dy));
    nh = bottom - ny;
  } else if (mode === 'sw') {
    const right = origBox.x + origBox.w;
    nx = Math.max(0, Math.min(right - minW, origBox.x + dx));
    nw = right - nx;
    nh = Math.max(minH, Math.min(1 - origBox.y, origBox.h + dy));
  }

  return { x: nx, y: ny, w: nw, h: nh };
}
