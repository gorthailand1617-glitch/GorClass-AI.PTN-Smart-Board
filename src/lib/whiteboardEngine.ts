import type { CanvasPage, WhiteboardBackground, WhiteboardStroke } from '../types';
import { getTextFontStack, isDarkHexColor, sanitizeHexColor } from './canvasHelpers';
import {
  STEM_ELEMENT_CATALOG,
  computeConnectorGeometry,
  sanitizeConnectors,
} from './connectorEngine';
import { isSafeMediaImageSrc } from './mediaParser';

function wrapCanvasTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxLineW: number
): string[] {
  const segmenter =
    typeof Intl !== 'undefined' && 'Segmenter' in Intl
      ? new Intl.Segmenter('th', { granularity: 'grapheme' })
      : null;
  const wrappedLines: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (!paragraph) {
      wrappedLines.push('');
      continue;
    }
    const graphemes = segmenter
      ? Array.from(segmenter.segment(paragraph), (seg) => seg.segment)
      : Array.from(paragraph);
    let current = '';
    for (const ch of graphemes) {
      const candidate = current + ch;
      if (current && ctx.measureText(candidate).width > maxLineW) {
        wrappedLines.push(current);
        current = ch;
      } else {
        current = candidate;
      }
    }
    if (current) wrappedLines.push(current);
  }
  return wrappedLines;
}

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

export function upsertStroke(
  strokes: WhiteboardStroke[],
  next: WhiteboardStroke,
): WhiteboardStroke[] {
  const idx = strokes.findIndex((s) => s.id === next.id);
  if (idx === -1) return [...strokes, next];
  const copy = strokes.slice();
  copy[idx] = next;
  return copy;
}

/**
 * Computes a smoothed pen width multiplier [0.45..1.65] inversely proportional to pointer speed.
 */
export function computeVelocityWidthFactor(
  distNorm: number,
  dtMs: number,
  prevFactor = 1,
): number {
  const safeDt = Math.max(4, Math.min(250, Number.isFinite(dtMs) ? dtMs : 16));
  const safeDist = Math.max(0, Number.isFinite(distNorm) ? distNorm : 0);
  const velocity = (safeDist / safeDt) * 16; // normalized units per 60fps frame
  const rawFactor = 1.45 - Math.min(1.0, velocity * 18);
  const clamped = Math.max(0.45, Math.min(1.65, rawFactor));
  const smoothed = prevFactor * 0.65 + clamped * 0.35;
  return Math.round(smoothed * 100) / 100;
}

function drawBackgroundTemplate(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  background: WhiteboardBackground,
  customColor?: string,
  camera?: { tx: number; ty: number; scale: number },
): void {
  const safeColor = sanitizeHexColor(customColor);
  const isDark = safeColor ? isDarkHexColor(safeColor) : background === 'dark';
  ctx.fillStyle = safeColor ?? (background === 'dark' ? '#090D16' : '#f8fafc');
  ctx.fillRect(0, 0, width, height);

  if (background === 'dark' || background === 'light') return;

  ctx.save();
  if (camera) {
    ctx.translate(camera.tx, camera.ty);
    ctx.scale(camera.scale, camera.scale);
  }
  const minX = camera ? -camera.tx / Math.max(0.1, camera.scale) : 0;
  const minY = camera ? -camera.ty / Math.max(0.1, camera.scale) : 0;
  const maxX = camera ? (width - camera.tx) / Math.max(0.1, camera.scale) : width;
  const maxY = camera ? (height - camera.ty) / Math.max(0.1, camera.scale) : height;
  const lineCol = isDark ? 'rgba(226, 232, 240, 0.22)' : 'rgba(100, 116, 139, 0.28)';
  const dotCol = isDark ? 'rgba(226, 232, 240, 0.34)' : 'rgba(100, 116, 139, 0.45)';
  const accentCol = isDark ? 'rgba(56, 189, 248, 0.65)' : 'rgba(14, 165, 233, 0.45)';
  const labelCol = isDark ? '#e2e8f0' : '#1e293b';

  if (background === 'grid') {
    ctx.strokeStyle = lineCol;
    ctx.lineWidth = 1;
    const step = Math.max(24, Math.round(width / 24));
    const startX = Math.floor(minX / step) * step;
    const startY = Math.floor(minY / step) * step;
    for (let x = startX; x <= maxX; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, minY);
      ctx.lineTo(x, maxY);
      ctx.stroke();
    }
    for (let y = startY; y <= maxY; y += step) {
      ctx.beginPath();
      ctx.moveTo(minX, y);
      ctx.lineTo(maxX, y);
      ctx.stroke();
    }
  } else if (background === 'lined') {
    ctx.strokeStyle = lineCol;
    ctx.lineWidth = 1;
    const stepY = Math.max(26, Math.round(height / 14));
    const startY = Math.floor(minY / stepY) * stepY;
    for (let y = startY; y <= maxY; y += stepY) {
      ctx.beginPath();
      ctx.moveTo(minX, y);
      ctx.lineTo(maxX, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.45)';
    ctx.beginPath();
    ctx.moveTo(width * 0.08, minY);
    ctx.lineTo(width * 0.08, maxY);
    ctx.stroke();
  } else if (background === 'dots') {
    ctx.fillStyle = dotCol;
    const step = Math.max(24, Math.round(width / 28));
    const startX = Math.floor(minX / step) * step;
    const startY = Math.floor(minY / step) * step;
    for (let x = startX; x <= maxX; x += step) {
      for (let y = startY; y <= maxY; y += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (background === 'venn') {
    const r = Math.min(width, height) * 0.34;
    ctx.lineWidth = 3;
    ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.78)' : 'rgba(14, 165, 233, 0.65)';
    ctx.fillStyle = isDark ? 'rgba(56, 189, 248, 0.14)' : 'rgba(14, 165, 233, 0.08)';
    ctx.beginPath();
    ctx.arc(width * 0.38, height * 0.52, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = isDark ? 'rgba(129, 140, 248, 0.78)' : 'rgba(99, 102, 241, 0.65)';
    ctx.fillStyle = isDark ? 'rgba(129, 140, 248, 0.14)' : 'rgba(99, 102, 241, 0.08)';
    ctx.beginPath();
    ctx.arc(width * 0.62, height * 0.52, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = labelCol;
    ctx.font = `bold ${Math.max(14, Math.round(width * 0.02))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('หัวข้อ A', width * 0.28, height * 0.14);
    ctx.fillText('จุดร่วม', width * 0.5, height * 0.14);
    ctx.fillText('หัวข้อ B', width * 0.72, height * 0.14);
  } else if (background === 'tchart') {
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(width * 0.06, height * 0.16);
    ctx.lineTo(width * 0.94, height * 0.16);
    ctx.moveTo(width * 0.5, height * 0.08);
    ctx.lineTo(width * 0.5, height * 0.94);
    ctx.stroke();

    ctx.fillStyle = labelCol;
    ctx.font = `bold ${Math.max(15, Math.round(width * 0.022))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('ด้านที่ 1 / ข้อดี', width * 0.28, height * 0.12);
    ctx.fillText('ด้านที่ 2 / ข้อสังเกต', width * 0.72, height * 0.12);
  } else if (background === 'kwl') {
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(width * 0.04, height * 0.16);
    ctx.lineTo(width * 0.96, height * 0.16);
    ctx.moveTo(width * 0.34, height * 0.08);
    ctx.lineTo(width * 0.34, height * 0.94);
    ctx.moveTo(width * 0.66, height * 0.08);
    ctx.lineTo(width * 0.66, height * 0.94);
    ctx.stroke();

    ctx.fillStyle = labelCol;
    ctx.font = `bold ${Math.max(14, Math.round(width * 0.019))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('K — รู้อะไรแล้วบ้าง', width * 0.19, height * 0.12);
    ctx.fillText('W — อยากรู้อะไร', width * 0.5, height * 0.12);
    ctx.fillText('L — ได้เรียนรู้อะไร', width * 0.81, height * 0.12);
  } else if (background === 'swot') {
    const padX = width * 0.04;
    const padY = height * 0.06;
    const gap = Math.max(10, Math.round(width * 0.012));
    const cellW = (width - padX * 2 - gap) / 2;
    const cellH = (height - padY * 2 - gap) / 2;
    const quads = [
      { x: padX, y: padY, title: 'S — จุดแข็ง (Strengths)', hint: 'สิ่งที่ทำได้ดี / ข้อได้เปรียบ', tint: isDark ? 'rgba(16, 185, 129, 0.14)' : 'rgba(16, 185, 129, 0.10)', stroke: '#10b981' },
      { x: padX + cellW + gap, y: padY, title: 'W — จุดอ่อน (Weaknesses)', hint: 'จุดที่ควรปรับปรุง / ข้อจำกัด', tint: isDark ? 'rgba(244, 63, 94, 0.14)' : 'rgba(244, 63, 94, 0.09)', stroke: '#f43f5e' },
      { x: padX, y: padY + cellH + gap, title: 'O — โอกาส (Opportunities)', hint: 'ปัจจัยภายนอกที่เอื้อประโยชน์', tint: isDark ? 'rgba(14, 165, 233, 0.14)' : 'rgba(14, 165, 233, 0.10)', stroke: '#0ea5e9' },
      { x: padX + cellW + gap, y: padY + cellH + gap, title: 'T — อุปสรรค (Threats)', hint: 'ความเสี่ยง / อุปสรรคภายนอก', tint: isDark ? 'rgba(245, 158, 11, 0.14)' : 'rgba(245, 158, 11, 0.10)', stroke: '#f59e0b' },
    ];
    for (const q of quads) {
      ctx.fillStyle = q.tint;
      ctx.strokeStyle = q.stroke;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(q.x, q.y, cellW, cellH, 16);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = q.stroke;
      ctx.font = `bold ${Math.max(14, Math.round(width * 0.017))}px sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(q.title, q.x + 16, q.y + 30);

      ctx.fillStyle = isDark ? 'rgba(226, 232, 240, 0.65)' : 'rgba(51, 65, 85, 0.72)';
      ctx.font = `${Math.max(11, Math.round(width * 0.011))}px sans-serif`;
      ctx.fillText(q.hint, q.x + 16, q.y + 50);
    }
  } else if (background === 'fishbone') {
    const spineY = height * 0.52;
    const spineStartX = width * 0.07;
    const spineEndX = width * 0.76;
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(spineStartX, spineY);
    ctx.lineTo(spineEndX, spineY);
    ctx.stroke();

    // Head box on right
    const headX = width * 0.76;
    const headY = height * 0.36;
    const headW = width * 0.19;
    const headH = height * 0.32;
    ctx.fillStyle = isDark ? 'rgba(56, 189, 248, 0.16)' : 'rgba(14, 165, 233, 0.12)';
    ctx.strokeStyle = isDark ? '#38bdf8' : '#0284c7';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(headX, headY, headW, headH, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = labelCol;
    ctx.font = `bold ${Math.max(13, Math.round(width * 0.016))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('ปัญหา / ผลลัพธ์', headX + headW / 2, spineY - 6);
    ctx.fillText('หลัก (Effect)', headX + headW / 2, spineY + 18);

    const ribs = [
      { bx: width * 0.22, dir: -1, label: 'คน (People)' },
      { bx: width * 0.44, dir: -1, label: 'วิธีการ (Method)' },
      { bx: width * 0.66, dir: -1, label: 'อุปกรณ์/สื่อ (Material)' },
      { bx: width * 0.22, dir: 1, label: 'สภาพแวดล้อม (Env)' },
      { bx: width * 0.44, dir: 1, label: 'เวลา/แผน (Time)' },
      { bx: width * 0.66, dir: 1, label: 'ปัจจัยอื่น (Other)' },
    ];
    ctx.lineWidth = 2.5;
    for (const r of ribs) {
      const tipX = r.bx - width * 0.1;
      const tipY = spineY + r.dir * height * 0.34;
      ctx.strokeStyle = lineCol;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(r.bx, spineY);
      ctx.stroke();

      ctx.fillStyle = labelCol;
      ctx.font = `bold ${Math.max(12, Math.round(width * 0.0135))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(r.label, tipX, tipY + (r.dir < 0 ? -10 : 20));
    }
  } else if (background === 'empathy') {
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(width * 0.05, height * 0.5);
    ctx.lineTo(width * 0.95, height * 0.5);
    ctx.moveTo(width * 0.5, height * 0.07);
    ctx.lineTo(width * 0.5, height * 0.93);
    ctx.stroke();

    const cx = width * 0.5;
    const cy = height * 0.5;
    const cr = Math.min(width, height) * 0.11;
    ctx.fillStyle = safeColor ?? (isDark ? '#0f172a' : '#f8fafc');
    ctx.strokeStyle = isDark ? '#38bdf8' : '#0284c7';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, cr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = labelCol;
    ctx.font = `bold ${Math.max(12, Math.round(width * 0.014))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('ผู้เรียน /', cx, cy - 4);
    ctx.fillText('กลุ่มเป้าหมาย', cx, cy + 16);

    const zones = [
      { x: width * 0.07, y: height * 0.12, title: 'คิดและรู้สึก (Think & Feel)', hint: 'กังวล หรือคาดหวังอะไร?' },
      { x: width * 0.53, y: height * 0.12, title: 'มองเห็น (See)', hint: 'เห็นสิ่งรอบตัวหรือปัญหาอะไร?' },
      { x: width * 0.07, y: height * 0.56, title: 'ได้ยิน (Hear)', hint: 'เพื่อน ครู หรือสังคมพูดว่าอะไร?' },
      { x: width * 0.53, y: height * 0.56, title: 'พูดและทำ (Say & Do)', hint: 'แสดงออกหรือตัดสินใจอย่างไร?' },
    ];
    for (const z of zones) {
      ctx.fillStyle = labelCol;
      ctx.font = `bold ${Math.max(14, Math.round(width * 0.016))}px sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(z.title, z.x, z.y);
      ctx.fillStyle = isDark ? 'rgba(226, 232, 240, 0.65)' : 'rgba(51, 65, 85, 0.72)';
      ctx.font = `${Math.max(11, Math.round(width * 0.011))}px sans-serif`;
      ctx.fillText(z.hint, z.x, z.y + 20);
    }
  } else if (background === 'exit_ticket') {
    const padX = width * 0.04;
    const padY = height * 0.08;
    const gap = Math.max(12, Math.round(width * 0.015));
    const colW = (width - padX * 2 - gap * 2) / 3;
    const colH = height - padY * 1.8;
    const cols = [
      { title: '1. สิ่งที่ได้เรียนรู้วันนี้', hint: 'สรุป 1-2 ประเด็นสำคัญที่เข้าใจ', tint: isDark ? 'rgba(34, 211, 238, 0.12)' : 'rgba(14, 165, 233, 0.08)', stroke: '#06b6d4' },
      { title: '2. สิ่งที่ยังสงสัย / ติดขัด', hint: 'หัวข้อที่อยากให้ครูทบทวนเพิ่ม', tint: isDark ? 'rgba(245, 158, 11, 0.12)' : 'rgba(245, 158, 11, 0.08)', stroke: '#f59e0b' },
      { title: '3. สิ่งที่อยากรู้/ลองใช้ต่อ', hint: 'ไอเดียต่อยอดในคาบหน้า', tint: isDark ? 'rgba(16, 185, 129, 0.12)' : 'rgba(16, 185, 129, 0.08)', stroke: '#10b981' },
    ];
    cols.forEach((c, idx) => {
      const cx = padX + idx * (colW + gap);
      ctx.fillStyle = c.tint;
      ctx.strokeStyle = c.stroke;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cx, padY, colW, colH, 16);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = c.stroke;
      ctx.font = `bold ${Math.max(14, Math.round(width * 0.016))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(c.title, cx + colW / 2, padY + 34);

      ctx.fillStyle = isDark ? 'rgba(226, 232, 240, 0.65)' : 'rgba(51, 65, 85, 0.72)';
      ctx.font = `${Math.max(11, Math.round(width * 0.011))}px sans-serif`;
      ctx.fillText(c.hint, cx + colW / 2, padY + 56);
    });
  } else if (background === 'circle_map') {
    const padX = width * 0.06;
    const padY = height * 0.07;
    ctx.strokeStyle = lineCol;
    ctx.lineWidth = 2;
    ctx.strokeRect(padX, padY, width - padX * 2, height - padY * 2);
    ctx.fillStyle = labelCol;
    ctx.font = `bold ${Math.max(12, Math.round(width * 0.013))}px sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText('Frame of Reference (แหล่งที่มา / มุมมองอ้างอิง)', padX + 14, padY + 24);

    const cx = width * 0.5;
    const cy = height * 0.53;
    const outerR = Math.min(width, height) * 0.36;
    const innerR = outerR * 0.36;
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = isDark ? 'rgba(34, 211, 238, 0.14)' : 'rgba(14, 165, 233, 0.10)';
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = labelCol;
    ctx.textAlign = 'center';
    ctx.fillText('หัวข้อ / มโนทัศน์', cx, cy + 4);
    ctx.font = `${Math.max(11, Math.round(width * 0.011))}px sans-serif`;
    ctx.fillText('Circle Map — นิยามในบริบท / ระดมสมองรอบวง', cx, cy - outerR + 24);
  } else if (background === 'bubble_map') {
    const cx = width * 0.5;
    const cy = height * 0.52;
    const centerR = Math.min(width, height) * 0.125;
    const satR = Math.min(width, height) * 0.095;
    const dist = Math.min(width, height) * 0.31;
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI) / 3 - Math.PI / 6;
      const sx = cx + Math.cos(ang) * dist * 1.2;
      const sy = cy + Math.sin(ang) * dist * 0.92;
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(sx, sy);
      ctx.stroke();

      ctx.fillStyle = safeColor ?? (isDark ? '#0f172a' : '#f8fafc');
      ctx.strokeStyle = accentCol;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(sx, sy, satR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = isDark ? 'rgba(56, 189, 248, 0.22)' : 'rgba(14, 165, 233, 0.16)';
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, centerR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = labelCol;
    ctx.font = `bold ${Math.max(13, Math.round(width * 0.015))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('สิ่งที่บรรยาย', cx, cy + 5);
    ctx.fillText('Bubble Map — บรรยายคุณลักษณะ (Adjectives)', cx, height * 0.07);
  } else if (background === 'double_bubble') {
    const leftX = width * 0.28;
    const rightX = width * 0.72;
    const cy = height * 0.53;
    const mainR = Math.min(width, height) * 0.11;
    const subR = Math.min(width, height) * 0.068;
    const sharedYs = [height * 0.28, height * 0.53, height * 0.78];
    const outerLeft = [
      [width * 0.11, height * 0.28],
      [width * 0.09, height * 0.53],
      [width * 0.11, height * 0.78],
    ];
    const outerRight = [
      [width * 0.89, height * 0.28],
      [width * 0.91, height * 0.53],
      [width * 0.89, height * 0.78],
    ];
    ctx.lineWidth = 2;
    for (const sy of sharedYs) {
      ctx.strokeStyle = accentCol;
      ctx.beginPath();
      ctx.moveTo(leftX, cy);
      ctx.lineTo(width * 0.5, sy);
      ctx.lineTo(rightX, cy);
      ctx.stroke();
      ctx.fillStyle = safeColor ?? (isDark ? '#0f172a' : '#f8fafc');
      ctx.beginPath();
      ctx.arc(width * 0.5, sy, subR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    for (const [ox, oy] of outerLeft) {
      ctx.strokeStyle = lineCol;
      ctx.beginPath();
      ctx.moveTo(leftX, cy);
      ctx.lineTo(ox, oy);
      ctx.stroke();
      ctx.fillStyle = safeColor ?? (isDark ? '#0f172a' : '#f8fafc');
      ctx.beginPath();
      ctx.arc(ox, oy, subR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    for (const [ox, oy] of outerRight) {
      ctx.strokeStyle = lineCol;
      ctx.beginPath();
      ctx.moveTo(rightX, cy);
      ctx.lineTo(ox, oy);
      ctx.stroke();
      ctx.fillStyle = safeColor ?? (isDark ? '#0f172a' : '#f8fafc');
      ctx.beginPath();
      ctx.arc(ox, oy, subR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    for (const [bx, txt] of [[leftX, 'หัวข้อ A'], [rightX, 'หัวข้อ B']] as const) {
      ctx.fillStyle = isDark ? 'rgba(167, 139, 250, 0.22)' : 'rgba(139, 92, 246, 0.14)';
      ctx.strokeStyle = accentCol;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(bx, cy, mainR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = labelCol;
      ctx.font = `bold ${Math.max(13, Math.round(width * 0.014))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(txt, bx, cy + 5);
    }
    ctx.fillStyle = labelCol;
    ctx.font = `bold ${Math.max(13, Math.round(width * 0.015))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('Double Bubble Map — เปรียบเทียบความเหมือน (กลาง) และความต่าง (ซ้าย/ขวา)', width * 0.5, height * 0.08);
  } else if (background === 'tree_map') {
    const topX = width * 0.34;
    const topY = height * 0.1;
    const topW = width * 0.32;
    const topH = height * 0.1;
    ctx.fillStyle = isDark ? 'rgba(52, 211, 153, 0.16)' : 'rgba(16, 185, 129, 0.12)';
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(topX, topY, topW, topH, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = labelCol;
    ctx.font = `bold ${Math.max(13, Math.round(width * 0.015))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('Tree Map — หัวข้อหลัก / จัดหมวดหมู่', width * 0.5, topY + topH * 0.62);

    const branchY = height * 0.27;
    const cols = [width * 0.19, width * 0.5, width * 0.81];
    ctx.strokeStyle = accentCol;
    ctx.beginPath();
    ctx.moveTo(width * 0.5, topY + topH);
    ctx.lineTo(width * 0.5, branchY);
    ctx.moveTo(cols[0], branchY);
    ctx.lineTo(cols[2], branchY);
    ctx.stroke();

    cols.forEach((cx, idx) => {
      ctx.strokeStyle = accentCol;
      ctx.beginPath();
      ctx.moveTo(cx, branchY);
      ctx.lineTo(cx, height * 0.34);
      ctx.stroke();
      const boxW = width * 0.24;
      const boxX = cx - boxW / 2;
      ctx.strokeStyle = lineCol;
      ctx.beginPath();
      ctx.roundRect(boxX, height * 0.34, boxW, height * 0.56, 12);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(boxX, height * 0.43);
      ctx.lineTo(boxX + boxW, height * 0.43);
      ctx.stroke();
      ctx.fillStyle = labelCol;
      ctx.font = `bold ${Math.max(12, Math.round(width * 0.013))}px sans-serif`;
      ctx.fillText(`หมวดหมู่ ${idx + 1}`, cx, height * 0.395);
    });
  } else if (background === 'brace_map') {
    ctx.fillStyle = labelCol;
    ctx.font = `bold ${Math.max(13, Math.round(width * 0.015))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('Brace Map — วิเคราะห์ส่วนประกอบ (Part-to-Whole)', width * 0.5, height * 0.08);

    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(width * 0.07, height * 0.4, width * 0.2, height * 0.2, 12);
    ctx.stroke();
    ctx.fillText('วัตถุ / ระบบรวม', width * 0.17, height * 0.51);

    // Big brace
    ctx.beginPath();
    ctx.moveTo(width * 0.34, height * 0.22);
    ctx.quadraticCurveTo(width * 0.29, height * 0.22, width * 0.3, height * 0.5);
    ctx.quadraticCurveTo(width * 0.29, height * 0.78, width * 0.34, height * 0.78);
    ctx.stroke();

    const partYs = [height * 0.24, height * 0.5, height * 0.76];
    partYs.forEach((py, idx) => {
      ctx.strokeStyle = lineCol;
      ctx.beginPath();
      ctx.roundRect(width * 0.37, py - height * 0.07, width * 0.2, height * 0.14, 10);
      ctx.stroke();
      ctx.fillStyle = labelCol;
      ctx.fillText(`ส่วนหลัก ${idx + 1}`, width * 0.47, py + 5);

      ctx.strokeStyle = accentCol;
      ctx.beginPath();
      ctx.moveTo(width * 0.62, py - height * 0.06);
      ctx.quadraticCurveTo(width * 0.59, py, width * 0.62, py + height * 0.06);
      ctx.stroke();

      ctx.strokeStyle = lineCol;
      ctx.beginPath();
      ctx.roundRect(width * 0.65, py - height * 0.06, width * 0.27, height * 0.12, 8);
      ctx.stroke();
    });
  } else if (background === 'flow_map') {
    ctx.fillStyle = labelCol;
    ctx.font = `bold ${Math.max(13, Math.round(width * 0.015))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('Flow Map — ลำดับขั้นตอน / เหตุการณ์ (Sequencing)', width * 0.5, height * 0.09);
    const boxW = width * 0.19;
    const boxH = height * 0.36;
    const topY = height * 0.24;
    for (let i = 0; i < 4; i++) {
      const bx = width * 0.05 + i * width * 0.235;
      ctx.fillStyle = isDark ? 'rgba(96, 165, 250, 0.14)' : 'rgba(59, 130, 246, 0.09)';
      ctx.strokeStyle = accentCol;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(bx, topY, boxW, boxH, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = labelCol;
      ctx.fillText(`ขั้นที่ ${i + 1}`, bx + boxW / 2, topY + 28);

      // Sub-step box below
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(bx + 10, topY + boxH + height * 0.06, boxW - 20, height * 0.22, 10);
      ctx.stroke();

      if (i < 3) {
        ctx.strokeStyle = accentCol;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(bx + boxW + 4, topY + boxH / 2);
        ctx.lineTo(bx + width * 0.235 - 6, topY + boxH / 2);
        ctx.stroke();
      }
    }
  } else if (background === 'multi_flow') {
    ctx.fillStyle = labelCol;
    ctx.font = `bold ${Math.max(13, Math.round(width * 0.015))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('Multi-Flow Map — วิเคราะห์สาเหตุ (ซ้าย) และผลลัพธ์ (ขวา)', width * 0.5, height * 0.08);
    const evX = width * 0.39;
    const evY = height * 0.32;
    const evW = width * 0.22;
    const evH = height * 0.38;
    ctx.fillStyle = isDark ? 'rgba(244, 114, 182, 0.16)' : 'rgba(236, 72, 153, 0.10)';
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(evX, evY, evW, evH, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = labelCol;
    ctx.fillText('เหตุการณ์สำคัญ', width * 0.5, height * 0.52);

    const rowYs = [height * 0.18, height * 0.42, height * 0.66];
    rowYs.forEach((ry, idx) => {
      // Cause left
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(width * 0.05, ry, width * 0.24, height * 0.18, 10);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(width * 0.29, ry + height * 0.09);
      ctx.lineTo(evX, height * 0.51);
      ctx.stroke();
      ctx.fillStyle = labelCol;
      ctx.fillText(`สาเหตุ ${idx + 1}`, width * 0.17, ry + 26);

      // Effect right
      ctx.strokeStyle = '#fb923c';
      ctx.beginPath();
      ctx.roundRect(width * 0.71, ry, width * 0.24, height * 0.18, 10);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(evX + evW, height * 0.51);
      ctx.lineTo(width * 0.71, ry + height * 0.09);
      ctx.stroke();
      ctx.fillText(`ผลที่ตามมา ${idx + 1}`, width * 0.83, ry + 26);
    });
  } else if (background === 'bridge_map') {
    ctx.fillStyle = labelCol;
    ctx.font = `bold ${Math.max(13, Math.round(width * 0.015))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('Bridge Map — เชื่อมโยงความสัมพันธ์แบบอุปมา (Relating Factor)', width * 0.5, height * 0.09);
    const pairs = [width * 0.2, width * 0.5, width * 0.8];
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 3;
    pairs.forEach((px, idx) => {
      ctx.beginPath();
      ctx.moveTo(px - width * 0.09, height * 0.52);
      ctx.lineTo(px + width * 0.09, height * 0.52);
      ctx.stroke();
      ctx.strokeStyle = lineCol;
      ctx.strokeRect(px - width * 0.09, height * 0.28, width * 0.18, height * 0.16);
      ctx.strokeRect(px - width * 0.09, height * 0.6, width * 0.18, height * 0.16);
      ctx.strokeStyle = accentCol;
      if (idx < 2) {
        ctx.fillStyle = accentCol;
        ctx.font = `bold ${Math.max(16, Math.round(width * 0.02))}px sans-serif`;
        ctx.fillText('as', px + width * 0.15, height * 0.53);
      }
    });
    ctx.fillStyle = labelCol;
    ctx.font = `bold ${Math.max(12, Math.round(width * 0.013))}px sans-serif`;
    ctx.fillText('ความสัมพันธ์ (Relating Factor): ........................', width * 0.22, height * 0.86);
  } else if (background === 'six_hats') {
    const padX = width * 0.04;
    const padY = height * 0.07;
    const gap = Math.max(10, Math.round(width * 0.012));
    const colW = (width - padX * 2 - gap * 2) / 3;
    const rowH = (height - padY * 2 - gap) / 2;
    const hats = [
      { title: 'หมวกขาว — ข้อมูล/ข้อเท็จจริง', hint: 'เรารู้อะไร? มีหลักฐานอะไร?', stroke: '#e2e8f0', tint: isDark ? 'rgba(226, 232, 240, 0.12)' : 'rgba(148, 163, 184, 0.14)' },
      { title: 'หมวกแดง — ความรู้สึก/สัญชาตญาณ', hint: 'ชอบ/ไม่ชอบ รู้สึกอย่างไร?', stroke: '#f43f5e', tint: 'rgba(244, 63, 94, 0.13)' },
      { title: 'หมวกดำ — ข้อควรระวัง/จุดเสี่ยง', hint: 'มีข้อเสียหรือความเสี่ยงอะไร?', stroke: '#64748b', tint: isDark ? 'rgba(51, 65, 85, 0.35)' : 'rgba(51, 65, 85, 0.14)' },
      { title: 'หมวกเหลือง — ข้อดี/คุณค่า', hint: 'เกิดประโยชน์และโอกาสอะไร?', stroke: '#eab308', tint: 'rgba(234, 179, 8, 0.13)' },
      { title: 'หมวกเขียว — ความคิดสร้างสรรค์', hint: 'มีทางเลือกใหม่ๆ อะไรอีก?', stroke: '#22c55e', tint: 'rgba(34, 197, 94, 0.13)' },
      { title: 'หมวกฟ้า — สรุป/บริหารจัดการ', hint: 'ข้อสรุปและขั้นต่อไปคืออะไร?', stroke: '#38bdf8', tint: 'rgba(56, 189, 248, 0.13)' },
    ];
    hats.forEach((h, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const hx = padX + col * (colW + gap);
      const hy = padY + row * (rowH + gap);
      ctx.fillStyle = h.tint;
      ctx.strokeStyle = h.stroke;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(hx, hy, colW, rowH, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = h.stroke;
      ctx.font = `bold ${Math.max(12, Math.round(width * 0.0135))}px sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(h.title, hx + 14, hy + 28);
      ctx.fillStyle = isDark ? 'rgba(226, 232, 240, 0.68)' : 'rgba(51, 65, 85, 0.78)';
      ctx.font = `${Math.max(10, Math.round(width * 0.01))}px sans-serif`;
      ctx.fillText(h.hint, hx + 14, hy + 48);
    });
  } else if (background === 'pmi') {
    const padX = width * 0.04;
    const padY = height * 0.08;
    const gap = Math.max(12, Math.round(width * 0.015));
    const colW = (width - padX * 2 - gap * 2) / 3;
    const colH = height - padY * 1.8;
    const cols = [
      { title: 'P — Plus (ข้อดี / จุดเด่น)', tint: 'rgba(16, 185, 129, 0.12)', stroke: '#10b981' },
      { title: 'M — Minus (ข้อเสีย / ข้อจำกัด)', tint: 'rgba(244, 63, 94, 0.12)', stroke: '#f43f5e' },
      { title: 'I — Interesting (ประเด็นน่าสนใจ)', tint: 'rgba(245, 158, 11, 0.12)', stroke: '#f59e0b' },
    ];
    cols.forEach((c, idx) => {
      const cx = padX + idx * (colW + gap);
      ctx.fillStyle = c.tint;
      ctx.strokeStyle = c.stroke;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(cx, padY, colW, colH, 16);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = c.stroke;
      ctx.font = `bold ${Math.max(13, Math.round(width * 0.015))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(c.title, cx + colW / 2, padY + 34);
    });
  } else if (background === 'frayer') {
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(width * 0.05, height * 0.5);
    ctx.lineTo(width * 0.95, height * 0.5);
    ctx.moveTo(width * 0.5, height * 0.07);
    ctx.lineTo(width * 0.5, height * 0.93);
    ctx.stroke();

    const rw = width * 0.22;
    const rh = height * 0.16;
    ctx.fillStyle = safeColor ?? (isDark ? '#0f172a' : '#f8fafc');
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(width * 0.5 - rw / 2, height * 0.5 - rh / 2, rw, rh, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = labelCol;
    ctx.font = `bold ${Math.max(13, Math.round(width * 0.014))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('คำศัพท์ / มโนทัศน์', width * 0.5, height * 0.5 + 5);

    const labels = [
      { x: width * 0.07, y: height * 0.12, t: '1. นิยาม / ความหมาย (Definition)' },
      { x: width * 0.53, y: height * 0.12, t: '2. ลักษณะสำคัญ (Characteristics)' },
      { x: width * 0.07, y: height * 0.56, t: '3. ตัวอย่าง (Examples)' },
      { x: width * 0.53, y: height * 0.56, t: '4. ไม่ใช่ตัวอย่าง (Non-Examples)' },
    ];
    ctx.textAlign = 'left';
    for (const l of labels) {
      ctx.fillText(l.t, l.x, l.y);
    }
  } else if (background === 'story_map') {
    const padX = width * 0.04;
    const gap = Math.max(10, Math.round(width * 0.012));
    const topW = (width - padX * 2 - gap) / 2;
    const botW = (width - padX * 2 - gap * 2) / 3;
    const boxes = [
      { x: padX, y: height * 0.07, w: topW, h: height * 0.36, t: 'ตัวละคร & ฉาก (Characters & Setting)', s: '#38bdf8' },
      { x: padX + topW + gap, y: height * 0.07, w: topW, h: height * 0.36, t: 'ปมปัญหา (Problem / Conflict)', s: '#f43f5e' },
      { x: padX, y: height * 0.48, w: botW, h: height * 0.44, t: 'จุดเริ่มต้น (Beginning)', s: '#22c55e' },
      { x: padX + botW + gap, y: height * 0.48, w: botW, h: height * 0.44, t: 'จุดพีค / เหตุการณ์สำคัญ (Climax)', s: '#f59e0b' },
      { x: padX + (botW + gap) * 2, y: height * 0.48, w: botW, h: height * 0.44, t: 'จุดจบ & ข้อคิด (Resolution)', s: '#a78bfa' },
    ];
    for (const b of boxes) {
      ctx.strokeStyle = b.s;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 14);
      ctx.stroke();
      ctx.fillStyle = b.s;
      ctx.font = `bold ${Math.max(12, Math.round(width * 0.0135))}px sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(b.t, b.x + 14, b.y + 28);
    }
  }

  ctx.restore();
}

function parseFillColorRgba(hex: string): [number, number, number, number] {
  const clean = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      Number.parseInt(clean.slice(1, 3), 16),
      Number.parseInt(clean.slice(3, 5), 16),
      Number.parseInt(clean.slice(5, 7), 16),
      255,
    ];
  }
  if (/^#[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      Number.parseInt(clean[1] + clean[1], 16),
      Number.parseInt(clean[2] + clean[2], 16),
      Number.parseInt(clean[3] + clean[3], 16),
      255,
    ];
  }
  return [34, 211, 238, 255];
}

/**
 * Fast bounded scanline flood fill operating on physical canvas device pixels.
 */
export function floodFillCanvas(
  ctx: CanvasRenderingContext2D,
  cssWidth: number,
  cssHeight: number,
  nx: number,
  ny: number,
  fillHex: string,
): void {
  if (typeof ctx.getImageData !== 'function' || typeof ctx.putImageData !== 'function') return;
  const pxW = ctx.canvas?.width && ctx.canvas.width > 0 ? ctx.canvas.width : cssWidth;
  const pxH = ctx.canvas?.height && ctx.canvas.height > 0 ? ctx.canvas.height : cssHeight;
  if (pxW <= 0 || pxH <= 0 || pxW * pxH > 6_000_000) return;

  const sx = Math.max(0, Math.min(pxW - 1, Math.round(nx * pxW)));
  const sy = Math.max(0, Math.min(pxH - 1, Math.round(ny * pxH)));

  let imgData: ImageData;
  try {
    imgData = ctx.getImageData(0, 0, pxW, pxH);
  } catch {
    return;
  }

  const data = imgData.data;
  const startOffset = (sy * pxW + sx) * 4;
  const tr = data[startOffset];
  const tg = data[startOffset + 1];
  const tb = data[startOffset + 2];
  const ta = data[startOffset + 3];
  const [fr, fg, fb, fa] = parseFillColorRgba(fillHex);

  if (
    Math.abs(tr - fr) <= 6 &&
    Math.abs(tg - fg) <= 6 &&
    Math.abs(tb - fb) <= 6 &&
    ta >= 245
  ) {
    return;
  }

  const seedIsTransparent = ta < 16;
  const matches = (pixelIndex: number): boolean => {
    const o = pixelIndex * 4;
    if (seedIsTransparent) {
      return data[o + 3] < 96;
    }
    return (
      Math.abs(data[o] - tr) <= 36 &&
      Math.abs(data[o + 1] - tg) <= 36 &&
      Math.abs(data[o + 2] - tb) <= 36 &&
      Math.abs(data[o + 3] - ta) <= 48
    );
  };

  const visited = new Uint8Array(pxW * pxH);
  const stack: number[] = [sx, sy];

  while (stack.length > 0) {
    const cy = stack.pop()!;
    const cx = stack.pop()!;
    const rowBase = cy * pxW;
    if (visited[rowBase + cx] || !matches(rowBase + cx)) continue;

    let lx = cx;
    while (lx > 0 && !visited[rowBase + lx - 1] && matches(rowBase + lx - 1)) {
      lx -= 1;
    }
    let rx = cx;
    while (rx < pxW - 1 && !visited[rowBase + rx + 1] && matches(rowBase + rx + 1)) {
      rx += 1;
    }

    for (let x = lx; x <= rx; x += 1) {
      const pIdx = rowBase + x;
      visited[pIdx] = 1;
      const o = pIdx * 4;
      data[o] = fr;
      data[o + 1] = fg;
      data[o + 2] = fb;
      data[o + 3] = fa;
    }

    for (const nyRow of [cy - 1, cy + 1]) {
      if (nyRow < 0 || nyRow >= pxH) continue;
      const nBase = nyRow * pxW;
      let inSpan = false;
      for (let x = lx; x <= rx; x += 1) {
        const idx = nBase + x;
        const ok = !visited[idx] && matches(idx);
        if (ok && !inSpan) {
          stack.push(x, nyRow);
          inSpan = true;
        } else if (!ok) {
          inSpan = false;
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

export function renderWhiteboardCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  strokes: WhiteboardStroke[],
  background: WhiteboardBackground,
  transparentOverlay = false,
  customBgColor?: string,
  camera?: { tx: number; ty: number; scale: number },
  strokeScaleFactor?: number,
): void {
  ctx.clearRect(0, 0, width, height);

  if (!transparentOverlay) {
    drawBackgroundTemplate(ctx, width, height, background, customBgColor, camera);
  }

  ctx.save();
  if (camera) {
    ctx.translate(camera.tx, camera.ty);
    ctx.scale(camera.scale, camera.scale);
  }

  for (const stroke of strokes) {
    if (!stroke.points.length) continue;
    if (stroke.tool === 'fill') {
      const [nx, ny] = stroke.points[0];
      floodFillCanvas(ctx, width, height, nx, ny, stroke.color);
      continue;
    }

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const scaleFactor = strokeScaleFactor ?? Math.max(0.6, width / 960);
    if (stroke.tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = stroke.width * 2.4 * scaleFactor;
    } else if (stroke.tool === 'highlighter') {
      ctx.globalAlpha = 0.34;
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width * 3.2 * scaleFactor;
    } else if (stroke.tool === 'brush') {
      ctx.globalAlpha = 0.72;
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width * 2.6 * scaleFactor;
      ctx.shadowColor = stroke.color;
      ctx.shadowBlur = stroke.width * 0.9 * scaleFactor;
    } else {
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width * scaleFactor;
    }

    const pts = stroke.points;
    const x0 = pts[0][0] * width;
    const y0 = pts[0][1] * height;
    const last = pts[pts.length - 1];
    const x1 = last[0] * width;
    const y1 = last[1] * height;

    if (stroke.tool === 'line' || stroke.tool === 'arrow') {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();

      if (stroke.tool === 'arrow') {
        const angle = Math.atan2(y1 - y0, x1 - x0);
        const headLen = Math.max(10, ctx.lineWidth * 3.2);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(
          x1 - headLen * Math.cos(angle - Math.PI / 6),
          y1 - headLen * Math.sin(angle - Math.PI / 6),
        );
        ctx.moveTo(x1, y1);
        ctx.lineTo(
          x1 - headLen * Math.cos(angle + Math.PI / 6),
          y1 - headLen * Math.sin(angle + Math.PI / 6),
        );
        ctx.stroke();
      }
      ctx.restore();
      continue;
    }

    if (stroke.tool === 'rect') {
      ctx.beginPath();
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      ctx.restore();
      continue;
    }

    if (stroke.tool === 'circle') {
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      const rx = Math.abs(x1 - x0) / 2;
      const ry = Math.abs(y1 - y0) / 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      continue;
    }

    ctx.beginPath();
    if (pts.length === 1) {
      ctx.arc(x0, y0, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fillStyle = stroke.tool === 'eraser' ? 'rgba(0,0,0,1)' : stroke.color;
      ctx.fill();
      ctx.restore();
      continue;
    }

    if (
      stroke.tool === 'pen' &&
      Array.isArray(stroke.widths) &&
      stroke.widths.length === pts.length &&
      pts.length >= 2
    ) {
      const baseW = stroke.width * scaleFactor;
      for (let i = 0; i < pts.length - 1; i += 1) {
        const rawWf = stroke.widths[i + 1];
        const wf =
          typeof rawWf === 'number' && Number.isFinite(rawWf)
            ? Math.max(0.3, Math.min(2.0, rawWf))
            : 1;
        ctx.beginPath();
        ctx.lineWidth = Math.max(0.8, baseW * wf);
        ctx.moveTo(pts[i][0] * width, pts[i][1] * height);
        ctx.lineTo(pts[i + 1][0] * width, pts[i + 1][1] * height);
        ctx.stroke();
      }
      ctx.restore();
      continue;
    }

    ctx.moveTo(x0, y0);
    for (let i = 1; i < pts.length - 1; i += 1) {
      const xc = ((pts[i][0] + pts[i + 1][0]) / 2) * width;
      const yc = ((pts[i][1] + pts[i + 1][1]) / 2) * height;
      ctx.quadraticCurveTo(pts[i][0] * width, pts[i][1] * height, xc, yc);
    }
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

export interface ExportCanvasDeps {
  createCanvas?: (width: number, height: number) => HTMLCanvasElement;
  loadImage?: (src: string) => Promise<CanvasImageSource>;
}

export async function renderBoardPageForExport(
  ctx: CanvasRenderingContext2D,
  page: CanvasPage,
  width = 1600,
  height = 900,
  deps?: ExportCanvasDeps,
): Promise<void> {
  const createCanvas =
    deps?.createCanvas ??
    ((w: number, h: number) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    });
  const loadImage =
    deps?.loadImage ??
    ((src: string) =>
      new Promise<CanvasImageSource>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('load fail'));
        el.src = src;
      }));
  const pageScaleFactor = Math.max(0.6, width / 960);

  const drawItemStrokesOverlay = (
    strokes: WhiteboardStroke[],
    ix: number,
    iy: number,
    iw: number,
    ih: number,
  ) => {
    if (!Array.isArray(strokes) || strokes.length === 0) return;
    const offW = Math.max(1, Math.round(iw));
    const offH = Math.max(1, Math.round(ih));
    const offCanvas = createCanvas(offW, offH);
    if (!offCanvas.width) offCanvas.width = offW;
    if (!offCanvas.height) offCanvas.height = offH;
    const offCtx = offCanvas.getContext('2d');
    if (!offCtx) return;
    renderWhiteboardCanvas(
      offCtx,
      offCanvas.width,
      offCanvas.height,
      strokes,
      page.background,
      true,
      undefined,
      undefined,
      pageScaleFactor,
    );
    ctx.drawImage(offCanvas, ix, iy, iw, ih);
  };

  drawBackgroundTemplate(ctx, width, height, page.background, page.backgroundColor);

  if (page.backgroundImage && isSafeMediaImageSrc(page.backgroundImage)) {
    try {
      const bgImg = await loadImage(page.backgroundImage);
      const rawW = (bgImg as { width?: unknown }).width;
      const rawH = (bgImg as { height?: unknown }).height;
      const iw = Math.max(1, typeof rawW === 'number' && Number.isFinite(rawW) ? rawW : 1);
      const ih = Math.max(1, typeof rawH === 'number' && Number.isFinite(rawH) ? rawH : 1);
      const fit = page.backgroundFit === 'contain' ? 'contain' : 'cover';
      const scale = fit === 'contain' ? Math.min(width / iw, height / ih) : Math.max(width / iw, height / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      const dx = (width - dw) / 2;
      const dy = (height - dh) / 2;
      ctx.drawImage(bgImg, dx, dy, dw, dh);
    } catch {
      // Fall back silently to base template/color if image fails to load
    }
  }

  const sortedItems = [...page.items].sort((a, b) => a.zIndex - b.zIndex);
  for (const item of sortedItems) {
    const ix = item.x * width;
    const iy = item.y * height;
    const iw = item.w * width;
    const ih = item.h * height;

    if (
      (item.data.kind === 'image' || item.data.kind === 'pdf_slide') &&
      isSafeMediaImageSrc(item.data.url)
    ) {
      try {
        const img = await loadImage(item.data.url);
        ctx.drawImage(img, ix, iy, iw, ih);
      } catch {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(ix, iy, iw, ih);
      }
      if (Array.isArray(item.data.annotations) && item.data.annotations.length > 0) {
        drawItemStrokesOverlay(item.data.annotations, ix, iy, iw, ih);
      }
    } else if (item.data.kind === 'note') {
      ctx.fillStyle = 'rgba(30, 41, 59, 0.92)';
      ctx.fillRect(ix, iy, iw, ih);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.5)';
      ctx.lineWidth = 2;
      ctx.strokeRect(ix, iy, iw, ih);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText(item.data.data.title, ix + 18, iy + 36, iw - 36);
      ctx.font = '18px sans-serif';
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(item.data.data.text, ix + 18, iy + 72, iw - 36);
    } else if (item.data.kind === 'text') {
      const t = item.data.data;
      ctx.save();
      const radius = 12 * (width / 1280);
      if (t.bgStyle !== 'none') {
        ctx.fillStyle =
          t.bgStyle === 'light'
            ? 'rgba(248, 250, 252, 0.92)'
            : t.bgStyle === 'tinted'
              ? 'rgba(34, 211, 238, 0.18)'
              : 'rgba(15, 23, 42, 0.84)';
        ctx.strokeStyle =
          t.bgStyle === 'light'
            ? 'rgba(148, 163, 184, 0.55)'
            : t.bgStyle === 'tinted'
              ? 'rgba(34, 211, 238, 0.45)'
              : 'rgba(100, 116, 139, 0.45)';
        ctx.lineWidth = Math.max(1, width / 1280);
        ctx.beginPath();
        ctx.roundRect(ix, iy, iw, ih, radius);
        ctx.fill();
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.rect(ix, iy, iw, ih);
      ctx.clip();

      const scale = width / 1280;
      const scaledSize = Math.max(12, Math.round(t.fontSize * scale));
      const pad = Math.round(8 * scale);
      const maxLineW = Math.max(20, iw - pad * 2);
      const lineHeight = scaledSize * 1.25;

      ctx.font = `${t.italic ? 'italic ' : ''}${t.bold ? 'bold ' : ''}${scaledSize}px ${getTextFontStack(t.fontFamily)}`;
      ctx.fillStyle = t.color;
      ctx.textAlign = t.align;
      ctx.textBaseline = 'top';

      const wrappedLines = wrapCanvasTextLines(ctx, t.text, maxLineW);

      const tx =
        t.align === 'center' ? ix + iw / 2 : t.align === 'right' ? ix + iw - pad : ix + pad;
      for (let li = 0; li < wrappedLines.length; li += 1) {
        const ly = iy + pad + li * lineHeight;
        if (ly > iy + ih) break;
        const line = wrappedLines[li];
        ctx.fillText(line, tx, ly);
        if (t.underline && line.length > 0) {
          const lw = Math.min(maxLineW, ctx.measureText(line).width);
          const uy = ly + scaledSize * 1.05;
          const ux0 =
            t.align === 'center' ? tx - lw / 2 : t.align === 'right' ? tx - lw : tx;
          ctx.beginPath();
          ctx.strokeStyle = t.color;
          ctx.lineWidth = Math.max(1, scaledSize * 0.07);
          ctx.moveTo(ux0, uy);
          ctx.lineTo(ux0 + lw, uy);
          ctx.stroke();
        }
      }
      ctx.restore();
    } else if (item.data.kind === 'browser') {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
      ctx.fillRect(ix, iy, iw, ih);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(ix, iy, iw, ih);
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 20px sans-serif';
      const maxBrowserTextW = Math.max(10, iw - 36);
      ctx.fillText(`🌐 ${item.data.data.title ?? ''}`, ix + 18, iy + 36, maxBrowserTextW);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '15px monospace';
      ctx.fillText(item.data.data.url ?? '', ix + 18, iy + 68, maxBrowserTextW);
    } else if (item.data.kind === 'sticky') {
      const s = item.data.data;
      const bgMap: Record<string, string> = {
        yellow: '#fef08a',
        pink: '#fbcfe8',
        mint: '#bbf7d0',
        sky: '#bae6fd',
        lavender: '#ddd6fe',
      };
      ctx.save();
      ctx.fillStyle = bgMap[s.color] ?? '#fef08a';
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.18)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(ix, iy, iw, ih, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 17px sans-serif';
      ctx.textBaseline = 'top';
      const maxStickyW = Math.max(20, iw - 28);
      const stickyLines = wrapCanvasTextLines(ctx, s.text || '', maxStickyW);
      const stickyLineH = 22;
      const maxTextBottom = iy + ih - 32;
      for (let li = 0; li < stickyLines.length; li += 1) {
        const ly = iy + 18 + li * stickyLineH;
        if (ly + stickyLineH > maxTextBottom) break;
        ctx.fillText(stickyLines[li], ix + 14, ly, maxStickyW);
      }

      if (s.authorLabel) {
        ctx.fillStyle = '#475569';
        ctx.font = '12px sans-serif';
        ctx.fillText(s.authorLabel, ix + 14, iy + ih - 24, Math.max(10, maxStickyW - 50));
      }
      if (s.votes > 0) {
        ctx.fillStyle = '#e11d48';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(`♥ ${s.votes}`, ix + iw - 14, iy + ih - 26);
      }
      ctx.restore();
    } else if (item.data.kind === 'element') {
      const el = item.data.data;
      const meta = STEM_ELEMENT_CATALOG.find((m) => m.id === el.elementId);
      const accent = el.accentColor || meta?.defaultAccent || '#22d3ee';
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.5;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.beginPath();
      ctx.roundRect(ix, iy, iw, ih, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.font = 'bold 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(el.label || meta?.label || 'STEM Element', ix + iw / 2, iy + ih / 2, iw - 16);
      ctx.restore();
    } else if (item.data.kind === 'drawing') {
      if (item.data.data.strokes.length > 0) {
        drawItemStrokesOverlay(item.data.data.strokes, ix, iy, iw, ih);
      }
    } else {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(ix, iy, iw, ih);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.strokeRect(ix, iy, iw, ih);
    }
  }

  // Render Smart Connectors on PNG Export
  const itemMap = new Map(page.items.map((it) => [it.id, it]));
  const safeConnectors = sanitizeConnectors(page.connectors, new Set(itemMap.keys()));
  for (const conn of safeConnectors) {
    const fromItem = itemMap.get(conn.fromId);
    const toItem = itemMap.get(conn.toId);
    if (!fromItem || !toItem) continue;
    const geom = computeConnectorGeometry(fromItem, toItem, width, height);
    ctx.save();
    ctx.strokeStyle = conn.color;
    ctx.fillStyle = conn.color;
    ctx.lineWidth = 3;
    if (conn.style === 'dashed') ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(geom.sx, geom.sy);
    ctx.bezierCurveTo(geom.c1x, geom.c1y, geom.c2x, geom.c2y, geom.ex, geom.ey);
    ctx.stroke();
    ctx.setLineDash([]);

    const drawHead = (px: number, py: number, ang: number) => {
      const headLen = 12;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - headLen * Math.cos(ang - Math.PI / 6), py - headLen * Math.sin(ang - Math.PI / 6));
      ctx.lineTo(px - headLen * Math.cos(ang + Math.PI / 6), py - headLen * Math.sin(ang + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    };
    if (conn.arrow === 'end' || conn.arrow === 'both') {
      drawHead(geom.ex, geom.ey, geom.endAngleRad);
    }
    if (conn.arrow === 'both') {
      drawHead(geom.sx, geom.sy, geom.startAngleRad + Math.PI);
    }
    if (conn.label) {
      ctx.font = 'bold 14px sans-serif';
      const tw = ctx.measureText(conn.label).width + 14;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.beginPath();
      ctx.roundRect(geom.mx - tw / 2, geom.my - 12, tw, 24, 8);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(conn.label, geom.mx, geom.my);
    }
    ctx.restore();
  }

  // Render ink strokes on top
  const inkCanvas = createCanvas(width, height);
  if (!inkCanvas.width) inkCanvas.width = width;
  if (!inkCanvas.height) inkCanvas.height = height;
  const inkCtx = inkCanvas.getContext('2d');
  if (inkCtx) {
    renderWhiteboardCanvas(
      inkCtx,
      width,
      height,
      page.strokes,
      page.background,
      true,
      undefined,
      undefined,
      pageScaleFactor,
    );
    ctx.drawImage(inkCanvas, 0, 0);
  }
}

export async function exportBoardPageToPng(
  page: CanvasPage,
  width = 1600,
  height = 900,
): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ไม่สามารถสร้าง Canvas สำหรับส่งออกภาพได้');

  await renderBoardPageForExport(ctx, page, width, height);

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `gorclass-board-${page.title || 'page'}-${new Date().toISOString().slice(0, 10)}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
