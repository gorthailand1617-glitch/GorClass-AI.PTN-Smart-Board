import type { WhiteboardBackground, WhiteboardStroke } from '../types';

export function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

export function normalizePoint(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): [number, number] {
  const w = Math.max(1, rect.width);
  const h = Math.max(1, rect.height);
  const nx = Math.round(clamp01((clientX - rect.left) / w) * 1000) / 1000;
  const ny = Math.round(clamp01((clientY - rect.top) / h) * 1000) / 1000;
  return [nx, ny];
}

export function appendPointIfFarEnough(
  points: Array<[number, number]>,
  next: [number, number],
  minDist = 0.004,
): Array<[number, number]> {
  if (points.length === 0) return [next];
  const last = points[points.length - 1];
  const dx = next[0] - last[0];
  const dy = next[1] - last[1];
  if (dx * dx + dy * dy < minDist * minDist) {
    return points;
  }
  return [...points, next];
}

export function renderWhiteboardCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  strokes: WhiteboardStroke[],
  background: WhiteboardBackground,
  transparentOverlay = false,
): void {
  ctx.clearRect(0, 0, width, height);

  if (!transparentOverlay) {
    ctx.fillStyle = background === 'dark' ? '#090D16' : '#ffffff';
    ctx.fillRect(0, 0, width, height);

    if (background === 'grid') {
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      const step = Math.max(24, Math.round(width / 24));
      for (let x = step; x < width; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = step; y < height; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  for (const stroke of strokes) {
    if (!stroke.points.length) continue;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const scaleFactor = Math.max(0.6, width / 960);
    if (stroke.tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = stroke.width * 2.4 * scaleFactor;
    } else if (stroke.tool === 'highlighter') {
      ctx.globalAlpha = 0.34;
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width * 3.2 * scaleFactor;
    } else {
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width * scaleFactor;
    }

    ctx.beginPath();
    const pts = stroke.points;
    const x0 = pts[0][0] * width;
    const y0 = pts[0][1] * height;

    if (pts.length === 1) {
      ctx.arc(x0, y0, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fillStyle = stroke.tool === 'eraser' ? 'rgba(0,0,0,1)' : stroke.color;
      ctx.fill();
      ctx.restore();
      continue;
    }

    ctx.moveTo(x0, y0);
    for (let i = 1; i < pts.length - 1; i += 1) {
      const xc = ((pts[i][0] + pts[i + 1][0]) / 2) * width;
      const yc = ((pts[i][1] + pts[i + 1][1]) / 2) * height;
      ctx.quadraticCurveTo(pts[i][0] * width, pts[i][1] * height, xc, yc);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0] * width, last[1] * height);
    ctx.stroke();
    ctx.restore();
  }
}
