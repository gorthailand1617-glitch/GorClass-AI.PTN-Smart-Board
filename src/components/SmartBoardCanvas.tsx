import { useCallback, useEffect, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Eye, MessageSquare } from 'lucide-react';
import type { useStageSoundMeter } from '../hooks/useStageSoundMeter';
import { isSafeMediaImageSrc } from '../lib/mediaParser';
import {
  appendPointIfFarEnough,
  normalizePoint,
  renderWhiteboardCanvas,
  upsertStroke,
} from '../lib/whiteboardEngine';
import type {
  ApprovedCommentItem,
  AttendanceDoc,
  CanvasItem,
  CanvasItemData,
  CanvasItemType,
  CanvasPage,
  LaserPointerState,
  PickedStudentRef,
  ResponseDoc,
  ScreenShadeState,
  StudentPresenterRef,
  WhiteboardStroke,
  WhiteboardTool,
} from '../types';
import { CanvasItemFrame } from './CanvasItemFrame';
import { CanvasWidgetContent } from './CanvasWidgetContent';

const VIRTUAL_BOARD_W = 1280;
const VIRTUAL_BOARD_H = 720;

export type BoardInteractionMode = 'select' | 'draw' | 'text' | 'laser';

interface BoardCommentPopup {
  key: string;
  no: string;
  nickname: string;
  text: string;
}

interface SmartBoardCanvasProps {
  page: CanvasPage;
  laser?: LaserPointerState;
  presenter?: StudentPresenterRef | null;
  interactive: boolean;
  interactionMode?: BoardInteractionMode;
  activeTool?: WhiteboardTool;
  activeColor?: string;
  activeWidth?: number;
  pin: string;
  joinUrl: string;
  roster: PickedStudentRef[];
  pickedStudentIds: string[];
  attendance: AttendanceDoc[];
  activityResponses: ResponseDoc[];
  nowMs: number;
  stageSoundMeter?: ReturnType<typeof useStageSoundMeter>;
  slideDecks?: Record<string, Array<{ title: string; dataUrl: string }>>;
  selectedItemId?: string | null;
  autoFocusTextItemId?: string | null;
  onSelectItem?: (id: string | null) => void;
  onPlaceText?: (nx: number, ny: number) => void;
  onDuplicateItem?: (id: string) => void;
  onStrokesChange?: (next: WhiteboardStroke[]) => void;
  onLaserChange?: (laser: LaserPointerState) => void;
  onShadeChange?: (shade: ScreenShadeState) => void;
  onUpdateItemGeometry?: (id: string, patch: Partial<Pick<CanvasItem, 'x' | 'y' | 'w' | 'h'>>) => void;
  onUpdateItemViewport?: (id: string, patch: { zoom?: number; panX?: number; panY?: number }) => void;
  onBringItemToFront?: (id: string) => void;
  onToggleItemLock?: (id: string) => void;
  onDeleteItem?: (id: string) => void;
  onUpdateItemData?: (id: string, nextData: CanvasItemData) => void;
  onSpinStudent?: (itemId: string) => void;
  onResetStudentPool?: (itemId: string) => void;
  onClearActivityResponses?: (actId: string, sid?: string) => void;
  onAwardPoint?: (sid: string, delta: number) => void;
  onDropTool?: (type: CanvasItemType, nx: number, ny: number) => void;
  canvasElementRef?: React.MutableRefObject<HTMLCanvasElement | null>;
}

export function SmartBoardCanvas({
  page,
  laser,
  presenter,
  interactive,
  interactionMode = 'select',
  activeTool = 'pen',
  activeColor = '#22d3ee',
  activeWidth = 4,
  pin,
  joinUrl,
  roster,
  pickedStudentIds,
  attendance,
  activityResponses,
  nowMs,
  stageSoundMeter,
  slideDecks,
  selectedItemId,
  autoFocusTextItemId,
  onSelectItem,
  onPlaceText,
  onDuplicateItem,
  onStrokesChange,
  onLaserChange,
  onShadeChange,
  onUpdateItemGeometry,
  onUpdateItemViewport,
  onBringItemToFront,
  onToggleItemLock,
  onDeleteItem,
  onUpdateItemData,
  onSpinStudent,
  onResetStudentPool,
  onClearActivityResponses,
  onAwardPoint,
  onDropTool,
  canvasElementRef,
}: SmartBoardCanvasProps) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mirrorScale, setMirrorScale] = useState<number>(1);

  const [draftStroke, setDraftStroke] = useState<WhiteboardStroke | null>(null);
  const [commentPopups, setCommentPopups] = useState<BoardCommentPopup[]>([]);
  const seenPopupCommentIdsRef = useRef<Set<string>>(new Set());
  const popupPrimedRef = useRef(false);
  const popupTimersRef = useRef<Map<string, number>>(new Map());
  const isDrawingRef = useRef(false);
  const draftRef = useRef<WhiteboardStroke | null>(null);
  const lastLiveSyncRef = useRef<number>(0);
  const lastLaserSyncRef = useRef<number>(0);
  const shadeDragRef = useRef(false);

  // Clear popup dismissal timers ONLY on component unmount so page/widget updates don't cancel active popups
  useEffect(() => {
    const timers = popupTimersRef.current;
    return () => {
      for (const tid of timers.values()) {
        window.clearTimeout(tid);
      }
      timers.clear();
    };
  }, []);

  // Requirement 8: Auto-dismissing floating comment popups on board (`displayMode === 'popup'`)
  useEffect(() => {
    const popupComments: ApprovedCommentItem[] = [];
    for (const item of page.items) {
      if (item.data.kind === 'comment_wall' && item.data.data.displayMode === 'popup') {
        popupComments.push(...item.data.data.comments);
      }
    }

    if (!popupPrimedRef.current) {
      for (const c of popupComments) seenPopupCommentIdsRef.current.add(c.id);
      popupPrimedRef.current = true;
      return;
    }

    for (const c of popupComments) {
      if (!seenPopupCommentIdsRef.current.has(c.id)) {
        seenPopupCommentIdsRef.current.add(c.id);
        const key = `${c.id}-${c.ts}`;
        setCommentPopups((prev) =>
          [{ key, no: c.no, nickname: c.nickname, text: c.text }, ...prev].slice(0, 3),
        );
        const tid = window.setTimeout(() => {
          popupTimersRef.current.delete(key);
          setCommentPopups((prev) => prev.filter((p) => p.key !== key));
        }, 6000);
        popupTimersRef.current.set(key, tid);
      }
    }
  }, [page.items]);

  const paintLayers = useCallback(() => {
    const bgCanvas = bgCanvasRef.current;
    const inkCanvas = inkCanvasRef.current;
    if (!bgCanvas || !inkCanvas) return;

    if (canvasElementRef) {
      canvasElementRef.current = inkCanvas;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = VIRTUAL_BOARD_W;
    const height = VIRTUAL_BOARD_H;

    for (const c of [bgCanvas, inkCanvas]) {
      if (c.width !== Math.round(width * dpr) || c.height !== Math.round(height * dpr)) {
        c.width = Math.round(width * dpr);
        c.height = Math.round(height * dpr);
      }
    }

    const bgCtx = bgCanvas.getContext('2d');
    if (bgCtx) {
      bgCtx.save();
      bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderWhiteboardCanvas(bgCtx, width, height, [], page.background, false, page.backgroundColor);
      bgCtx.restore();
    }

    const inkCtx = inkCanvas.getContext('2d');
    if (inkCtx) {
      inkCtx.save();
      inkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const combined = draftRef.current
        ? upsertStroke(page.strokes, draftRef.current)
        : page.strokes;
      renderWhiteboardCanvas(inkCtx, width, height, combined, page.background, true);
      inkCtx.restore();
    }
  }, [page.background, page.backgroundColor, page.strokes, canvasElementRef]);

  useEffect(() => {
    paintLayers();
  }, [paintLayers, draftStroke]);

  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const updateScale = () => {
      const w = el.clientWidth;
      if (w > 0) setMirrorScale(w / VIRTUAL_BOARD_W);
    };
    updateScale();
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(updateScale);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const handleInkPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!interactive || !inkCanvasRef.current) return;
    if (interactionMode === 'text') {
      e.preventDefault();
      const rect = inkCanvasRef.current.getBoundingClientRect();
      const [nx, ny] = normalizePoint(e.clientX, e.clientY, rect);
      onPlaceText?.(nx, ny);
      return;
    }
    if (interactionMode === 'laser') {
      e.preventDefault();
      inkCanvasRef.current.setPointerCapture(e.pointerId);
      const rect = inkCanvasRef.current.getBoundingClientRect();
      const [nx, ny] = normalizePoint(e.clientX, e.clientY, rect);
      isDrawingRef.current = true;
      onLaserChange?.({ x: nx, y: ny, active: true, ts: Date.now() });
      return;
    }

    if (interactionMode !== 'draw') return;
    e.preventDefault();
    inkCanvasRef.current.setPointerCapture(e.pointerId);
    const rect = inkCanvasRef.current.getBoundingClientRect();
    const pt = normalizePoint(e.clientX, e.clientY, rect);
    const nextStroke: WhiteboardStroke = {
      id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tool: activeTool,
      color: activeColor,
      width: activeWidth,
      points: [pt],
    };
    isDrawingRef.current = true;
    draftRef.current = nextStroke;
    lastLiveSyncRef.current = Date.now();
    setDraftStroke(nextStroke);
  };

  const handleInkPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!interactive || !isDrawingRef.current || !inkCanvasRef.current) return;
    e.preventDefault();
    const rect = inkCanvasRef.current.getBoundingClientRect();
    const pt = normalizePoint(e.clientX, e.clientY, rect);

    if (interactionMode === 'laser') {
      const now = Date.now();
      if (now - lastLaserSyncRef.current >= 33) {
        lastLaserSyncRef.current = now;
        onLaserChange?.({ x: pt[0], y: pt[1], active: true, ts: now });
      }
      return;
    }

    if (interactionMode !== 'draw' || !draftRef.current) return;

    // Shape tools only keep start + current endpoint for crisp live preview
    const isShape =
      draftRef.current.tool === 'line' ||
      draftRef.current.tool === 'arrow' ||
      draftRef.current.tool === 'rect' ||
      draftRef.current.tool === 'circle';

    const nextPoints = isShape
      ? [draftRef.current.points[0], pt]
      : appendPointIfFarEnough(draftRef.current.points, pt);

    if (!isShape && nextPoints === draftRef.current.points) return;

    const updated: WhiteboardStroke = { ...draftRef.current, points: nextPoints };
    draftRef.current = updated;
    setDraftStroke(updated);

    const now = Date.now();
    if (now - lastLiveSyncRef.current >= 45) {
      lastLiveSyncRef.current = now;
      onStrokesChange?.(upsertStroke(page.strokes, updated));
    }
  };

  const handleInkPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!interactive || !isDrawingRef.current) return;
    isDrawingRef.current = false;
    if (inkCanvasRef.current?.hasPointerCapture(e.pointerId)) {
      inkCanvasRef.current.releasePointerCapture(e.pointerId);
    }

    if (interactionMode === 'laser') {
      onLaserChange?.({ x: 0.5, y: 0.5, active: false, ts: Date.now() });
      return;
    }

    const finished = draftRef.current;
    draftRef.current = null;
    setDraftStroke(null);
    if (finished && finished.points.length > 0) {
      onStrokesChange?.(upsertStroke(page.strokes, finished));
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!interactive || !onDropTool) return;
    if (e.dataTransfer.types.includes('application/x-gorclass-tool')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    if (!interactive || !onDropTool || !boardRef.current) return;
    const rawType = e.dataTransfer.getData('application/x-gorclass-tool') as CanvasItemType;
    if (!rawType) return;
    e.preventDefault();
    const rect = boardRef.current.getBoundingClientRect();
    const [nx, ny] = normalizePoint(e.clientX, e.clientY, rect);
    onDropTool(rawType, nx, ny);
  };

  const inkCaptureActive =
    interactive &&
    (interactionMode === 'draw' || interactionMode === 'text' || interactionMode === 'laser');
  const showLaserDot = Boolean(laser?.active && Date.now() - laser.ts < 4000);

  return (
    <div
      ref={outerRef}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      className="relative aspect-video w-full overflow-hidden rounded-3xl border border-slate-800 bg-[#090D16] shadow-2xl select-none"
    >
      {/* Unified 1280x720 Virtual Stage scaled identically across Controller Tablet & Stage TV */}
      <div
        ref={boardRef}
        onPointerDown={(e) => {
          if (interactive && interactionMode === 'select' && e.target === boardRef.current) {
            onSelectItem?.(null);
          }
        }}
        style={{
          width: VIRTUAL_BOARD_W,
          height: VIRTUAL_BOARD_H,
          transform: `scale(${mirrorScale})`,
          transformOrigin: 'top left',
        }}
        className="relative overflow-hidden"
      >
        {/* Layer 1: Background & Educational Templates */}
        <canvas ref={bgCanvasRef} className="pointer-events-none absolute inset-0 z-0 h-full w-full" />
        {page.backgroundImage && isSafeMediaImageSrc(page.backgroundImage) && (
          <img
            src={page.backgroundImage}
            alt=""
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 z-[1] h-full w-full ${
              page.backgroundFit === 'contain' ? 'object-contain' : 'object-cover'
            }`}
          />
        )}

        {/* Active Student Presenter Pill on Mirror */}
        {presenter && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-full border border-emerald-400/45 bg-emerald-950/90 px-3.5 py-1 text-xs font-bold text-emerald-200 shadow-lg backdrop-blur">
            🎮 นักเรียนกำลังคุมจอ: #{presenter.no} {presenter.nickname}
          </div>
        )}

        {/* Layer 2: Freeform Media & Interactive Classroom Widgets (keep insertion order so zIndex changes never drop focus) */}
        <div className="absolute inset-0 z-10 pointer-events-none">
          {page.items.map((item) => {
            const isTextItem = item.type === 'text';
            const autoHideChrome =
              isTextItem ||
              (item.data.kind === 'timer' && Boolean(item.data.data.isRunning));
            return (
              <CanvasItemFrame
                key={item.id}
                item={item}
                interactive={interactive}
                passThroughPointer={inkCaptureActive}
                autoHideChrome={autoHideChrome}
                frameless={isTextItem}
                selected={selectedItemId === item.id}
                boardRef={boardRef}
                onChangeGeometry={(id, patch) => onUpdateItemGeometry?.(id, patch)}
                onChangeViewport={(id, patch) => onUpdateItemViewport?.(id, patch)}
                onSelect={(id) => onSelectItem?.(id)}
                onDuplicate={isTextItem && onDuplicateItem ? (id) => onDuplicateItem(id) : undefined}
                onBringToFront={(id) => onBringItemToFront?.(id)}
                onToggleLock={(id) => onToggleItemLock?.(id)}
                onDelete={(id) => onDeleteItem?.(id)}
              >
            <CanvasWidgetContent
              item={item}
              interactive={interactive}
              pin={pin}
              joinUrl={joinUrl}
              roster={roster}
              pickedStudentIds={pickedStudentIds}
              attendance={attendance}
              activityResponses={activityResponses}
              nowMs={nowMs}
              stageSoundMeter={stageSoundMeter}
              slideDecks={slideDecks}
              autoFocusTextItemId={autoFocusTextItemId}
              onUpdateData={(id, nextData) => onUpdateItemData?.(id, nextData)}
              onSpinStudent={onSpinStudent}
              onResetStudentPool={onResetStudentPool}
              onClearActivityResponses={onClearActivityResponses}
              onAwardPoint={onAwardPoint}
            />
            </CanvasItemFrame>
          );
        })}
      </div>

      {/* Auto-dismissing Floating Comment Popups on Stage & Controller */}
      {commentPopups.length > 0 && (
        <div className="pointer-events-none absolute bottom-4 right-4 z-30 flex w-80 max-w-[44%] flex-col gap-2">
          {commentPopups.map((popup) => (
            <div
              key={popup.key}
              className="animate-spotlight rounded-2xl border border-indigo-400/60 bg-slate-950/92 px-3.5 py-2.5 shadow-2xl backdrop-blur-md"
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-300">
                <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                <span>
                  #{popup.no} {popup.nickname}
                </span>
              </div>
              <p className="mt-1 line-clamp-3 text-sm font-medium text-white">{popup.text}</p>
            </div>
          ))}
        </div>
      )}

      {/* Layer 3: Full-Board Ink Drawing + Shapes + Laser Pointer */}
      <canvas
        ref={inkCanvasRef}
        onPointerDown={handleInkPointerDown}
        onPointerMove={handleInkPointerMove}
        onPointerUp={handleInkPointerUp}
        onPointerCancel={handleInkPointerUp}
        className={`absolute inset-0 z-20 h-full w-full ${
          inkCaptureActive
            ? `pointer-events-auto ${interactionMode === 'text' ? 'cursor-text' : 'cursor-crosshair'} touch-none`
            : 'pointer-events-none'
        }`}
      />

      {showLaserDot && laser && (
        <div
          style={{ left: `${laser.x * 100}%`, top: `${laser.y * 100}%` }}
          className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2"
        >
          <span className="block h-5 w-5 rounded-full bg-rose-500 shadow-[0_0_24px_8px_rgba(244,63,94,0.85)] ring-2 ring-white" />
        </div>
      )}

      {/* Layer 4: Screen Shade / Curtain (ม่านบังเฉลย) */}
      {page.shade?.enabled && (
        <div
          style={{
            height: `${Math.max(10, Math.min(100, page.shade.heightRatio * 100))}%`,
            opacity: interactive ? 0.82 : 0.98,
          }}
          className="absolute inset-x-0 bottom-0 z-30 flex flex-col justify-between border-t-4 border-cyan-400 bg-slate-950/95 backdrop-blur-md transition-all duration-75"
        >
          {interactive ? (
            <div
              onPointerDown={(e) => {
                e.preventDefault();
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                shadeDragRef.current = true;
              }}
              onPointerMove={(e) => {
                if (!shadeDragRef.current || !boardRef.current) return;
                const rect = boardRef.current.getBoundingClientRect();
                const ratioFromBottom = 1 - (e.clientY - rect.top) / Math.max(1, rect.height);
                onShadeChange?.({
                  enabled: true,
                  heightRatio: Math.max(0.1, Math.min(0.95, Math.round(ratioFromBottom * 100) / 100)),
                });
              }}
              onPointerUp={(e) => {
                shadeDragRef.current = false;
                if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
                  (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
                }
              }}
              className="flex cursor-ns-resize items-center justify-center gap-2 bg-cyan-500/20 py-1.5 text-xs font-bold text-cyan-200 touch-none"
            >
              <Eye className="h-3.5 w-3.5" />
              ลากขึ้น-ลงเพื่อเปิด/ปิดม่านบังเฉลย ({Math.round((1 - page.shade.heightRatio) * 100)}% ที่เปิดให้เด็กเห็น)
            </div>
          ) : (
            <div className="flex h-full items-center justify-center text-lg font-bold text-slate-500">
              ม่านบังคำตอบ (รอครูเปิดทีละส่วน)
            </div>
          )}
        </div>
      )}
      </div>
    </div>
  );
}
