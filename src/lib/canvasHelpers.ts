import type {
  BuzzerData,
  CanvasBoardPayload,
  CanvasItem,
  CanvasItemType,
  CanvasPage,
  CommentWallData,
  PollData,
  SharedResourcePush,
  StageState,
  WhiteboardBackground,
} from '../types';
import { TIMER_PRESETS, createInitialTimerPayload } from './timerEngine';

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
    sanitized.payload = {
      kind: 'canvas',
      data: {
        ...board,
        pages: board.pages.map((page) => ({
          ...page,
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
