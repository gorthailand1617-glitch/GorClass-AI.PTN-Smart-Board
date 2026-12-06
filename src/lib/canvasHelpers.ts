import type {
  BoardCameraState,
  BrainstormPageConfig,
  BuzzerData,
  CanvasBoardPayload,
  CanvasItem,
  CanvasItemData,
  CanvasItemType,
  CanvasPage,
  CommentWallData,
  PollData,
  PresenterCommand,
  ResponseDoc,
  SharedResourcePush,
  StageState,
  StickyNoteColor,
  StickyNoteData,
  TextAlign,
  TextBgStyle,
  TextBoxData,
  TextFontFamily,
  WebBrowserData,
  WhiteboardBackground,
  WhiteboardStroke,
  WhiteboardTool,
} from '../types';
import { DEFAULT_BROWSER_URL, isInteractiveAppBrowserUrl, isSafeMediaImageSrc, parseBrowserUrl } from './mediaParser';
import {
  sanitizeCoBoardConfig,
  sanitizeConnectors,
  sanitizePresentationFrames,
  sanitizeStemElementData,
} from './connectorEngine';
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
  if (family === 'mali') return '"Mali", "Prompt", ui-sans-serif, cursive, sans-serif';
  if (family === 'charm') return '"Charm", "Sarabun", cursive, serif';
  if (family === 'chakra') return '"Chakra Petch", "Prompt", ui-sans-serif, sans-serif';
  if (family === 'caveat') return '"Caveat", "Mali", cursive, sans-serif';
  return '"Prompt", "Noto Sans Thai", ui-sans-serif, system-ui, sans-serif';
}

const ALLOWED_TEXT_FONTS = new Set<TextFontFamily>([
  'sans',
  'display',
  'serif',
  'mono',
  'mali',
  'charm',
  'chakra',
  'caveat',
]);

export function sanitizeTextBoxData(raw: Partial<TextBoxData> | null | undefined): TextBoxData {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawFont = src.fontFamily;
  const fontFamily: TextFontFamily =
    typeof rawFont === 'string' && ALLOWED_TEXT_FONTS.has(rawFont as TextFontFamily)
      ? (rawFont as TextFontFamily)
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

export function sanitizeWebBrowserData(
  raw: Partial<WebBrowserData> | null | undefined,
): WebBrowserData {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const parsedUrl =
    typeof src.url === 'string' && src.url.length <= 2048 ? parseBrowserUrl(src.url) : null;
  const url = parsedUrl?.ok ? parsedUrl.url : DEFAULT_BROWSER_URL;
  const fallbackTitle = parsedUrl?.ok ? parsedUrl.title : 'Wikipedia ไทย';
  const rawTitle = typeof src.title === 'string' ? src.title.trim().slice(0, 120) : '';
  const title = rawTitle || fallbackTitle;

  const validHistory: string[] = [];
  if (Array.isArray(src.history)) {
    for (const entry of src.history.slice(0, 20)) {
      if (typeof entry !== 'string' || entry.length > 2048) continue;
      const p = parseBrowserUrl(entry);
      if (p.ok) validHistory.push(p.url);
    }
  }
  if (!validHistory.includes(url)) {
    validHistory.push(url);
  }

  const historyIndex =
    typeof src.historyIndex === 'number' &&
    Number.isInteger(src.historyIndex) &&
    src.historyIndex >= 0 &&
    src.historyIndex < validHistory.length &&
    validHistory[src.historyIndex] === url
      ? src.historyIndex
      : validHistory.lastIndexOf(url);

  const reloadNonce =
    typeof src.reloadNonce === 'number' &&
    Number.isInteger(src.reloadNonce) &&
    src.reloadNonce >= 0
      ? Math.min(1_000_000, src.reloadNonce)
      : 0;

  const viewMode =
    src.viewMode === 'scroll_sync' || src.viewMode === 'interactive_app'
      ? src.viewMode
      : isInteractiveAppBrowserUrl(url)
        ? 'interactive_app'
        : 'scroll_sync';

  const scrollY =
    typeof src.scrollY === 'number' && Number.isFinite(src.scrollY)
      ? Math.max(0, Math.min(24_000, Math.round(src.scrollY)))
      : 0;

  const pageHeight =
    typeof src.pageHeight === 'number' && Number.isFinite(src.pageHeight)
      ? Math.max(900, Math.min(25_000, Math.round(src.pageHeight)))
      : 3200;

  return {
    url,
    title,
    history: validHistory,
    historyIndex,
    reloadNonce,
    viewMode,
    scrollY,
    pageHeight,
  };
}

export const STICKY_NOTE_COLORS: ReadonlyArray<StickyNoteColor> = [
  'yellow',
  'pink',
  'mint',
  'sky',
  'lavender',
];

export const DEFAULT_BRAINSTORM_CONFIG: BrainstormPageConfig = {
  allowStudentStickies: false,
  votingOpen: false,
  maxVotesPerStudent: 3,
  voteResetNonce: 0,
  submitResetNonce: 0,
};

export function sanitizeStickyNoteData(raw: unknown): StickyNoteData {
  const src =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Partial<StickyNoteData>)
      : {};
  const color: StickyNoteColor = STICKY_NOTE_COLORS.includes(src.color as StickyNoteColor)
    ? (src.color as StickyNoteColor)
    : 'yellow';
  const text = typeof src.text === 'string' ? src.text.slice(0, 300) : '';
  const authorLabel =
    typeof src.authorLabel === 'string' && src.authorLabel.trim()
      ? src.authorLabel.trim().slice(0, 40)
      : undefined;
  const votes =
    typeof src.votes === 'number' && Number.isInteger(src.votes)
      ? Math.max(0, Math.min(9999, src.votes))
      : 0;
  const teacherVotes =
    typeof src.teacherVotes === 'number' &&
    Number.isInteger(src.teacherVotes) &&
    src.teacherVotes > 0
      ? Math.min(999, src.teacherVotes)
      : undefined;
  const sourceSubmissionKey =
    typeof src.sourceSubmissionKey === 'string' && src.sourceSubmissionKey.trim()
      ? src.sourceSubmissionKey.trim().slice(0, 80)
      : undefined;

  return {
    text,
    color,
    ...(authorLabel ? { authorLabel } : {}),
    votes,
    ...(teacherVotes !== undefined ? { teacherVotes } : {}),
    ...(sourceSubmissionKey ? { sourceSubmissionKey } : {}),
  };
}

export function sanitizeBrainstormConfig(raw: unknown): BrainstormPageConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const src = raw as Partial<BrainstormPageConfig>;
  const maxVotesPerStudent =
    typeof src.maxVotesPerStudent === 'number' && Number.isFinite(src.maxVotesPerStudent)
      ? Math.max(1, Math.min(10, Math.round(src.maxVotesPerStudent)))
      : 3;
  const voteResetNonce =
    typeof src.voteResetNonce === 'number' &&
    Number.isInteger(src.voteResetNonce) &&
    src.voteResetNonce >= 0
      ? Math.min(1_000_000, src.voteResetNonce)
      : 0;
  const submitResetNonce =
    typeof src.submitResetNonce === 'number' &&
    Number.isInteger(src.submitResetNonce) &&
    src.submitResetNonce >= 0
      ? Math.min(1_000_000, src.submitResetNonce)
      : 0;

  return {
    allowStudentStickies: Boolean(src.allowStudentStickies),
    votingOpen: Boolean(src.votingOpen),
    maxVotesPerStudent,
    voteResetNonce,
    submitResetNonce,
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

  if (type === 'table') {
    return {
      id,
      type,
      x: 0.22,
      y: 0.2,
      w: 0.44,
      h: 0.38,
      zIndex,
      data: {
        kind: 'table',
        data: {
          rows: [
            ['หัวข้อ 1', 'หัวข้อ 2', 'หัวข้อ 3'],
            ['', '', ''],
            ['', '', ''],
          ],
          headerColor: '#0891b2',
        },
      },
      ...overrides,
    };
  }

  if (type === 'geometry') {
    return {
      id,
      type,
      x: 0.26,
      y: 0.3,
      w: 0.44,
      h: 0.16,
      zIndex,
      data: {
        kind: 'geometry',
        data: { tool: 'ruler', angleDeg: 0, radius: 0.16 },
      },
      ...overrides,
    };
  }

  if (type === 'calculator') {
    return {
      id,
      type,
      x: 0.68,
      y: 0.18,
      w: 0.27,
      h: 0.54,
      zIndex,
      data: {
        kind: 'calculator',
        data: { expr: '', result: '0', mode: 'sci', angleUnit: 'DEG' },
      },
      ...overrides,
    };
  }

  if (type === 'formula') {
    return {
      id,
      type,
      x: 0.26,
      y: 0.25,
      w: 0.42,
      h: 0.24,
      zIndex,
      data: {
        kind: 'formula',
        data: { formula: 'x = (-b ± √(b² - 4ac)) / 2a', title: 'สูตรคณิตศาสตร์', color: '#38bdf8' },
      },
      ...overrides,
    };
  }

  if (type === 'drawing') {
    return {
      id,
      type,
      x: 0.25,
      y: 0.25,
      w: 0.2,
      h: 0.2,
      zIndex,
      data: {
        kind: 'drawing',
        data: { strokes: [] },
      },
      ...overrides,
    };
  }

  if (type === 'facecam') {
    return {
      id,
      type,
      x: 0.76,
      y: 0.62,
      w: 0.2,
      h: 0.3,
      zIndex,
      data: {
        kind: 'facecam',
        data: { shape: 'circle', mirrored: true },
      },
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

  if (type === 'sticky') {
    return {
      id,
      type,
      x: 0.08,
      y: 0.12,
      w: 0.19,
      h: 0.24,
      zIndex,
      data: {
        kind: 'sticky',
        data: {
          text: '',
          color: 'yellow',
          votes: 0,
        },
      },
      ...overrides,
    };
  }

  if (type === 'browser') {
    return {
      id,
      type,
      x: 0.08,
      y: 0.08,
      w: 0.68,
      h: 0.72,
      zIndex,
      data: {
        kind: 'browser',
        data: {
          url: DEFAULT_BROWSER_URL,
          title: 'Wikipedia ไทย',
          history: [DEFAULT_BROWSER_URL],
          historyIndex: 0,
          reloadNonce: 0,
          viewMode: 'scroll_sync',
          scrollY: 0,
          pageHeight: 3200,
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

  if (type === 'element') {
    return {
      id,
      type,
      x: 0.35,
      y: 0.28,
      w: 0.28,
      h: 0.32,
      zIndex,
      data: {
        kind: 'element',
        data: sanitizeStemElementData({ elementId: 'coord_xy' }),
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
  brainstorm: {
    pageId: string;
    config: BrainstormPageConfig;
    stickies: Array<{ itemId: string; data: StickyNoteData }>;
  } | null;
  sharedResource: SharedResourcePush | null;
}

export function extractActiveStudentActivities(board: CanvasBoardPayload): ActiveStudentActivities {
  const page = board.pages[board.activePageIndex];
  if (!page) {
    return {
      polls: [],
      commentWalls: [],
      buzzers: [],
      brainstorm: null,
      sharedResource: board.sharedResource ?? null,
    };
  }

  const polls: Array<{ itemId: string; data: PollData }> = [];
  const commentWalls: Array<{ itemId: string; data: CommentWallData }> = [];
  const buzzers: Array<{ itemId: string; data: BuzzerData }> = [];
  const stickies: Array<{ itemId: string; data: StickyNoteData }> = [];

  for (const item of page.items) {
    if (item.data.kind === 'poll') {
      polls.push({ itemId: item.id, data: item.data.data });
    } else if (item.data.kind === 'comment_wall') {
      commentWalls.push({ itemId: item.id, data: item.data.data });
    } else if (item.data.kind === 'buzzer') {
      buzzers.push({ itemId: item.id, data: item.data.data });
    } else if (item.data.kind === 'sticky') {
      stickies.push({ itemId: item.id, data: sanitizeStickyNoteData(item.data.data) });
    }
  }

  const bsConfig = sanitizeBrainstormConfig(page.brainstorm);
  const brainstorm =
    bsConfig && (bsConfig.allowStudentStickies || bsConfig.votingOpen)
      ? { pageId: page.id, config: bsConfig, stickies }
      : null;

  return {
    polls,
    commentWalls,
    buzzers,
    brainstorm,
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
    const cleanExitTicket = board.exitTicket
      ? {
          ...board.exitTicket,
          correctIndex: board.exitTicket.isRevealed ? board.exitTicket.correctIndex : undefined,
        }
      : undefined;
    sanitized.payload = {
      kind: 'canvas',
      data: {
        ...board,
        presenter: cleanPresenter,
        coBoard: sanitizeCoBoardConfig(board.coBoard),
        ...(cleanExitTicket ? { exitTicket: cleanExitTicket } : {}),
        pages: board.pages.map((page) => {
          const validItemIds = new Set(page.items.map((it) => it.id));
          const cleanFrames = sanitizePresentationFrames(page.frames);
          const cleanActiveFrameId =
            typeof page.activeFrameId === 'string' &&
            cleanFrames.some((f) => f.id === page.activeFrameId)
              ? page.activeFrameId
              : null;
          return {
            ...page,
            backgroundColor: sanitizeHexColor(page.backgroundColor),
            backgroundImage:
              typeof page.backgroundImage === 'string' && isSafeMediaImageSrc(page.backgroundImage)
                ? page.backgroundImage
                : undefined,
            backgroundFit: page.backgroundFit === 'contain' ? 'contain' : 'cover',
            brainstorm: sanitizeBrainstormConfig(page.brainstorm),
            connectors: sanitizeConnectors(page.connectors, validItemIds),
            frames: cleanFrames,
            activeFrameId: cleanActiveFrameId,
            items: page.items.map((rawItem) => {
              const item: CanvasItem = {
                ...rawItem,
                zoom: clampItemZoom(rawItem.zoom),
                panX: clampItemPan(rawItem.panX),
                panY: clampItemPan(rawItem.panY),
              };
              if (item.data.kind === 'element') {
                return {
                  ...item,
                  data: {
                    kind: 'element' as const,
                    data: sanitizeStemElementData(item.data.data),
                  },
                };
              }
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
            if (item.data.kind === 'sticky') {
              const cleanSticky = sanitizeStickyNoteData(item.data.data);
              const {
                sourceSubmissionKey: _omitKey,
                teacherVotes: _omitTeacherVotes,
                ...publicSticky
              } = cleanSticky;
              return {
                ...item,
                data: {
                  kind: 'sticky' as const,
                  data: publicSticky,
                },
              };
            }
            if (item.data.kind === 'browser') {
              const clean = sanitizeWebBrowserData(item.data.data);
              return {
                ...item,
                data: {
                  kind: 'browser' as const,
                  data: {
                    ...clean,
                    history: [clean.url],
                    historyIndex: 0,
                  },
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
        };
        }),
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
  limits?: { minW?: number; minH?: number; minX?: number; minY?: number; maxX?: number; maxY?: number }
): { x: number; y: number; w: number; h: number } {
  const minW = limits?.minW ?? 0.16;
  const minH = limits?.minH ?? 0.14;
  const boundMinX = limits?.minX ?? 0;
  const boundMinY = limits?.minY ?? 0;
  const boundMaxX = limits?.maxX ?? 1;
  const boundMaxY = limits?.maxY ?? 1;

  let x = orig.x;
  let y = orig.y;
  let w = orig.w;
  let h = orig.h;

  if (direction.includes('e')) {
    const maxW = Math.max(minW, boundMaxX - orig.x);
    w = Math.max(minW, Math.min(maxW, orig.w + dx));
  } else if (direction.includes('w')) {
    const origRight = orig.x + orig.w;
    const maxX = Math.max(boundMinX, origRight - minW);
    x = Math.max(boundMinX, Math.min(maxX, orig.x + dx));
    w = Math.max(minW, origRight - x);
  }

  if (direction.includes('s')) {
    const maxH = Math.max(minH, boundMaxY - orig.y);
    h = Math.max(minH, Math.min(maxH, orig.h + dy));
  } else if (direction.includes('n')) {
    const origBottom = orig.y + orig.h;
    const maxY = Math.max(boundMinY, origBottom - minH);
    y = Math.max(boundMinY, Math.min(maxY, orig.y + dy));
    h = Math.max(minH, origBottom - y);
  }

  return { x, y, w, h };
}

export const MIN_ITEM_ZOOM = 0.5;
export const MAX_ITEM_ZOOM = 4;
export const MIN_ITEM_PAN = -1.5;
export const MAX_ITEM_PAN = 1.5;

export function clampItemZoom(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  const clamped = Math.max(MIN_ITEM_ZOOM, Math.min(MAX_ITEM_ZOOM, value));
  return Math.round(clamped * 100) / 100;
}

export function clampItemPan(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(MIN_ITEM_PAN, Math.min(MAX_ITEM_PAN, value));
}

export function computeWheelViewport(
  orig: { zoom: number; panX: number; panY: number },
  deltaY: number,
  opts?: {
    ctrlKey?: boolean;
    deltaMode?: number;
    focalNormX?: number;
    focalNormY?: number;
  }
): { zoom: number; panX: number; panY: number } {
  const baseZoom = clampItemZoom(orig.zoom);
  const basePanX = clampItemPan(orig.panX);
  const basePanY = clampItemPan(orig.panY);

  if (!Number.isFinite(deltaY) || deltaY === 0) {
    return { zoom: baseZoom, panX: basePanX, panY: basePanY };
  }

  const modeScale = opts?.deltaMode === 1 ? 32 : opts?.deltaMode === 2 ? 200 : 1;
  const delta = deltaY * modeScale;

  const factor = opts?.ctrlKey
    ? Math.exp(-Math.max(-80, Math.min(80, delta)) * 0.008)
    : Math.exp(-Math.max(-240, Math.min(240, delta)) * 0.0012);

  let nextZoom = clampItemZoom(baseZoom * factor);
  if (nextZoom === baseZoom) {
    if (delta < 0 && baseZoom < MAX_ITEM_ZOOM) {
      nextZoom = clampItemZoom(baseZoom + 0.01);
    } else if (delta > 0 && baseZoom > MIN_ITEM_ZOOM) {
      nextZoom = clampItemZoom(baseZoom - 0.01);
    }
  }

  if (nextZoom <= 1 && baseZoom <= 1) {
    return { zoom: nextZoom, panX: basePanX, panY: basePanY };
  }

  const cx = Math.max(-0.5, Math.min(0.5, Number.isFinite(opts?.focalNormX) ? opts!.focalNormX! : 0));
  const cy = Math.max(-0.5, Math.min(0.5, Number.isFinite(opts?.focalNormY) ? opts!.focalNormY! : 0));
  const scaleRatio = nextZoom / baseZoom;

  let nextPanX = clampItemPan(cx - scaleRatio * (cx - basePanX));
  let nextPanY = clampItemPan(cy - scaleRatio * (cy - basePanY));
  if (Math.abs(nextZoom - 1) < 0.001) {
    if (Math.abs(nextPanX) < 0.015) nextPanX = 0;
    if (Math.abs(nextPanY) < 0.015) nextPanY = 0;
  }

  return { zoom: nextZoom, panX: nextPanX, panY: nextPanY };
}

export function computePinchViewport(
  orig: { zoom: number; panX: number; panY: number },
  startP1: { x: number; y: number },
  startP2: { x: number; y: number },
  curP1: { x: number; y: number },
  curP2: { x: number; y: number },
  box: { left: number; top: number; width: number; height: number }
): { zoom: number; panX: number; panY: number } {
  const baseZoom = clampItemZoom(orig.zoom);
  const basePanX = clampItemPan(orig.panX);
  const basePanY = clampItemPan(orig.panY);

  const startDist = Math.hypot(startP2.x - startP1.x, startP2.y - startP1.y);
  const curDist = Math.hypot(curP2.x - curP1.x, curP2.y - curP1.y);
  if (
    !Number.isFinite(startDist) ||
    !Number.isFinite(curDist) ||
    startDist < 8 ||
    box.width <= 0 ||
    box.height <= 0
  ) {
    return { zoom: baseZoom, panX: basePanX, panY: basePanY };
  }

  const nextZoom = clampItemZoom(baseZoom * (curDist / startDist));
  const scaleRatio = nextZoom / baseZoom;

  const boxCenterX = box.left + box.width / 2;
  const boxCenterY = box.top + box.height / 2;
  const startMidX = (startP1.x + startP2.x) / 2;
  const startMidY = (startP1.y + startP2.y) / 2;
  const curMidX = (curP1.x + curP2.x) / 2;
  const curMidY = (curP1.y + curP2.y) / 2;

  const cx0 = (startMidX - boxCenterX) / box.width;
  const cy0 = (startMidY - boxCenterY) / box.height;
  const cx1 = (curMidX - boxCenterX) / box.width;
  const cy1 = (curMidY - boxCenterY) / box.height;

  const nextPanX = clampItemPan(cx1 - scaleRatio * (cx0 - basePanX));
  const nextPanY = clampItemPan(cy1 - scaleRatio * (cy0 - basePanY));

  return { zoom: nextZoom, panX: nextPanX, panY: nextPanY };
}

export function findNextStickySlot(
  existingItems: CanvasItem[],
  w = 0.19,
  h = 0.24
): { x: number; y: number } {
  const stickyBoxes = existingItems.filter((it) => it.type === 'sticky');
  const cols = 4;
  const rows = 3;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const cx = Math.min(1 - w, 0.05 + col * 0.225);
      const cy = Math.min(1 - h, 0.1 + row * 0.27);
      const overlaps = stickyBoxes.some(
        (b) => cx < b.x + b.w - 0.01 && cx + w > b.x + 0.01 && cy < b.y + b.h - 0.01 && cy + h > b.y + 0.01
      );
      if (!overlaps) {
        return { x: Math.round(cx * 1000) / 1000, y: Math.round(cy * 1000) / 1000 };
      }
    }
  }
  const idx = stickyBoxes.length;
  const fallbackX = Math.min(1 - w, 0.06 + (idx % 5) * 0.17 + Math.floor(idx / 15) * 0.02);
  const fallbackY = Math.min(1 - h, 0.12 + (Math.floor(idx / 5) % 3) * 0.24);
  return {
    x: Math.round(fallbackX * 1000) / 1000,
    y: Math.round(fallbackY * 1000) / 1000,
  };
}

export function cloneCanvasItemData(data: CanvasItemData): CanvasItemData {
  const cloned = structuredClone(data);
  if (cloned.kind === 'element') {
    return {
      kind: 'element',
      data: sanitizeStemElementData(cloned.data),
    };
  }
  if (cloned.kind === 'sticky') {
    const clean = sanitizeStickyNoteData(cloned.data);
    return {
      kind: 'sticky',
      data: {
        text: clean.text,
        color: clean.color,
        ...(clean.authorLabel ? { authorLabel: clean.authorLabel } : {}),
        votes: 0,
      },
    };
  }
  return cloned;
}

export function clusterStickyNotesByColor(items: CanvasItem[]): CanvasItem[] {
  const unlocked = items.filter((it) => it.data.kind === 'sticky' && !it.locked);
  if (unlocked.length === 0) return items;

  const groups = STICKY_NOTE_COLORS.map((color) =>
    unlocked.filter((it) => it.data.kind === 'sticky' && it.data.data.color === color)
  ).filter((g) => g.length > 0);
  if (groups.length === 0) return items;

  const maxPerSubCol =
    unlocked.length > 15 ? Math.min(6, Math.max(3, Math.ceil(unlocked.length / 5))) : 3;
  const totalCols = groups.reduce((acc, g) => acc + Math.max(1, Math.ceil(g.length / maxPerSubCol)), 0);
  const gapX = 0.015;
  const gapY = 0.02;
  const usableW = 0.92;
  const usableH = 0.82;
  const colW = Math.max(0.13, Math.min(0.19, (usableW - Math.max(0, totalCols - 1) * gapX) / totalCols));
  const totalWidth = totalCols * colW + Math.max(0, totalCols - 1) * gapX;
  const startX = Math.max(0.03, (1 - totalWidth) / 2);

  const placementMap = new Map<string, { x: number; y: number; w: number; h: number }>();
  let colCursor = 0;

  for (const group of groups) {
    const subCols = Math.max(1, Math.ceil(group.length / maxPerSubCol));
    const rowsInGroup = Math.min(maxPerSubCol, group.length);
    const cardH = Math.max(0.14, Math.min(0.24, (usableH - Math.max(0, rowsInGroup - 1) * gapY) / rowsInGroup));
    group.forEach((it, i) => {
      const subCol = Math.floor(i / maxPerSubCol);
      const row = i % maxPerSubCol;
      const x = Math.min(1 - colW, startX + (colCursor + subCol) * (colW + gapX));
      const y = Math.min(1 - cardH, 0.09 + row * (cardH + gapY));
      placementMap.set(it.id, {
        x: Math.round(x * 1000) / 1000,
        y: Math.round(y * 1000) / 1000,
        w: Math.round(colW * 1000) / 1000,
        h: Math.round(cardH * 1000) / 1000,
      });
    });
    colCursor += subCols;
  }

  return items.map((it) => {
    const pos = placementMap.get(it.id);
    return pos ? { ...it, ...pos } : it;
  });
}

export function sortStickyNotesByVotes(items: CanvasItem[]): CanvasItem[] {
  const unlocked = items.filter((it) => it.data.kind === 'sticky' && !it.locked);
  if (unlocked.length === 0) return items;

  const indexed = unlocked.map((it, origIdx) => ({
    it,
    origIdx,
    votes: it.data.kind === 'sticky' ? it.data.data.votes : 0,
  }));
  indexed.sort((a, b) => (b.votes !== a.votes ? b.votes - a.votes : a.origIdx - b.origIdx));

  const count = indexed.length;
  const cols = Math.min(5, Math.max(2, Math.ceil(Math.sqrt(count))));
  const rows = Math.max(1, Math.ceil(count / cols));
  const gapX = 0.018;
  const gapY = 0.022;
  const cardW = Math.max(0.13, Math.min(0.19, (0.92 - (cols - 1) * gapX) / cols));
  const cardH = Math.max(0.14, Math.min(0.24, (0.82 - (rows - 1) * gapY) / rows));
  const totalW = cols * cardW + (cols - 1) * gapX;
  const startX = Math.max(0.03, (1 - totalW) / 2);

  const placementMap = new Map<string, { x: number; y: number; w: number; h: number }>();
  indexed.forEach(({ it }, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = Math.min(1 - cardW, startX + col * (cardW + gapX));
    const y = Math.min(1 - cardH, 0.09 + row * (cardH + gapY));
    placementMap.set(it.id, {
      x: Math.round(x * 1000) / 1000,
      y: Math.round(y * 1000) / 1000,
      w: Math.round(cardW * 1000) / 1000,
      h: Math.round(cardH * 1000) / 1000,
    });
  });

  return items.map((it) => {
    const pos = placementMap.get(it.id);
    return pos ? { ...it, ...pos } : it;
  });
}

export function aggregateDotVotes(
  responses: ResponseDoc[],
  pageId: string,
  resetNonce: number,
  validStickyIds: Set<string>,
  maxVotesPerStudent: number
): Record<string, number> {
  const counts: Record<string, number> = {};
  const targetActId = `dotvote:${pageId.slice(0, 48)}`;
  const quota = Math.max(1, Math.min(10, Math.round(maxVotesPerStudent)));

  for (const r of responses) {
    if (r.actId !== targetActId || (r.resetNonce ?? 0) !== resetNonce) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(r.answer);
    } catch {
      continue;
    }
    if (!Array.isArray(parsed)) continue;
    const picked = new Set<string>();
    for (const rawId of parsed) {
      if (typeof rawId === 'string' && validStickyIds.has(rawId)) {
        picked.add(rawId);
        if (picked.size >= quota) break;
      }
    }
    for (const id of picked) {
      counts[id] = (counts[id] ?? 0) + 1;
    }
  }
  return counts;
}

export const BOARD_MIN_ZOOM = 0.25;
export const BOARD_MAX_ZOOM = 4.0;
export const BOARD_PAN_LIMIT = 5.0;

export function clampBoardCamera(raw?: Partial<BoardCameraState> | null): BoardCameraState {
  const zoom =
    typeof raw?.zoom === 'number' && Number.isFinite(raw.zoom)
      ? Math.max(BOARD_MIN_ZOOM, Math.min(BOARD_MAX_ZOOM, Math.round(raw.zoom * 1000) / 1000))
      : 1;
  const panX =
    typeof raw?.panX === 'number' && Number.isFinite(raw.panX)
      ? Math.max(-BOARD_PAN_LIMIT, Math.min(BOARD_PAN_LIMIT, Math.round(raw.panX * 10000) / 10000))
      : 0;
  const panY =
    typeof raw?.panY === 'number' && Number.isFinite(raw.panY)
      ? Math.max(-BOARD_PAN_LIMIT, Math.min(BOARD_PAN_LIMIT, Math.round(raw.panY * 10000) / 10000))
      : 0;
  return {
    zoom,
    panX,
    panY,
    syncToStage: raw?.syncToStage !== false,
  };
}

export function computeBoardCameraTransform(
  camera: BoardCameraState | undefined | null,
  boardW: number,
  boardH: number,
): { tx: number; ty: number; scale: number } {
  const safe = clampBoardCamera(camera);
  return {
    tx: Math.round(safe.panX * boardW * 100) / 100,
    ty: Math.round(safe.panY * boardH * 100) / 100,
    scale: safe.zoom,
  };
}

export function computeBoardWheelCamera(
  curr: BoardCameraState,
  deltaY: number,
  focalNormX: number,
  focalNormY: number,
  opts?: { deltaMode?: number },
): BoardCameraState {
  const safe = clampBoardCamera(curr);
  if (!Number.isFinite(deltaY) || deltaY === 0) return safe;
  const lineScale = opts?.deltaMode === 1 ? 16 : opts?.deltaMode === 2 ? 120 : 1;
  const clampedDelta = Math.max(-240, Math.min(240, deltaY * lineScale));
  const factor = Math.exp(-clampedDelta * 0.0018);
  const nextZoom = Math.max(
    BOARD_MIN_ZOOM,
    Math.min(BOARD_MAX_ZOOM, Math.round(safe.zoom * factor * 1000) / 1000),
  );
  if (nextZoom === safe.zoom) return safe;

  const fx = Number.isFinite(focalNormX) ? focalNormX : 0.5;
  const fy = Number.isFinite(focalNormY) ? focalNormY : 0.5;
  const wx = (fx - safe.panX) / safe.zoom;
  const wy = (fy - safe.panY) / safe.zoom;
  const nextPanX = fx - wx * nextZoom;
  const nextPanY = fy - wy * nextZoom;

  return clampBoardCamera({
    zoom: nextZoom,
    panX: nextPanX,
    panY: nextPanY,
    syncToStage: safe.syncToStage,
  });
}

export function computeBoardPinchCamera(
  orig: BoardCameraState,
  startP1: { x: number; y: number },
  startP2: { x: number; y: number },
  currP1: { x: number; y: number },
  currP2: { x: number; y: number },
  rectW: number,
  rectH: number,
): BoardCameraState {
  const safe = clampBoardCamera(orig);
  const w = Math.max(1, rectW);
  const h = Math.max(1, rectH);
  const startDist = Math.hypot(startP2.x - startP1.x, startP2.y - startP1.y);
  const currDist = Math.hypot(currP2.x - currP1.x, currP2.y - currP1.y);
  if (startDist < 8 || currDist < 8) return safe;

  const nextZoom = Math.max(
    BOARD_MIN_ZOOM,
    Math.min(BOARD_MAX_ZOOM, Math.round(safe.zoom * (currDist / startDist) * 1000) / 1000),
  );
  const startMidX = (startP1.x + startP2.x) / 2 / w;
  const startMidY = (startP1.y + startP2.y) / 2 / h;
  const currMidX = (currP1.x + currP2.x) / 2 / w;
  const currMidY = (currP1.y + currP2.y) / 2 / h;

  const wx = (startMidX - safe.panX) / safe.zoom;
  const wy = (startMidY - safe.panY) / safe.zoom;
  const nextPanX = currMidX - wx * nextZoom;
  const nextPanY = currMidY - wy * nextZoom;

  return clampBoardCamera({
    zoom: nextZoom,
    panX: nextPanX,
    panY: nextPanY,
    syncToStage: safe.syncToStage,
  });
}

export function computeFitAllBoardCamera(page: CanvasPage): BoardCameraState {
  const syncToStage = page.camera?.syncToStage !== false;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const it of page.items) {
    minX = Math.min(minX, it.x);
    minY = Math.min(minY, it.y);
    maxX = Math.max(maxX, it.x + it.w);
    maxY = Math.max(maxY, it.y + it.h);
  }
  for (const s of page.strokes) {
    for (const [px, py] of s.points) {
      minX = Math.min(minX, px);
      minY = Math.min(minY, py);
      maxX = Math.max(maxX, px);
      maxY = Math.max(maxY, py);
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    return { zoom: 1, panX: 0, panY: 0, syncToStage };
  }

  const bw = Math.max(0.15, maxX - minX);
  const bh = Math.max(0.15, maxY - minY);
  const zoom = Math.max(
    BOARD_MIN_ZOOM,
    Math.min(BOARD_MAX_ZOOM, Math.round(Math.min(0.88 / bw, 0.88 / bh) * 1000) / 1000),
  );
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return clampBoardCamera({
    zoom,
    panX: 0.5 - cx * zoom,
    panY: 0.5 - cy * zoom,
    syncToStage,
  });
}

/**
 * Convert a finished WhiteboardStroke into a movable, resizable 'drawing' CanvasItem
 * whose stroke coordinates are normalized [0..1] inside the item's bounding box.
 */
export function convertStrokeToDrawingItem(
  stroke: WhiteboardStroke,
  zIndex = 20,
): CanvasItem {
  const pts = stroke.points.length > 0 ? stroke.points : ([[0.5, 0.5]] as Array<[number, number]>);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [px, py] of pts) {
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
  }

  const pad = Math.max(0.014, (stroke.width || 4) / 1400);
  const minW = 0.055;
  const minH = 0.055;

  let x = minX - pad;
  let y = minY - pad;
  let w = maxX - minX + pad * 2;
  let h = maxY - minY + pad * 2;

  if (w < minW) {
    const cx = x + w / 2;
    w = minW;
    x = cx - w / 2;
  }
  if (h < minH) {
    const cy = y + h / 2;
    h = minH;
    y = cy - h / 2;
  }

  x = Math.max(0, Math.min(1 - w, x));
  y = Math.max(0, Math.min(1 - h, y));

  const relPoints: Array<[number, number]> = pts.map(([px, py]) => [
    (px - x) / Math.max(0.001, w),
    (py - y) / Math.max(0.001, h),
  ]);

  const relStroke: WhiteboardStroke = {
    ...stroke,
    points: relPoints,
  };

  return createCanvasItem('drawing', {
    x: Number(x.toFixed(4)),
    y: Number(y.toFixed(4)),
    w: Number(w.toFixed(4)),
    h: Number(h.toFixed(4)),
    zIndex,
    data: {
      kind: 'drawing',
      data: { strokes: [relStroke] },
    },
  });
}
