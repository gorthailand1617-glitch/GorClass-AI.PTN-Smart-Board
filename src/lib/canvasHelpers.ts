import type {
  BuzzerData,
  CanvasBoardPayload,
  CanvasItem,
  CanvasItemType,
  CanvasPage,
  CommentWallData,
  PollData,
  PresenterCommand,
  SharedResourcePush,
  StageState,
  TextAlign,
  TextBgStyle,
  TextBoxData,
  TextFontFamily,
  WhiteboardBackground,
  WhiteboardTool,
} from '../types';
import { isSafeMediaImageSrc } from './mediaParser';
import { TIMER_PRESETS, createInitialTimerPayload } from './timerEngine';

export function sanitizeHexColor(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed) ? trimmed : undefined;
}

export function isDarkHexColor(hex: string): boolean {
  const clean = sanitizeHexColor(hex);
  if (!clean) return false;
  const raw = clean.slice(1);
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : raw;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum < 145;
}

export function getTextFontStack(family: TextFontFamily): string {
  if (family === 'display') return '"Kanit", "Prompt", ui-sans-serif, system-ui, sans-serif';
  if (family === 'serif') return '"Sarabun", Georgia, Cambria, "Times New Roman", serif';
  if (family === 'mono') return '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  return '"Prompt", "Noto Sans Thai", ui-sans-serif, system-ui, sans-serif';
}

export function sanitizeTextBoxData(raw: Partial<TextBoxData> | null | undefined): TextBoxData {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawFont = src.fontFamily;
  const fontFamily: TextFontFamily =
    rawFont === 'display' || rawFont === 'serif' || rawFont === 'mono' || rawFont === 'sans'
      ? rawFont
      : 'sans';
  const rawAlign = src.align;
  const align: TextAlign =
    rawAlign === 'center' || rawAlign === 'right' || rawAlign === 'left' ? rawAlign : 'left';
  const rawBg = src.bgStyle;
  const bgStyle: TextBgStyle =
    rawBg === 'dark' || rawBg === 'light' || rawBg === 'tinted' || rawBg === 'none'
      ? rawBg
      : 'none';
  const rawColor = typeof src.color === 'string' ? src.color.trim() : '';
  const color = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(rawColor) ? rawColor : '#ffffff';
  const fontSize =
    typeof src.fontSize === 'number' && Number.isFinite(src.fontSize)
      ? Math.max(16, Math.min(96, Math.round(src.fontSize)))
      : 32;

  return {
    text: typeof src.text === 'string' ? src.text.slice(0, 2000) : '',
    fontSize,
    fontFamily,
    color,
    bold: Boolean(src.bold),
    italic: Boolean(src.italic),
    underline: Boolean(src.underline),
    align,
    bgStyle,
  };
}

export function createEmptyCanvasPage(
  index: number,
  background: WhiteboardBackground = 'dark',
): CanvasPage {
  return {
    id: `page-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: `หน้า ${index + 1}`,
    background,
    items: [],
    strokes: [],
    shade: { enabled: false, heightRatio: 0.5 },
  };
}

export function createDefaultCanvasBoard(): CanvasBoardPayload {
  return {
    pages: [createEmptyCanvasPage(0, 'dark')],
    activePageIndex: 0,
    sharedResource: null,
  };
}

export function createCanvasItem(
  type: CanvasItemType,
  overrides: Partial<CanvasItem> = {},
): CanvasItem {
  const id = `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const zIndex = overrides.zIndex ?? 10;

  if (type === 'timer') {
    return {
      id,
      type,
      x: 0.64,
      y: 0.06,
      w: 0.32,
      h: 0.34,
      zIndex,
      data: { kind: 'timer', data: createInitialTimerPayload(TIMER_PRESETS[0], true) },
      ...overrides,
    };
  }

  if (type === 'sound') {
    return {
      id,
      type,
      x: 0.64,
      y: 0.44,
      w: 0.32,
      h: 0.34,
      zIndex,
      data: {
        kind: 'sound',
        data: { thresholdDb: 75, sensitivity: 'normal', label: 'วัดระดับเสียงในห้อง' },
      },
      ...overrides,
    };
  }

  if (type === 'randomizer') {
    return {
      id,
      type,
      x: 0.05,
      y: 0.08,
      w: 0.42,
      h: 0.44,
      zIndex,
      data: {
        kind: 'randomizer',
        data: {
          mode: 'students',
          customOptions: ['กลุ่ม 1', 'กลุ่ม 2', 'กลุ่ม 3', 'กลุ่ม 4'],
          customRoles: [
            'หัวหน้ากลุ่ม',
            'เลขานุการ',
            'ผู้ควบคุมเวลา',
            'ผู้นำเสนอ',
            'ผู้ตรวจสอบความถูกต้อง',
          ],
          selectedText: null,
          spinNonce: 0,
          remainingCount: 0,
          totalCount: 0,
          ttsEnabled: true,
        },
      },
      ...overrides,
    };
  }

  if (type === 'poll') {
    return {
      id,
      type,
      x: 0.06,
      y: 0.12,
      w: 0.46,
      h: 0.56,
      zIndex,
      data: {
        kind: 'poll',
        data: {
          question: 'คำถามโหวตประจำคาบ',
          options: [
            { id: 'A', label: 'ตัวเลือก A' },
            { id: 'B', label: 'ตัวเลือก B' },
            { id: 'C', label: 'ตัวเลือก C' },
          ],
          counts: {},
          total: 0,
          showResults: true,
          correctOptionId: null,
          resetNonce: 0,
        },
      },
      ...overrides,
    };
  }

  if (type === 'comment_wall') {
    return {
      id,
      type,
      x: 0.5,
      y: 0.1,
      w: 0.45,
      h: 0.64,
      zIndex,
      data: {
        kind: 'comment_wall',
        data: {
          prompt: 'ร่วมแสดงความคิดเห็น / ส่งคำตอบสั้นๆ',
          autoApprove: true,
          displayMode: 'wall',
          comments: [],
          resetNonce: 0,
        },
      },
      ...overrides,
    };
  }

  if (type === 'buzzer') {
    return {
      id,
      type,
      x: 0.25,
      y: 0.18,
      w: 0.48,
      h: 0.5,
      zIndex,
      data: {
        kind: 'buzzer',
        data: {
          prompt: 'พร้อมไหม? กดไฟแย่งตอบได้เลย!',
          isOpen: true,
          winners: [],
          resetNonce: 0,
        },
      },
      ...overrides,
    };
  }

  if (type === 'dice') {
    return {
      id,
      type,
      x: 0.7,
      y: 0.55,
      w: 0.25,
      h: 0.3,
      zIndex,
      data: {
        kind: 'dice',
        data: { count: 2, values: [3, 5], rollNonce: 0 },
      },
      ...overrides,
    };
  }

  if (type === 'qr') {
    return {
      id,
      type,
      x: 0.74,
      y: 0.05,
      w: 0.22,
      h: 0.38,
      zIndex,
      data: { kind: 'qr', data: { title: 'สแกนเช็กชื่อเข้าห้อง' } },
      ...overrides,
    };
  }

  if (type === 'note') {
    return {
      id,
      type,
      x: 0.08,
      y: 0.1,
      w: 0.42,
      h: 0.36,
      zIndex,
      data: {
        kind: 'note',
        data: {
          title: 'หัวข้อ / โจทย์สำคัญ',
          text: 'พิมพ์ข้อความหรือสรุปประเด็นที่ต้องการเน้นบนกระดาน...',
          color: 'cyan',
          isRevealed: false,
        },
      },
      ...overrides,
    };
  }

  if (type === 'text') {
    return {
      id,
      type,
      x: 0.28,
      y: 0.3,
      w: 0.34,
      h: 0.16,
      zIndex,
      data: {
        kind: 'text',
        data: sanitizeTextBoxData({ color: '#ffffff' }),
      },
      ...overrides,
    };
  }

  // Media types (`image`, `pdf_slide`, `youtube`, `embed`)
  return {
    id,
    type,
    x: 0.05,
    y: 0.06,
    w: 0.58,
    h: 0.62,
    zIndex,
    data: {
      kind: type,
      mediaType: type,
      title: 'สื่อการสอน',
      url: '',
      annotations: [],
    },
    ...overrides,
  };
}

export interface ActiveStudentActivities {
  polls: Array<{ itemId: string; data: PollData }>;
  commentWalls: Array<{ itemId: string; data: CommentWallData }>;
  buzzers: Array<{ itemId: string; data: BuzzerData }>;
  sharedResource: SharedResourcePush | null;
}

export function extractActiveStudentActivities(board: CanvasBoardPayload): ActiveStudentActivities {
  const page = board.pages[board.activePageIndex];
  if (!page) {
    return {
      polls: [],
      commentWalls: [],
      buzzers: [],
      sharedResource: board.sharedResource ?? null,
    };
  }

  const polls: Array<{ itemId: string; data: PollData }> = [];
  const commentWalls: Array<{ itemId: string; data: CommentWallData }> = [];
  const buzzers: Array<{ itemId: string; data: BuzzerData }> = [];

  for (const item of page.items) {
    if (item.data.kind === 'poll') {
      polls.push({ itemId: item.id, data: item.data.data });
    } else if (item.data.kind === 'comment_wall') {
      commentWalls.push({ itemId: item.id, data: item.data.data });
    } else if (item.data.kind === 'buzzer') {
      buzzers.push({ itemId: item.id, data: item.data.data });
    }
  }

  return {
    polls,
    commentWalls,
    buzzers,
    sharedResource: board.sharedResource ?? null,
  };
}

/**
 * Generates a deterministic public comment identifier without exposing internal student IDs (`sid`).
 */
export function makePublicCommentId(ts: number, no: string, text: string): string {
  let hash = 5381;
  const src = `${no}|${text}`;
  for (let i = 0; i < src.length; i += 1) {
    hash = ((hash << 5) + hash + src.charCodeAt(i)) >>> 0;
  }
  return `cmt-${ts}-${hash.toString(36)}`;
}

/**
 * Generates an opaque, non-reversible dual-32-bit FNV-1a identifier for delegated Student Presenter checks.
 * Never exposes the student's internal `sid` on public Stage payloads.
 */
export function hashStudentPresenter(pin: string, sid: string): string {
  const input = `gorclass-presenter:${pin}:${sid}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  return `prs-${h1.toString(36)}-${h2.toString(36)}`;
}

const PRESENTER_STROKE_TOOLS = new Set<WhiteboardTool>(['pen', 'highlighter', 'eraser']);

function downsampleStrokePoints(pts: Array<[number, number]>, maxPts = 30): Array<[number, number]> {
  if (pts.length <= maxPts) return pts;
  const out: Array<[number, number]> = [pts[0]];
  const step = (pts.length - 1) / (maxPts - 1);
  for (let i = 1; i < maxPts - 1; i += 1) {
    out.push(pts[Math.round(i * step)]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/**
 * Encodes a student presenter command into compact JSON strictly <= 480 chars
 * so it fits Supabase `session_responses.answer` (`<= 500` chars) without SQL changes.
 */
export function encodePresenterCommand(cmd: PresenterCommand): string {
  if (cmd.kind === 'page') {
    return JSON.stringify({ k: 'p', d: cmd.delta, n: cmd.nonce });
  }
  if (cmd.kind === 'slide') {
    return JSON.stringify({ k: 'sl', id: cmd.itemId.slice(0, 64), d: cmd.delta, n: cmd.nonce });
  }
  if (cmd.kind === 'undo_stroke') {
    return JSON.stringify({ k: 'u', n: cmd.nonce });
  }
  if (cmd.kind === 'laser') {
    return JSON.stringify({
      k: 'l',
      x: Math.round(Math.max(0, Math.min(1, cmd.x)) * 999),
      y: Math.round(Math.max(0, Math.min(1, cmd.y)) * 999),
      a: cmd.active ? 1 : 0,
      n: cmd.nonce,
    });
  }
  if (cmd.kind === 'dice') {
    return JSON.stringify({ k: 'di', id: cmd.itemId.slice(0, 64), n: cmd.nonce });
  }
  if (cmd.kind === 'yt') {
    return JSON.stringify({
      k: 'yt',
      id: cmd.itemId.slice(0, 64),
      a: cmd.action,
      n: cmd.nonce,
    });
  }
  // stroke: downsample & quantize coordinates to 0..999 until <= 480 chars
  let maxPts = 30;
  while (maxPts >= 8) {
    const sampled = downsampleStrokePoints(cmd.stroke.points, maxPts);
    const flatPts: number[] = [];
    for (const [px, py] of sampled) {
      flatPts.push(
        Math.round(Math.max(0, Math.min(1, px)) * 999),
        Math.round(Math.max(0, Math.min(1, py)) * 999),
      );
    }
    const json = JSON.stringify({
      k: 'st',
      t: PRESENTER_STROKE_TOOLS.has(cmd.stroke.tool) ? cmd.stroke.tool : 'pen',
      c: cmd.stroke.color.slice(0, 16),
      w: Math.max(2, Math.min(16, Math.round(cmd.stroke.width))),
      p: flatPts,
      n: cmd.nonce,
    });
    if (json.length <= 480 || maxPts === 8) {
      return json.slice(0, 480);
    }
    maxPts = Math.floor(maxPts * 0.7);
  }
  return JSON.stringify({ k: 'u', n: cmd.nonce });
}

export function parsePresenterCommand(raw: string): PresenterCommand | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 500) return null;
  let obj: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    obj = parsed as Record<string, unknown>;
  } catch {
    return null;
  }

  const nonce = obj.n;
  if (typeof nonce !== 'number' || !Number.isInteger(nonce) || nonce < 0) return null;

  if (obj.k === 'p' && (obj.d === 1 || obj.d === -1)) {
    return { kind: 'page', delta: obj.d, nonce };
  }
  if (obj.k === 'sl' && typeof obj.id === 'string' && obj.id.trim() && (obj.d === 1 || obj.d === -1)) {
    return { kind: 'slide', itemId: obj.id.slice(0, 64), delta: obj.d, nonce };
  }
  if (obj.k === 'u') {
    return { kind: 'undo_stroke', nonce };
  }
  if (
    obj.k === 'l' &&
    typeof obj.x === 'number' &&
    typeof obj.y === 'number' &&
    Number.isFinite(obj.x) &&
    Number.isFinite(obj.y)
  ) {
    return {
      kind: 'laser',
      x: Math.max(0, Math.min(1, obj.x / 999)),
      y: Math.max(0, Math.min(1, obj.y / 999)),
      active: obj.a === 1,
      nonce,
    };
  }
  if (obj.k === 'di' && typeof obj.id === 'string' && obj.id.trim()) {
    return { kind: 'dice', itemId: obj.id.slice(0, 64), nonce };
  }
  if (
    obj.k === 'yt' &&
    typeof obj.id === 'string' &&
    obj.id.trim() &&
    (obj.a === 'play' || obj.a === 'pause')
  ) {
    return { kind: 'yt', itemId: obj.id.slice(0, 64), action: obj.a, nonce };
  }
  if (obj.k === 'st' && Array.isArray(obj.p) && obj.p.length >= 2 && obj.p.length <= 80) {
    const tool: WhiteboardTool = PRESENTER_STROKE_TOOLS.has(obj.t as WhiteboardTool)
      ? (obj.t as WhiteboardTool)
      : 'pen';
    const color =
      typeof obj.c === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(obj.c) ? obj.c : '#22d3ee';
    const width =
      typeof obj.w === 'number' && Number.isFinite(obj.w) ? Math.max(1, Math.min(20, obj.w)) : 4;
    const points: Array<[number, number]> = [];
    for (let i = 0; i + 1 < obj.p.length; i += 2) {
      const rx = obj.p[i];
      const ry = obj.p[i + 1];
      if (typeof rx === 'number' && typeof ry === 'number' && Number.isFinite(rx) && Number.isFinite(ry)) {
        points.push([Math.max(0, Math.min(1, rx / 999)), Math.max(0, Math.min(1, ry / 999))]);
      }
    }
    if (points.length === 0) return null;
    return {
      kind: 'stroke',
      stroke: {
        id: `pst-${Date.now()}-${nonce}`,
        tool,
        color,
        width,
        points,
      },
      nonce,
    };
  }
  return null;
}

/**
 * Strips unrevealed answers and internal student IDs (`sid`) before writing/broadcasting StageState to public `/stage` or `/join`.
 */
export function sanitizeStageForPublic(stage: StageState): StageState {
  const sanitized: StageState = { ...stage, updatedAt: Date.now() };
  if (
    sanitized.payload.kind === 'prompt' &&
    !sanitized.isRevealed &&
    sanitized.payload.data.answerPreview
  ) {
    sanitized.payload = {
      kind: 'prompt',
      data: {
        title: sanitized.payload.data.title,
        question: sanitized.payload.data.question,
      },
    };
    return sanitized;
  }

  if (sanitized.payload.kind === 'canvas') {
    const board = sanitized.payload.data;
    const cleanPresenter =
      board.presenter && typeof board.presenter === 'object' && !Array.isArray(board.presenter)
        ? {
            presenterHash: String(board.presenter.presenterHash || '').slice(0, 64),
            no: String(board.presenter.no || '-').slice(0, 10),
            nickname: String(board.presenter.nickname || '').slice(0, 40),
            canDraw: Boolean(board.presenter.canDraw),
            grantedAt: Number(board.presenter.grantedAt) || 0,
          }
        : null;
    sanitized.payload = {
      kind: 'canvas',
      data: {
        ...board,
        presenter: cleanPresenter,
        pages: board.pages.map((page) => ({
          ...page,
          backgroundColor: sanitizeHexColor(page.backgroundColor),
          backgroundImage:
            typeof page.backgroundImage === 'string' && isSafeMediaImageSrc(page.backgroundImage)
              ? page.backgroundImage
              : undefined,
          backgroundFit: page.backgroundFit === 'contain' ? 'contain' : 'cover',
          items: page.items.map((item) => {
            if (item.data.kind === 'note' && !item.data.data.isRevealed) {
              const { answerPreview: _omit, ...restNote } = item.data.data;
              return {
                ...item,
                data: { kind: 'note' as const, data: restNote },
              };
            }
            if (item.data.kind === 'poll' && !item.data.data.showResults) {
              return {
                ...item,
                data: {
                  kind: 'poll' as const,
                  data: { ...item.data.data, correctOptionId: null },
                },
              };
            }
            if (item.data.kind === 'buzzer') {
              return {
                ...item,
                data: {
                  kind: 'buzzer' as const,
                  data: {
                    ...item.data.data,
                    winners: item.data.data.winners.map((w) => ({
                      no: w.no,
                      nickname: w.nickname,
                      ts: w.ts,
                    })),
                  },
                },
              };
            }
            if (item.data.kind === 'text') {
              return {
                ...item,
                data: {
                  kind: 'text' as const,
                  data: sanitizeTextBoxData(item.data.data),
                },
              };
            }
            if (item.data.kind === 'comment_wall') {
              return {
                ...item,
                data: {
                  kind: 'comment_wall' as const,
                  data: {
                    ...item.data.data,
                    comments: item.data.data.comments.map((c) => ({
                      id: c.id,
                      no: c.no,
                      nickname: c.nickname,
                      text: c.text,
                      ts: c.ts,
                      ...(c.pinned ? { pinned: true } : {}),
                    })),
                  },
                },
              };
            }
            return item;
          }),
        })),
      },
    };
  }
  return sanitized;
}

export type ResizeHandleDirection = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';

export function computeResizedItemGeometry(
  orig: { x: number; y: number; w: number; h: number },
  direction: ResizeHandleDirection,
  dx: number,
  dy: number,
  limits?: { minW?: number; minH?: number }
): { x: number; y: number; w: number; h: number } {
  const minW = limits?.minW ?? 0.16;
  const minH = limits?.minH ?? 0.14;

  let x = orig.x;
  let y = orig.y;
  let w = orig.w;
  let h = orig.h;

  if (direction.includes('e')) {
    const maxW = Math.max(minW, 1 - orig.x);
    w = Math.max(minW, Math.min(maxW, orig.w + dx));
  } else if (direction.includes('w')) {
    const origRight = orig.x + orig.w;
    const maxX = Math.max(0, origRight - minW);
    x = Math.max(0, Math.min(maxX, orig.x + dx));
    w = Math.max(minW, origRight - x);
  }

  if (direction.includes('s')) {
    const maxH = Math.max(minH, 1 - orig.y);
    h = Math.max(minH, Math.min(maxH, orig.h + dy));
  } else if (direction.includes('n')) {
    const origBottom = orig.y + orig.h;
    const maxY = Math.max(0, origBottom - minH);
    y = Math.max(0, Math.min(maxY, orig.y + dy));
    h = Math.max(minH, origBottom - y);
  }

  return { x, y, w, h };
}
