import type {
  CanvasBoardPayload,
  CanvasItem,
  CanvasItemType,
  CanvasPage,
  PickedStudentRef,
  WhiteboardBackground,
  WhiteboardStroke,
  WhiteboardTool,
} from '../types';
import {
  clampItemPan,
  clampItemZoom,
  sanitizeBrainstormConfig,
  sanitizeHexColor,
  sanitizeStickyNoteData,
  sanitizeTextBoxData,
  sanitizeWebBrowserData,
} from './canvasHelpers';
import {
  sanitizeCoBoardConfig,
  sanitizeConnectors,
  sanitizePresentationFrames,
  sanitizeStemElementData,
} from './connectorEngine';
import { isSafeExternalResourceUrl, isSafeMediaImageSrc, parseMediaUrl } from './mediaParser';

const ALLOWED_CANVAS_TYPES = new Set<CanvasItemType>([
  'image',
  'pdf_slide',
  'youtube',
  'embed',
  'browser',
  'note',
  'sticky',
  'element',
  'text',
  'timer',
  'sound',
  'randomizer',
  'poll',
  'comment_wall',
  'buzzer',
  'dice',
  'qr',
  'table',
  'geometry',
  'calculator',
  'formula',
  'facecam',
  'drawing',
]);

const ALLOWED_BACKGROUNDS = new Set<WhiteboardBackground>([
  'dark',
  'light',
  'grid',
  'lined',
  'dots',
  'venn',
  'tchart',
  'kwl',
  'swot',
  'fishbone',
  'empathy',
  'exit_ticket',
  'circle_map',
  'bubble_map',
  'double_bubble',
  'tree_map',
  'brace_map',
  'flow_map',
  'multi_flow',
  'bridge_map',
  'six_hats',
  'pmi',
  'frayer',
  'story_map',
]);

const ALLOWED_TOOLS = new Set<WhiteboardTool>([
  'pen',
  'brush',
  'highlighter',
  'fill',
  'eraser',
  'stroke_eraser',
  'line',
  'arrow',
  'rect',
  'circle',
]);

function sanitizeStrokes(raw: unknown): WhiteboardStroke[] {
  if (!Array.isArray(raw)) return [];
  const result: WhiteboardStroke[] = [];
  for (const s of raw.slice(0, 300)) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) continue;
    const stroke = s as Partial<WhiteboardStroke>;
    if (!ALLOWED_TOOLS.has(stroke.tool as WhiteboardTool) || !Array.isArray(stroke.points)) {
      continue;
    }
    const pts: Array<[number, number]> = [];
    for (const pt of stroke.points.slice(0, 500)) {
      if (
        Array.isArray(pt) &&
        pt.length >= 2 &&
        typeof pt[0] === 'number' &&
        typeof pt[1] === 'number' &&
        Number.isFinite(pt[0]) &&
        Number.isFinite(pt[1])
      ) {
        pts.push([Math.max(-4, Math.min(5, pt[0])), Math.max(-4, Math.min(5, pt[1]))]);
      }
    }
    if (pts.length === 0) continue;
    const widths =
      Array.isArray(stroke.widths) && stroke.widths.length === pts.length
        ? stroke.widths.map((wf) =>
            typeof wf === 'number' && Number.isFinite(wf)
              ? Math.max(0.3, Math.min(2.0, Math.round(wf * 100) / 100))
              : 1,
          )
        : undefined;
    result.push({
      id: typeof stroke.id === 'string' ? stroke.id.slice(0, 64) : `st-${result.length}`,
      tool: stroke.tool as WhiteboardTool,
      color: typeof stroke.color === 'string' ? stroke.color.slice(0, 32) : '#22d3ee',
      width:
        typeof stroke.width === 'number' && Number.isFinite(stroke.width)
          ? Math.max(1, Math.min(40, stroke.width))
          : 4,
      points: pts,
      ...(widths ? { widths } : {}),
    });
  }
  return result;
}

export interface SavedBoardProjectV3 {
  schemaVersion: 3;
  savedAt: number;
  title: string;
  board: CanvasBoardPayload;
  notes?: string;
  answerKey?: string;
  roster?: PickedStudentRef[];
}

export function serializeBoardProject(input: {
  title: string;
  board: CanvasBoardPayload;
  notes?: string;
  answerKey?: string;
  roster?: PickedStudentRef[];
}): string {
  const payload: SavedBoardProjectV3 = {
    schemaVersion: 3,
    savedAt: Date.now(),
    title: input.title,
    board: input.board,
    notes: input.notes ?? '',
    answerKey: input.answerKey ?? '',
    roster: input.roster,
  };
  return JSON.stringify(payload, null, 2);
}

function sanitizeCanvasItemOnImport(raw: unknown): CanvasItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const item = raw as CanvasItem;
  if (
    typeof item.id !== 'string' ||
    !item.id.trim() ||
    !ALLOWED_CANVAS_TYPES.has(item.type) ||
    !item.data ||
    typeof item.data !== 'object' ||
    Array.isArray(item.data) ||
    item.data.kind !== item.type
  ) {
    return null;
  }

  const nextItem: CanvasItem = {
    id: item.id.slice(0, 80),
    type: item.type,
    x: Number.isFinite(item.x) ? Math.max(-4, Math.min(5, item.x)) : 0.08,
    y: Number.isFinite(item.y) ? Math.max(-4, Math.min(5, item.y)) : 0.08,
    w: Number.isFinite(item.w)
      ? Math.max(
          item.type === 'text' ? 0.1 : item.type === 'sticky' ? 0.13 : 0.14,
          Math.min(1, item.w)
        )
      : 0.4,
    h: Number.isFinite(item.h)
      ? Math.max(item.type === 'text' ? 0.07 : 0.12, Math.min(1, item.h))
      : 0.35,
    zIndex: Number.isFinite(item.zIndex) ? Math.max(0, Math.min(1000, item.zIndex)) : 1,
    zoom: clampItemZoom(item.zoom),
    panX: clampItemPan(item.panX),
    panY: clampItemPan(item.panY),
    locked: Boolean(item.locked),
    data: item.data,
  };

  const itemData = nextItem.data;
  if (
    itemData.kind === 'image' ||
    itemData.kind === 'pdf_slide' ||
    itemData.kind === 'youtube' ||
    itemData.kind === 'embed'
  ) {
    if (itemData.kind === 'image' || itemData.kind === 'pdf_slide') {
      if (typeof itemData.url !== 'string' || !isSafeMediaImageSrc(itemData.url)) {
        return null;
      }
      nextItem.data = {
        ...itemData,
        title: typeof itemData.title === 'string' ? itemData.title.slice(0, 120) : 'สื่อการสอน',
        annotations: sanitizeStrokes(itemData.annotations),
      };
    } else {
      if (typeof itemData.url !== 'string') return null;
      const parsed = parseMediaUrl(itemData.url);
      if (!parsed.ok) return null;
      nextItem.data = {
        ...itemData,
        title: typeof itemData.title === 'string' ? itemData.title.slice(0, 120) : parsed.title,
        url: parsed.embedUrl,
        videoId: parsed.videoId,
        annotations: sanitizeStrokes(itemData.annotations),
      };
    }
  } else if (
    !('data' in itemData) ||
    !itemData.data ||
    typeof itemData.data !== 'object' ||
    Array.isArray(itemData.data)
  ) {
    return null;
  } else if (itemData.kind === 'note') {
    const n = itemData.data;
    nextItem.data = {
      kind: 'note',
      data: {
        title: typeof n.title === 'string' ? n.title.slice(0, 120) : 'บันทึก / โจทย์',
        text: typeof n.text === 'string' ? n.text.slice(0, 2000) : '',
        answerPreview: typeof n.answerPreview === 'string' ? n.answerPreview.slice(0, 1000) : undefined,
        isRevealed: Boolean(n.isRevealed),
        color:
          n.color === 'amber' ||
          n.color === 'cyan' ||
          n.color === 'emerald' ||
          n.color === 'rose' ||
          n.color === 'slate'
            ? n.color
            : 'amber',
      },
    };
  } else if (itemData.kind === 'text') {
    nextItem.data = {
      kind: 'text',
      data: sanitizeTextBoxData(itemData.data),
    };
  } else if (itemData.kind === 'browser') {
    nextItem.data = {
      kind: 'browser',
      data: sanitizeWebBrowserData(itemData.data),
    };
  } else if (itemData.kind === 'sticky') {
    nextItem.data = {
      kind: 'sticky',
      data: sanitizeStickyNoteData(itemData.data),
    };
  } else if (itemData.kind === 'element') {
    nextItem.data = {
      kind: 'element',
      data: sanitizeStemElementData(itemData.data),
    };
  } else if (itemData.kind === 'poll') {
    const p = itemData.data;
    if (!Array.isArray(p.options) || p.options.length < 2) return null;
    nextItem.data = {
      kind: 'poll',
      data: {
        question: typeof p.question === 'string' ? p.question.slice(0, 300) : 'โหวตคำตอบ',
        options: p.options.slice(0, 8).map((opt, idx) => ({
          id: typeof opt?.id === 'string' ? opt.id.slice(0, 8) : String.fromCharCode(65 + idx),
          label: typeof opt?.label === 'string' ? opt.label.slice(0, 120) : `ตัวเลือก ${idx + 1}`,
        })),
        counts: {},
        total: 0,
        showResults: Boolean(p.showResults),
        correctOptionId: typeof p.correctOptionId === 'string' ? p.correctOptionId.slice(0, 8) : null,
        resetNonce: Number.isInteger(p.resetNonce) ? p.resetNonce : 0,
      },
    };
  } else if (itemData.kind === 'comment_wall') {
    const cw = itemData.data;
    nextItem.data = {
      kind: 'comment_wall',
      data: {
        prompt: typeof cw.prompt === 'string' ? cw.prompt.slice(0, 300) : 'แสดงความคิดเห็น',
        autoApprove: Boolean(cw.autoApprove),
        displayMode: cw.displayMode === 'popup' ? 'popup' : 'wall',
        comments: Array.isArray(cw.comments)
          ? cw.comments.slice(0, 100).map((c, idx) => ({
              id: typeof c?.id === 'string' ? c.id.slice(0, 64) : `cmt-imp-${idx}`,
              no: typeof c?.no === 'string' ? c.no.slice(0, 10) : '-',
              nickname: typeof c?.nickname === 'string' ? c.nickname.slice(0, 40) : 'นักเรียน',
              text: typeof c?.text === 'string' ? c.text.slice(0, 500) : '',
              ts: typeof c?.ts === 'number' && Number.isFinite(c.ts) ? c.ts : Date.now(),
              ...(c?.pinned ? { pinned: true } : {}),
            }))
          : [],
        resetNonce: Number.isInteger(cw.resetNonce) ? cw.resetNonce : 0,
      },
    };
  } else if (itemData.kind === 'buzzer') {
    const b = itemData.data;
    nextItem.data = {
      kind: 'buzzer',
      data: {
        prompt: typeof b.prompt === 'string' ? b.prompt.slice(0, 300) : 'ใครรู้คำตอบ กดปุ่มเลย!',
        isOpen: Boolean(b.isOpen),
        winners: Array.isArray(b.winners)
          ? b.winners.slice(0, 50).map((w) => ({
              no: typeof w?.no === 'string' ? w.no.slice(0, 10) : '-',
              nickname: typeof w?.nickname === 'string' ? w.nickname.slice(0, 40) : 'นักเรียน',
              ts: typeof w?.ts === 'number' && Number.isFinite(w.ts) ? w.ts : 0,
            }))
          : [],
        resetNonce: Number.isInteger(b.resetNonce) ? b.resetNonce : 0,
      },
    };
  } else if (itemData.kind === 'qr') {
    nextItem.data = {
      kind: 'qr',
      data: {
        title:
          typeof itemData.data.title === 'string'
            ? itemData.data.title.slice(0, 120)
            : 'สแกน QR เข้าห้องเรียน',
      },
    };
  } else if (itemData.kind === 'table') {
    const rawRows = Array.isArray(itemData.data.rows) ? itemData.data.rows.slice(0, 8) : [];
    const colCount = Math.max(
      2,
      Math.min(8, rawRows.reduce((m, r) => (Array.isArray(r) ? Math.max(m, r.length) : m), 3)),
    );
    const rows = (rawRows.length >= 2 ? rawRows : [['หัวข้อ 1', 'หัวข้อ 2', 'หัวข้อ 3'], ['', '', '']]).map((r) => {
      const arr = Array.isArray(r) ? r : [];
      return Array.from({ length: colCount }, (_, i) =>
        typeof arr[i] === 'string' ? arr[i].slice(0, 120) : '',
      );
    });
    const hc =
      typeof itemData.data.headerColor === 'string' &&
      /^#[0-9a-fA-F]{6}$/.test(itemData.data.headerColor.trim())
        ? itemData.data.headerColor.trim()
        : '#0891b2';
    nextItem.data = { kind: 'table', data: { rows, headerColor: hc } };
  } else if (itemData.kind === 'geometry') {
    const t = itemData.data.tool;
    const tool =
      t === 'protractor' || t === 'compass' || t === 'set_square_45' || t === 'set_square_30'
        ? t
        : 'ruler';
    const angleDeg =
      typeof itemData.data.angleDeg === 'number' && Number.isFinite(itemData.data.angleDeg)
        ? ((itemData.data.angleDeg % 360) + 360) % 360
        : 0;
    const radius =
      typeof itemData.data.radius === 'number' && Number.isFinite(itemData.data.radius)
        ? Math.max(0.05, Math.min(0.45, itemData.data.radius))
        : 0.16;
    nextItem.data = { kind: 'geometry', data: { tool, angleDeg, radius } };
  } else if (itemData.kind === 'calculator') {
    nextItem.data = {
      kind: 'calculator',
      data: {
        expr: typeof itemData.data.expr === 'string' ? itemData.data.expr.slice(0, 64) : '',
        result: typeof itemData.data.result === 'string' ? itemData.data.result.slice(0, 32) : '0',
        mode: itemData.data.mode === 'sci' ? 'sci' : 'basic',
        angleUnit: itemData.data.angleUnit === 'RAD' ? 'RAD' : 'DEG',
      },
    };
  } else if (itemData.kind === 'formula') {
    const fc =
      typeof itemData.data.color === 'string' &&
      /^#[0-9a-fA-F]{6}$/.test(itemData.data.color.trim())
        ? itemData.data.color.trim()
        : '#38bdf8';
    nextItem.data = {
      kind: 'formula',
      data: {
        formula: typeof itemData.data.formula === 'string' ? itemData.data.formula.slice(0, 200) : 'x = (-b ± √(b² - 4ac)) / 2a',
        ...(typeof itemData.data.title === 'string' && itemData.data.title.trim()
          ? { title: itemData.data.title.trim().slice(0, 60) }
          : {}),
        color: fc,
      },
    };
  } else if (itemData.kind === 'drawing') {
    const rawStrokes = Array.isArray(itemData.data?.strokes) ? itemData.data.strokes : [];
    const safeStrokes = rawStrokes.slice(0, 50).map((s) => ({
      ...s,
      id: typeof s.id === 'string' && s.id ? s.id : `ds-${Math.random().toString(36).slice(2, 8)}`,
      points: Array.isArray(s.points)
        ? s.points.slice(0, 600).map((p) => [
            Math.max(-0.2, Math.min(1.2, Number(p[0]) || 0)),
            Math.max(-0.2, Math.min(1.2, Number(p[1]) || 0)),
          ] as [number, number])
        : [],
    }));
    nextItem.data = {
      kind: 'drawing',
      data: { strokes: safeStrokes },
    };
  } else if (itemData.kind === 'facecam') {
    const fc = itemData.data;
    const allowedBorders = new Set(['cyan', 'emerald', 'amber', 'rose', 'white', 'none']);
    nextItem.data = {
      kind: 'facecam',
      data: {
        shape: fc.shape === 'rounded' ? 'rounded' : 'circle',
        mirrored: fc.mirrored !== false,
        ...(fc.facingMode === 'environment'
          ? { facingMode: 'environment' as const }
          : fc.facingMode === 'user'
            ? { facingMode: 'user' as const }
            : {}),
        ...(typeof fc.deviceId === 'string' && fc.deviceId ? { deviceId: fc.deviceId.slice(0, 120) } : {}),
        ...(fc.resolution === 'hd' ? { resolution: 'hd' as const } : fc.resolution === 'sd' ? { resolution: 'sd' as const } : {}),
        ...(typeof fc.brightness === 'number' && Number.isFinite(fc.brightness)
          ? { brightness: Math.min(150, Math.max(70, Math.round(fc.brightness))) }
          : {}),
        ...(typeof fc.contrast === 'number' && Number.isFinite(fc.contrast)
          ? { contrast: Math.min(150, Math.max(70, Math.round(fc.contrast))) }
          : {}),
        ...(typeof fc.zoom === 'number' && Number.isFinite(fc.zoom)
          ? { zoom: Math.min(2, Math.max(1, Number(fc.zoom.toFixed(2)))) }
          : {}),
        ...(typeof fc.borderColor === 'string' && allowedBorders.has(fc.borderColor)
          ? { borderColor: fc.borderColor as typeof fc.borderColor }
          : {}),
        ...(typeof fc.label === 'string' && fc.label.trim() ? { label: fc.label.trim().slice(0, 40) } : {}),
      },
    };
  } else if (itemData.kind === 'dice') {
    const d = itemData.data;
    const cnt = d.count === 1 || d.count === 2 || d.count === 3 ? d.count : 1;
    nextItem.data = {
      kind: 'dice',
      data: {
        count: cnt,
        values: Array.isArray(d.values)
          ? d.values
              .slice(0, 3)
              .map((v) => (Number.isInteger(v) && v >= 1 && v <= 6 ? v : 1))
          : [1],
        rollNonce: Number.isInteger(d.rollNonce) ? d.rollNonce : 0,
      },
    };
  } else if (itemData.kind === 'timer') {
    const t = itemData.data;
    if (!Array.isArray(t.phases) || t.phases.length === 0) return null;
    const phases = t.phases
      .slice(0, 10)
      .filter((ph) => ph && typeof ph === 'object' && !Array.isArray(ph))
      .map((ph, idx) => ({
        id: typeof ph.id === 'string' ? ph.id.slice(0, 40) : `phase-${idx + 1}`,
        label: typeof ph.label === 'string' ? ph.label.slice(0, 60) : `ช่วงที่ ${idx + 1}`,
        durationSec:
          typeof ph.durationSec === 'number' && Number.isFinite(ph.durationSec)
            ? Math.max(0, Math.min(86400, Math.round(ph.durationSec)))
            : 300,
        color:
          ph.color === 'cyan' ||
          ph.color === 'amber' ||
          ph.color === 'emerald' ||
          ph.color === 'indigo' ||
          ph.color === 'rose'
            ? ph.color
            : ('cyan' as const),
      }));
    if (phases.length === 0) return null;
    const currentPhaseIndex =
      typeof t.currentPhaseIndex === 'number' && Number.isInteger(t.currentPhaseIndex)
        ? Math.max(0, Math.min(phases.length - 1, t.currentPhaseIndex))
        : 0;
    nextItem.data = {
      kind: 'timer',
      data: {
        mode: t.mode === 'stopwatch' ? 'stopwatch' : 'countdown',
        phases,
        currentPhaseIndex,
        remainingSec:
          typeof t.remainingSec === 'number' && Number.isFinite(t.remainingSec)
            ? Math.max(0, Math.min(86400, t.remainingSec))
            : phases[currentPhaseIndex].durationSec,
        isRunning: Boolean(t.isRunning),
        startedAtMs:
          typeof t.startedAtMs === 'number' && Number.isFinite(t.startedAtMs)
            ? t.startedAtMs
            : null,
        updatedAtMs:
          typeof t.updatedAtMs === 'number' && Number.isFinite(t.updatedAtMs)
            ? t.updatedAtMs
            : Date.now(),
        ttsEnabled: Boolean(t.ttsEnabled),
      },
    };
  } else if (itemData.kind === 'sound') {
    const s = itemData.data;
    nextItem.data = {
      kind: 'sound',
      data: {
        thresholdDb:
          typeof s.thresholdDb === 'number' && Number.isFinite(s.thresholdDb)
            ? Math.max(55, Math.min(95, Math.round(s.thresholdDb)))
            : 75,
        sensitivity:
          s.sensitivity === 'quiet' || s.sensitivity === 'normal' || s.sensitivity === 'lively'
            ? s.sensitivity
            : 'normal',
        label:
          typeof s.label === 'string' && s.label.trim()
            ? s.label.slice(0, 120)
            : 'วัดระดับเสียงในห้อง',
        alertSound: s.alertSound !== false,
        liveMeter: null,
      },
    };
  } else if (itemData.kind === 'randomizer') {
    const r = itemData.data;
    nextItem.data = {
      kind: 'randomizer',
      data: {
        mode:
          r.mode === 'students' || r.mode === 'options' || r.mode === 'roles'
            ? r.mode
            : 'students',
        customOptions: Array.isArray(r.customOptions)
          ? r.customOptions
              .slice(0, 50)
              .filter((x): x is string => typeof x === 'string')
              .map((x) => x.slice(0, 120))
          : ['กลุ่ม 1', 'กลุ่ม 2', 'กลุ่ม 3', 'กลุ่ม 4'],
        customRoles: Array.isArray(r.customRoles)
          ? r.customRoles
              .slice(0, 50)
              .filter((x): x is string => typeof x === 'string')
              .map((x) => x.slice(0, 120))
          : undefined,
        selectedText: typeof r.selectedText === 'string' ? r.selectedText.slice(0, 120) : null,
        selectedSubtext:
          typeof r.selectedSubtext === 'string' ? r.selectedSubtext.slice(0, 120) : undefined,
        spinNonce: Number.isInteger(r.spinNonce) && r.spinNonce >= 0 ? r.spinNonce : 0,
        remainingCount:
          Number.isInteger(r.remainingCount) && r.remainingCount >= 0 ? r.remainingCount : 0,
        totalCount: Number.isInteger(r.totalCount) && r.totalCount >= 0 ? r.totalCount : 0,
        ttsEnabled: Boolean(r.ttsEnabled),
      },
    };
  }
  return nextItem;
}

export function parseBoardProject(rawJson: string): SavedBoardProjectV3 {
  if (rawJson.length > 15 * 1024 * 1024) {
    throw new Error('ขนาดไฟล์โปรเจกต์ใหญ่เกินไป');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('ไฟล์โปรเจกต์ไม่ถูกต้อง (ไม่สามารถอ่าน JSON ได้)');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('โครงสร้างไฟล์โปรเจกต์ไม่ถูกต้อง');
  }

  const obj = parsed as Partial<SavedBoardProjectV3>;
  if (obj.schemaVersion !== 3 || !obj.board || !Array.isArray(obj.board.pages)) {
    throw new Error('ไฟล์นี้ไม่ใช่โปรเจกต์ GorClass AI v3.0');
  }

  const pages: CanvasPage[] = obj.board.pages
    .filter((p): p is CanvasPage => Boolean(p && typeof p === 'object' && !Array.isArray(p)))
    .slice(0, 20)
    .map((p, idx) => {
      const cleanItems = Array.isArray(p.items)
        ? p.items
            .slice(0, 40)
            .map(sanitizeCanvasItemOnImport)
            .filter((x): x is CanvasItem => x !== null)
        : [];
      const validIds = new Set(cleanItems.map((it) => it.id));
      const cleanFrames = sanitizePresentationFrames(p.frames);
      const cleanActiveFrameId =
        typeof p.activeFrameId === 'string' && cleanFrames.some((f) => f.id === p.activeFrameId)
          ? p.activeFrameId
          : null;
      return {
        id: typeof p.id === 'string' ? p.id.slice(0, 64) : `page-${idx + 1}`,
        title: typeof p.title === 'string' ? p.title.slice(0, 60) : `หน้า ${idx + 1}`,
        background: ALLOWED_BACKGROUNDS.has(p.background) ? p.background : 'dark',
        backgroundColor: sanitizeHexColor(p.backgroundColor),
        backgroundImage:
          typeof p.backgroundImage === 'string' && isSafeMediaImageSrc(p.backgroundImage)
            ? p.backgroundImage
            : undefined,
        backgroundFit: p.backgroundFit === 'contain' ? 'contain' : 'cover',
        items: cleanItems,
        strokes: sanitizeStrokes(p.strokes),
        connectors: sanitizeConnectors(p.connectors, validIds),
        frames: cleanFrames,
        activeFrameId: cleanActiveFrameId,
        camera:
          p.camera && typeof p.camera === 'object'
            ? {
                zoom:
                  typeof p.camera.zoom === 'number' && Number.isFinite(p.camera.zoom)
                    ? Math.max(0.25, Math.min(4, Math.round(p.camera.zoom * 1000) / 1000))
                    : 1,
                panX:
                  typeof p.camera.panX === 'number' && Number.isFinite(p.camera.panX)
                    ? Math.max(-5, Math.min(5, Math.round(p.camera.panX * 10000) / 10000))
                    : 0,
                panY:
                  typeof p.camera.panY === 'number' && Number.isFinite(p.camera.panY)
                    ? Math.max(-5, Math.min(5, Math.round(p.camera.panY * 10000) / 10000))
                    : 0,
                syncToStage: p.camera.syncToStage !== false,
              }
            : undefined,
        shade:
          p.shade && typeof p.shade.enabled === 'boolean'
            ? {
                enabled: p.shade.enabled,
                heightRatio: Number.isFinite(p.shade.heightRatio)
                  ? Math.max(0.06, Math.min(1, p.shade.heightRatio))
                  : 0.5,
                ...(typeof p.shade.x === 'number' && Number.isFinite(p.shade.x)
                  ? { x: Math.max(-4, Math.min(5, p.shade.x)) }
                  : {}),
                ...(typeof p.shade.y === 'number' && Number.isFinite(p.shade.y)
                  ? { y: Math.max(-4, Math.min(5, p.shade.y)) }
                  : {}),
                ...(typeof p.shade.w === 'number' && Number.isFinite(p.shade.w)
                  ? { w: Math.max(0.08, Math.min(5, p.shade.w)) }
                  : {}),
                ...(typeof p.shade.h === 'number' && Number.isFinite(p.shade.h)
                  ? { h: Math.max(0.06, Math.min(5, p.shade.h)) }
                  : {}),
              }
            : { enabled: false, heightRatio: 0.5 },
        brainstorm: sanitizeBrainstormConfig(p.brainstorm),
        ...(p.spotlight && typeof p.spotlight.enabled === 'boolean'
          ? {
              spotlight: {
                enabled: p.spotlight.enabled,
                shape: p.spotlight.shape === 'rect' ? ('rect' as const) : ('circle' as const),
                x: Number.isFinite(p.spotlight.x) ? Math.max(-4, Math.min(5, p.spotlight.x)) : 0.35,
                y: Number.isFinite(p.spotlight.y) ? Math.max(-4, Math.min(5, p.spotlight.y)) : 0.3,
                w: Number.isFinite(p.spotlight.w) ? Math.max(0.1, Math.min(2, p.spotlight.w)) : 0.3,
                h: Number.isFinite(p.spotlight.h) ? Math.max(0.1, Math.min(2, p.spotlight.h)) : 0.35,
              },
            }
          : {}),
      };
    });

  if (pages.length === 0) {
    throw new Error('ไม่พบหน้ากระดานในไฟล์ที่นำเข้า');
  }

  const rawSr = obj.board.sharedResource;
  const sharedResource =
    rawSr &&
    typeof rawSr === 'object' &&
    !Array.isArray(rawSr) &&
    typeof rawSr.url === 'string' &&
    typeof rawSr.title === 'string' &&
    isSafeExternalResourceUrl(rawSr.url)
      ? {
          url: rawSr.url.trim().slice(0, 1000),
          title: rawSr.title.trim().slice(0, 120) || 'ลิงก์สื่อการเรียน',
          pushedAt:
            typeof rawSr.pushedAt === 'number' && Number.isFinite(rawSr.pushedAt)
              ? rawSr.pushedAt
              : Date.now(),
        }
      : null;

  const rawIndex = obj.board.activePageIndex;
  const activePageIndex =
    typeof rawIndex === 'number' && Number.isInteger(rawIndex)
      ? Math.min(Math.max(0, rawIndex), pages.length - 1)
      : 0;

  const sanitizedRoster = Array.isArray(obj.roster)
    ? obj.roster
        .slice(0, 200)
        .filter(
          (r): r is PickedStudentRef =>
            Boolean(
              r &&
                typeof r === 'object' &&
                !Array.isArray(r) &&
                typeof r.sid === 'string' &&
                typeof r.no === 'string' &&
                typeof r.nickname === 'string' &&
                r.sid.trim().length > 0 &&
                r.nickname.trim().length > 0,
            ),
        )
        .map((r) => ({
          sid: r.sid.trim().slice(0, 64),
          no: r.no.trim().slice(0, 10),
          nickname: r.nickname.trim().slice(0, 40),
        }))
    : undefined;

  return {
    schemaVersion: 3,
    savedAt: typeof obj.savedAt === 'number' && Number.isFinite(obj.savedAt) ? obj.savedAt : Date.now(),
    title: typeof obj.title === 'string' ? obj.title.slice(0, 100) : 'กระดานสอน GorClass AI',
    board: {
      pages,
      activePageIndex,
      sharedResource,
      presenter: null,
      coBoard: sanitizeCoBoardConfig(obj.board.coBoard),
      ...(obj.board.allowStudentTakeaway ? { allowStudentTakeaway: true } : {}),
    },
    notes: typeof obj.notes === 'string' ? obj.notes.slice(0, 5000) : '',
    answerKey: typeof obj.answerKey === 'string' ? obj.answerKey.slice(0, 2000) : '',
    roster: sanitizedRoster,
  };
}

export function downloadBoardProject(input: {
  title: string;
  board: CanvasBoardPayload;
  notes?: string;
  answerKey?: string;
  roster?: PickedStudentRef[];
}): void {
  const json = serializeBoardProject(input);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `gorclass-board-${new Date().toISOString().slice(0, 10)}.gorclass.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
