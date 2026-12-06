import type { WhiteboardStroke } from '../types';

export type SmartInkRecognition =
  | { kind: 'line'; points: [[number, number], [number, number]] }
  | { kind: 'arrow'; points: [[number, number], [number, number]] }
  | { kind: 'circle'; points: [[number, number], [number, number]] }
  | { kind: 'rect'; box: { x: number; y: number; w: number; h: number } }
  | { kind: 'diamond'; box: { x: number; y: number; w: number; h: number } };

export interface AlignmentGuideLine {
  axis: 'x' | 'y';
  pos: number;
}

function pointSegDist(
  p: [number, number],
  a: [number, number],
  b: [number, number],
): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-9) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

export function recognizeSmartInkStroke(
  points: Array<[number, number]>,
): SmartInkRecognition | null {
  if (points.length < 4) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  const w = maxX - minX;
  const h = maxY - minY;
  const diag = Math.hypot(w, h);
  if (diag < 0.03) return null;

  const first = points[0];
  const last = points[points.length - 1];
  const endDist = Math.hypot(last[0] - first[0], last[1] - first[1]);
  const isClosed = endDist <= Math.max(0.065, diag * 0.28);

  if (!isClosed) {
    // Check straight line on first -> last (or first -> farthest for arrow with hook)
    let farthestIdx = points.length - 1;
    let farthestDist = 0;
    for (let i = 1; i < points.length; i += 1) {
      const d = Math.hypot(points[i][0] - first[0], points[i][1] - first[1]);
      if (d > farthestDist) {
        farthestDist = d;
        farthestIdx = i;
      }
    }

    const chordDist = Math.hypot(last[0] - first[0], last[1] - first[1]);
    if (chordDist > 0.03) {
      let maxPerp = 0;
      for (const p of points) {
        maxPerp = Math.max(maxPerp, pointSegDist(p, first, last));
      }
      if (maxPerp / chordDist <= 0.1) {
        return { kind: 'line', points: [first, last] };
      }
    }

    // Arrow check: shaft from first to farthestIdx is straight, tail hooks back slightly
    if (farthestIdx >= 2 && farthestIdx < points.length - 1 && farthestDist > 0.04) {
      const tip = points[farthestIdx];
      let shaftMaxPerp = 0;
      for (let i = 0; i <= farthestIdx; i += 1) {
        shaftMaxPerp = Math.max(shaftMaxPerp, pointSegDist(points[i], first, tip));
      }
      if (shaftMaxPerp / farthestDist <= 0.12) {
        return { kind: 'arrow', points: [first, tip] };
      }
    }
    return null;
  }

  // Closed shape analysis
  if (w < 0.025 || h < 0.025) return null;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  // Circle / ellipse test via normalized radial variance
  const rx = w / 2;
  const ry = h / 2;
  let sumR = 0;
  const normRadii: number[] = [];
  for (const [x, y] of points) {
    const nr = Math.hypot((x - cx) / rx, (y - cy) / ry);
    normRadii.push(nr);
    sumR += nr;
  }
  const meanR = sumR / normRadii.length;
  let sqDiff = 0;
  for (const nr of normRadii) {
    sqDiff += (nr - meanR) * (nr - meanR);
  }
  const stdR = Math.sqrt(sqDiff / normRadii.length);
  const cv = meanR > 0 ? stdR / meanR : 1;
  if (cv < 0.15) {
    return {
      kind: 'circle',
      points: [
        [minX, minY],
        [maxX, maxY],
      ],
    };
  }

  // Diamond vs Rectangle test: check proximity to 4 diamond edges vs 4 axis-aligned edges
  const top: [number, number] = [cx, minY];
  const right: [number, number] = [maxX, cy];
  const bottom: [number, number] = [cx, maxY];
  const left: [number, number] = [minX, cy];

  let diamondErr = 0;
  let rectErr = 0;
  for (const p of points) {
    const dDiamond = Math.min(
      pointSegDist(p, top, right),
      pointSegDist(p, right, bottom),
      pointSegDist(p, bottom, left),
      pointSegDist(p, left, top),
    );
    const dRect = Math.min(
      Math.abs(p[0] - minX),
      Math.abs(p[0] - maxX),
      Math.abs(p[1] - minY),
      Math.abs(p[1] - maxY),
    );
    diamondErr += dDiamond;
    rectErr += dRect;
  }

  if (diamondErr * 1.15 < rectErr && diamondErr / points.length < diag * 0.12) {
    return { kind: 'diamond', box: { x: minX, y: minY, w, h } };
  }
  if (rectErr / points.length < diag * 0.12) {
    return { kind: 'rect', box: { x: minX, y: minY, w, h } };
  }

  return null;
}

export function computeAlignmentGuides(
  moving: { id: string; x: number; y: number; w: number; h: number },
  others: Array<{ id: string; x: number; y: number; w: number; h: number }>,
  threshold = 0.012,
): { x: number; y: number; guides: AlignmentGuideLine[] } {
  let snappedX = moving.x;
  let snappedY = moving.y;
  let bestDx = threshold;
  let bestDy = threshold;
  let guideX: number | null = null;
  let guideY: number | null = null;

  const mXAnchors = [
    { offset: 0, val: moving.x },
    { offset: moving.w / 2, val: moving.x + moving.w / 2 },
    { offset: moving.w, val: moving.x + moving.w },
  ];
  const mYAnchors = [
    { offset: 0, val: moving.y },
    { offset: moving.h / 2, val: moving.y + moving.h / 2 },
    { offset: moving.h, val: moving.y + moving.h },
  ];

  for (const other of others) {
    if (other.id === moving.id) continue;
    const oXs = [other.x, other.x + other.w / 2, other.x + other.w];
    const oYs = [other.y, other.y + other.h / 2, other.y + other.h];

    for (const ma of mXAnchors) {
      for (const ox of oXs) {
        const diff = Math.abs(ma.val - ox);
        if (diff < bestDx) {
          bestDx = diff;
          snappedX = ox - ma.offset;
          guideX = ox;
        }
      }
    }

    for (const ma of mYAnchors) {
      for (const oy of oYs) {
        const diff = Math.abs(ma.val - oy);
        if (diff < bestDy) {
          bestDy = diff;
          snappedY = oy - ma.offset;
          guideY = oy;
        }
      }
    }
  }

  const guides: AlignmentGuideLine[] = [];
  if (guideX !== null) guides.push({ axis: 'x', pos: guideX });
  if (guideY !== null) guides.push({ axis: 'y', pos: guideY });
  return { x: snappedX, y: snappedY, guides };
}

export function findHitStrokeId(
  strokes: WhiteboardStroke[],
  pt: [number, number],
  threshold = 0.02,
): string | null {
  for (let i = strokes.length - 1; i >= 0; i -= 1) {
    const s = strokes[i];
    if (s.points.length === 0) continue;
    if (s.points.length === 1) {
      if (Math.hypot(pt[0] - s.points[0][0], pt[1] - s.points[0][1]) <= threshold) {
        return s.id;
      }
      continue;
    }
    for (let j = 0; j < s.points.length - 1; j += 1) {
      if (pointSegDist(pt, s.points[j], s.points[j + 1]) <= threshold) {
        return s.id;
      }
    }
  }
  return null;
}
