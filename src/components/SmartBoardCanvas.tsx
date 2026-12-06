import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { CopyPlus, Eye, MessageSquare, Trash2, X } from 'lucide-react';
import type { useStageSoundMeter } from '../hooks/useStageSoundMeter';
import {
  computeSelectionBounds,
  isItemSelectedByLasso,
  isStrokeSelectedByLasso,
  resizeSelection,
  translateSelection,
  type LassoSelectionState,
  type NormalizedBox,
} from '../lib/lassoEngine';
import {
  clampBoardCamera,
  computeBoardCameraTransform,
  computeBoardPinchCamera,
  computeBoardWheelCamera,
  computeResizedItemGeometry,
  convertStrokeToDrawingItem,
  isDarkHexColor,
  sanitizeHexColor,
  type ResizeHandleDirection,
} from '../lib/canvasHelpers';
import {
  computeConnectorGeometry,
  computeFrameCameraTransform,
  sanitizeConnectors,
  sanitizePresentationFrames,
} from '../lib/connectorEngine';
import { isSafeMediaImageSrc } from '../lib/mediaParser';
import {
  appendPointIfFarEnough,
  computeVelocityWidthFactor,
  normalizePoint,
  renderWhiteboardCanvas,
  upsertStroke,
} from '../lib/whiteboardEngine';
import {
  computeAlignmentGuides,
  findHitStrokeId,
  recognizeSmartInkStroke,
  type AlignmentGuideLine,
} from '../lib/smartInkEngine';
import type {
  ApprovedCommentItem,
  AttendanceDoc,
  BoardCameraState,
  CanvasConnector,
  CanvasItem,
  CanvasItemData,
  CanvasItemType,
  CanvasPage,
  LaserPointerState,
  PickedStudentRef,
  PresentationFrame,
  ResponseDoc,
  ScreenShadeState,
  SpotlightState,
  StudentPresenterRef,
  WhiteboardStroke,
  WhiteboardTool,
} from '../types';
import type { BoardContextMenuTarget } from './BoardContextMenu';
import { CanvasItemFrame } from './CanvasItemFrame';
import { CanvasWidgetContent } from './CanvasWidgetContent';

const VIRTUAL_BOARD_W = 1280;
const VIRTUAL_BOARD_H = 720;

export type BoardInteractionMode =
  | 'select'
  | 'pan'
  | 'draw'
  | 'text'
  | 'lasso'
  | 'laser'
  | 'connect';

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
  onCopyItem?: (id: string) => void;
  onDuplicateItem?: (id: string) => void;
  lassoSelection?: LassoSelectionState | null;
  onLassoSelectionChange?: (next: LassoSelectionState | null) => void;
  onTransformLassoSelection?: (
    nextStrokes: WhiteboardStroke[],
    nextItems: CanvasItem[],
    nextBounds: NormalizedBox,
    commitUndo: boolean,
    label?: string,
  ) => void;
  onDeleteLassoSelection?: () => void;
  onDuplicateLassoSelection?: () => void;
  onBoardContextMenu?: (target: BoardContextMenuTarget) => void;
  onStrokesChange?: (next: WhiteboardStroke[]) => void;
  onLaserChange?: (laser: LaserPointerState) => void;
  onShadeChange?: (shade: ScreenShadeState) => void;
  onSpotlightChange?: (spotlight: SpotlightState) => void;
  onStampCompassCircle?: (item: CanvasItem, radiusNorm: number) => void;
  smartPen?: boolean;
  stylusOnly?: boolean;
  onSmartShapeItem?: (
    kind: 'flowchart_process' | 'flowchart_decision',
    box: { x: number; y: number; w: number; h: number },
  ) => void;
  onConvertStrokeToItem?: (item: CanvasItem, strokeIdToRemove: string, switchToSelect: boolean) => void;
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
  onDropExternal?: (payload: {
    html: string;
    uriList: string;
    text: string;
    files: File[];
    nx: number;
    ny: number;
  }) => void;
  velocityInk?: boolean;
  onCreateConnector?: (fromId: string, toId: string, label?: string) => void;
  onUpdateConnector?: (id: string, patch: Partial<CanvasConnector>) => void;
  onDeleteConnector?: (id: string) => void;
  previewFrameZoom?: boolean;
  disableFrameCamera?: boolean;
  localCameraOverride?: BoardCameraState | null;
  onCameraChange?: (next: BoardCameraState) => void;
  onUpdateFrames?: (frames: PresentationFrame[]) => void;
  onSelectActiveFrame?: (frameId: string | null) => void;
  canvasElementRef?: React.MutableRefObject<HTMLCanvasElement | null>;
  boardContainerRef?: React.MutableRefObject<HTMLDivElement | null>;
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
  onCopyItem,
  onDuplicateItem,
  lassoSelection,
  onLassoSelectionChange,
  onTransformLassoSelection,
  onDeleteLassoSelection,
  onDuplicateLassoSelection,
  onBoardContextMenu,
  onStrokesChange,
  onLaserChange,
  onShadeChange,
  onSpotlightChange,
  onStampCompassCircle,
  smartPen = false,
  stylusOnly = false,
  onSmartShapeItem,
  onConvertStrokeToItem,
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
  onDropExternal,
  velocityInk = true,
  onCreateConnector,
  onUpdateConnector,
  onDeleteConnector,
  previewFrameZoom = false,
  disableFrameCamera = false,
  localCameraOverride = null,
  onCameraChange,
  onUpdateFrames,
  onSelectActiveFrame,
  canvasElementRef,
  boardContainerRef,
}: SmartBoardCanvasProps) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mirrorScale, setMirrorScale] = useState<number>(1);
  const [isExternalDragOver, setIsExternalDragOver] = useState(false);
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const connectSourcePortRef = useRef<'top' | 'right' | 'bottom' | 'left' | null>(null);
  const [selectedConnectorId, setSelectedConnectorId] = useState<string | null>(null);
  const lastInkTsRef = useRef<number>(0);
  const lastWidthFactorRef = useRef<number>(1);
  const lastFrameDragSyncRef = useRef<number>(0);
  const [previewFrameOverride, setPreviewFrameOverride] = useState<PresentationFrame | null>(null);
  const [previewCamera, setPreviewCamera] = useState<BoardCameraState | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [isBoardPanning, setIsBoardPanning] = useState(false);
  const [alignmentGuides, setAlignmentGuides] = useState<AlignmentGuideLine[]>([]);
  const alignmentClearTimerRef = useRef<number | null>(null);
  const [previewSpotlightGeom, setPreviewSpotlightGeom] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const spotlightTransformRef = useRef<{
    mode: 'move' | ResizeHandleDirection;
    pointerId: number;
    startX: number;
    startY: number;
    orig: { x: number; y: number; w: number; h: number };
    latest: { x: number; y: number; w: number; h: number };
  } | null>(null);
  const spacePressedRef = useRef(false);
  const lastCameraSyncRef = useRef<number>(0);
  const boardWheelSettleRef = useRef<number | null>(null);
  const boardTouchPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const boardPinchRef = useRef<{
    id1: number;
    id2: number;
    startP1: { x: number; y: number };
    startP2: { x: number; y: number };
    origCamera: BoardCameraState;
    latest: BoardCameraState;
  } | null>(null);
  const boardPanRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
    latest: BoardCameraState;
  } | null>(null);
  const frameDragRef = useRef<{
    id: string;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    orig: PresentationFrame;
    latest: PresentationFrame;
  } | null>(null);

  useEffect(() => {
    if (interactionMode !== 'connect') {
      setConnectSourceId(null);
    }
    if (interactionMode !== 'select' && interactionMode !== 'connect') {
      setSelectedConnectorId(null);
    }
  }, [interactionMode]);

  const [draftStroke, setDraftStroke] = useState<WhiteboardStroke | null>(null);
  const [lassoDraftPath, setLassoDraftPath] = useState<Array<[number, number]>>([]);
  const [lassoPreviewBox, setLassoPreviewBox] = useState<NormalizedBox | null>(null);
  const [commentPopups, setCommentPopups] = useState<BoardCommentPopup[]>([]);
  const seenPopupCommentIdsRef = useRef<Set<string>>(new Set());
  const popupPrimedRef = useRef(false);
  const popupTimersRef = useRef<Map<string, number>>(new Map());
  const isDrawingRef = useRef(false);
  const draftRef = useRef<WhiteboardStroke | null>(null);
  const lassoPathRef = useRef<Array<[number, number]>>([]);
  const lassoDragRef = useRef<{
    mode: 'move' | 'nw' | 'ne' | 'sw' | 'se';
    startX: number;
    startY: number;
    origBox: NormalizedBox;
    origStrokes: WhiteboardStroke[];
    origItems: CanvasItem[];
    strokeIds: Set<string>;
    itemIds: Set<string>;
  } | null>(null);
  const lastLiveSyncRef = useRef<number>(0);
  const lastLaserSyncRef = useRef<number>(0);
  const [previewShadeGeom, setPreviewShadeGeom] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const shadeTransformRef = useRef<{
    mode: 'move' | ResizeHandleDirection;
    pointerId: number;
    startX: number;
    startY: number;
    orig: { x: number; y: number; w: number; h: number };
    latest: { x: number; y: number; w: number; h: number };
  } | null>(null);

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

  const committedCamera = interactive
    ? localCameraOverride ?? clampBoardCamera(page.camera)
    : clampBoardCamera(page.camera);
  const activeCamera = previewCamera ?? committedCamera;
  const activeCameraRef = useRef<BoardCameraState>(activeCamera);
  activeCameraRef.current = activeCamera;
  const onCameraChangeRef = useRef(onCameraChange);
  onCameraChangeRef.current = onCameraChange;

  const safeFrames = sanitizePresentationFrames(page.frames).map((f) =>
    previewFrameOverride && previewFrameOverride.id === f.id ? previewFrameOverride : f,
  );
  const activeFrame =
    page.activeFrameId && !disableFrameCamera && (!interactive || previewFrameZoom)
      ? safeFrames.find((f) => f.id === page.activeFrameId) ?? null
      : null;
  const cameraTransform = activeFrame
    ? computeFrameCameraTransform(activeFrame, VIRTUAL_BOARD_W, VIRTUAL_BOARD_H)
    : computeBoardCameraTransform(activeCamera, VIRTUAL_BOARD_W, VIRTUAL_BOARD_H);

  const normalizeWorldPoint = useCallback((clientX: number, clientY: number): [number, number] => {
    const el = boardRef.current;
    if (!el) return [0.5, 0.5];
    const rect = el.getBoundingClientRect();
    const sx = (clientX - rect.left) / Math.max(1, rect.width);
    const sy = (clientY - rect.top) / Math.max(1, rect.height);
    const cam = activeCameraRef.current;
    const wx = Math.max(-4, Math.min(5, (sx - cam.panX) / Math.max(0.25, cam.zoom)));
    const wy = Math.max(-4, Math.min(5, (sy - cam.panY) / Math.max(0.25, cam.zoom)));
    return [Math.round(wx * 10000) / 10000, Math.round(wy * 10000) / 10000];
  }, []);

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
      renderWhiteboardCanvas(
        bgCtx,
        width,
        height,
        [],
        page.background,
        false,
        page.backgroundColor,
        cameraTransform,
      );
      bgCtx.restore();
    }

    const inkCtx = inkCanvas.getContext('2d');
    if (inkCtx) {
      inkCtx.save();
      inkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const combined = draftRef.current
        ? upsertStroke(page.strokes, draftRef.current)
        : page.strokes;
      renderWhiteboardCanvas(
        inkCtx,
        width,
        height,
        combined,
        page.background,
        true,
        undefined,
        cameraTransform,
      );
      inkCtx.restore();
    }
  }, [
    page.background,
    page.backgroundColor,
    page.strokes,
    canvasElementRef,
    cameraTransform.tx,
    cameraTransform.ty,
    cameraTransform.scale,
  ]);

  useEffect(() => {
    paintLayers();
  }, [paintLayers, draftStroke]);

  useEffect(() => {
    if (!interactive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      if (!spacePressedRef.current) {
        spacePressedRef.current = true;
        setSpacePressed(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      if (spacePressedRef.current) {
        spacePressedRef.current = false;
        setSpacePressed(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [interactive]);

  useEffect(() => {
    const outerEl = outerRef.current;
    if (!outerEl || !interactive) return;
    const onWheel = (e: WheelEvent) => {
      const commitCam = onCameraChangeRef.current;
      const boardEl = boardRef.current;
      if (!commitCam || !boardEl || e.deltaY === 0) return;
      e.preventDefault();
      const rect = boardEl.getBoundingClientRect();
      const fx = (e.clientX - rect.left) / Math.max(1, rect.width);
      const fy = (e.clientY - rect.top) / Math.max(1, rect.height);
      const next = computeBoardWheelCamera(activeCameraRef.current, e.deltaY, fx, fy, {
        deltaMode: e.deltaMode,
      });
      activeCameraRef.current = next;
      setPreviewCamera(next);
      const now = Date.now();
      if (now - lastCameraSyncRef.current >= 45) {
        lastCameraSyncRef.current = now;
        commitCam(next);
      }
      if (boardWheelSettleRef.current !== null) {
        window.clearTimeout(boardWheelSettleRef.current);
      }
      boardWheelSettleRef.current = window.setTimeout(() => {
        boardWheelSettleRef.current = null;
        commitCam(activeCameraRef.current);
        setPreviewCamera(null);
      }, 130);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2 || boardPinchRef.current) {
        e.preventDefault();
      }
    };
    const onGesture = (e: Event) => {
      e.preventDefault();
    };
    outerEl.addEventListener('wheel', onWheel, { passive: false });
    outerEl.addEventListener('touchmove', onTouchMove, { passive: false });
    outerEl.addEventListener('gesturestart', onGesture, { passive: false });
    outerEl.addEventListener('gesturechange', onGesture, { passive: false });
    return () => {
      outerEl.removeEventListener('wheel', onWheel);
      outerEl.removeEventListener('touchmove', onTouchMove);
      outerEl.removeEventListener('gesturestart', onGesture);
      outerEl.removeEventListener('gesturechange', onGesture);
      if (boardWheelSettleRef.current !== null) {
        window.clearTimeout(boardWheelSettleRef.current);
      }
    };
  }, [interactive]);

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
    if (!interactive || !inkCanvasRef.current || e.button !== 0 || spacePressedRef.current) return;
    if (stylusOnly && e.pointerType === 'touch') return;
    if (interactionMode === 'text') {
      e.preventDefault();
      const [nx, ny] = normalizeWorldPoint(e.clientX, e.clientY);
      onPlaceText?.(nx, ny);
      return;
    }
    if (interactionMode === 'lasso') {
      e.preventDefault();
      inkCanvasRef.current.setPointerCapture(e.pointerId);
      const pt = normalizeWorldPoint(e.clientX, e.clientY);
      onLassoSelectionChange?.(null);
      isDrawingRef.current = true;
      lassoPathRef.current = [pt];
      setLassoDraftPath([pt]);
      return;
    }
    if (interactionMode === 'laser') {
      e.preventDefault();
      inkCanvasRef.current.setPointerCapture(e.pointerId);
      const [nx, ny] = normalizeWorldPoint(e.clientX, e.clientY);
      isDrawingRef.current = true;
      onLaserChange?.({ x: nx, y: ny, active: true, ts: Date.now() });
      return;
    }

    if (interactionMode !== 'draw') return;
    e.preventDefault();
    const pt = normalizeWorldPoint(e.clientX, e.clientY);
    if (activeTool === 'stroke_eraser') {
      inkCanvasRef.current.setPointerCapture(e.pointerId);
      isDrawingRef.current = true;
      const hitId = findHitStrokeId(page.strokes, pt);
      if (hitId) {
        onStrokesChange?.(page.strokes.filter((s) => s.id !== hitId));
        return;
      }
      const hitDrawing = [...page.items]
        .reverse()
        .find(
          (it) =>
            it.type === 'drawing' &&
            !it.locked &&
            pt[0] >= it.x &&
            pt[0] <= it.x + it.w &&
            pt[1] >= it.y &&
            pt[1] <= it.y + it.h,
        );
      if (hitDrawing) {
        onDeleteItem?.(hitDrawing.id);
      }
      return;
    }
    const useVelocity = velocityInk && activeTool === 'pen';
    const nextStroke: WhiteboardStroke = {
      id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tool: activeTool,
      color: activeColor,
      width: activeWidth,
      points: [pt],
      ...(useVelocity ? { widths: [1] } : {}),
    };
    if (activeTool === 'fill') {
      onStrokesChange?.([...page.strokes, nextStroke]);
      return;
    }
    inkCanvasRef.current.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    lastInkTsRef.current = performance.now();
    lastWidthFactorRef.current = 1;
    draftRef.current = nextStroke;
    lastLiveSyncRef.current = Date.now();
    setDraftStroke(nextStroke);
  };

  const handleInkPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!interactive || !isDrawingRef.current || !inkCanvasRef.current) return;
    e.preventDefault();
    const pt = normalizeWorldPoint(e.clientX, e.clientY);

    if (interactionMode === 'lasso') {
      const next = appendPointIfFarEnough(lassoPathRef.current, pt, 0.008);
      if (next !== lassoPathRef.current) {
        lassoPathRef.current = next;
        setLassoDraftPath(next);
      }
      return;
    }

    if (interactionMode === 'laser') {
      const now = Date.now();
      if (now - lastLaserSyncRef.current >= 33) {
        lastLaserSyncRef.current = now;
        onLaserChange?.({ x: pt[0], y: pt[1], active: true, ts: now });
      }
      return;
    }

    if (interactionMode !== 'draw') return;
    if (activeTool === 'stroke_eraser') {
      const hitId = findHitStrokeId(page.strokes, pt);
      if (hitId) {
        onStrokesChange?.(page.strokes.filter((s) => s.id !== hitId));
        return;
      }
      const hitDrawing = [...page.items]
        .reverse()
        .find(
          (it) =>
            it.type === 'drawing' &&
            !it.locked &&
            pt[0] >= it.x &&
            pt[0] <= it.x + it.w &&
            pt[1] >= it.y &&
            pt[1] <= it.y + it.h,
        );
      if (hitDrawing) {
        onDeleteItem?.(hitDrawing.id);
      }
      return;
    }
    if (!draftRef.current) return;

    // Shape tools only keep start + current endpoint for crisp live preview
    const isShape =
      draftRef.current.tool === 'line' ||
      draftRef.current.tool === 'arrow' ||
      draftRef.current.tool === 'rect' ||
      draftRef.current.tool === 'circle';

    const prevPts = draftRef.current.points;
    const nextPoints = isShape
      ? [prevPts[0], pt]
      : appendPointIfFarEnough(prevPts, pt);

    if (!isShape && nextPoints === prevPts) return;

    let nextWidths = draftRef.current.widths;
    if (!isShape && velocityInk && draftRef.current.tool === 'pen' && Array.isArray(nextWidths)) {
      const nowPerf = performance.now();
      const prevPt = prevPts[prevPts.length - 1] ?? pt;
      const distNorm = Math.hypot(pt[0] - prevPt[0], pt[1] - prevPt[1]);
      const wf = computeVelocityWidthFactor(
        distNorm,
        nowPerf - lastInkTsRef.current,
        lastWidthFactorRef.current,
      );
      lastInkTsRef.current = nowPerf;
      lastWidthFactorRef.current = wf;
      nextWidths = [...nextWidths, wf];
    }

    const updated: WhiteboardStroke = {
      ...draftRef.current,
      points: nextPoints,
      ...(nextWidths ? { widths: nextWidths } : {}),
    };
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

    if (interactionMode === 'lasso') {
      const poly = lassoPathRef.current;
      lassoPathRef.current = [];
      setLassoDraftPath([]);
      if (poly.length >= 3) {
        const matchedStrokes = page.strokes.filter((s) => isStrokeSelectedByLasso(s, poly));
        const matchedItems = page.items.filter((it) => isItemSelectedByLasso(it, poly));
        const bounds = computeSelectionBounds(matchedStrokes, matchedItems);
        if (bounds && (matchedStrokes.length > 0 || matchedItems.length > 0)) {
          onLassoSelectionChange?.({
            strokeIds: matchedStrokes.map((s) => s.id),
            itemIds: matchedItems.map((it) => it.id),
            bounds,
          });
        } else {
          onLassoSelectionChange?.(null);
        }
      } else {
        onLassoSelectionChange?.(null);
      }
      return;
    }

    if (interactionMode === 'laser') {
      onLaserChange?.({ x: 0.5, y: 0.5, active: false, ts: Date.now() });
      return;
    }

    const finished = draftRef.current;
    draftRef.current = null;
    setDraftStroke(null);
    if (finished && finished.points.length > 0) {
      const maxZ = page.items.reduce((m, it) => Math.max(m, it.zIndex), 10);
      if (smartPen && finished.tool === 'pen') {
        const recognized = recognizeSmartInkStroke(finished.points);
        if (recognized) {
          if (recognized.kind === 'line' || recognized.kind === 'arrow' || recognized.kind === 'circle') {
            const converted: WhiteboardStroke = {
              ...finished,
              tool: recognized.kind,
              points: recognized.points,
              widths: undefined,
            };
            if (onConvertStrokeToItem) {
              onConvertStrokeToItem(
                convertStrokeToDrawingItem(converted, maxZ + 1),
                finished.id,
                true,
              );
              return;
            }
            onStrokesChange?.(upsertStroke(page.strokes, converted));
            return;
          }
          if (recognized.kind === 'diamond' || recognized.kind === 'rect') {
            if (onSmartShapeItem) {
              onStrokesChange?.(page.strokes.filter((s) => s.id !== finished.id));
              onSmartShapeItem(
                recognized.kind === 'diamond' ? 'flowchart_decision' : 'flowchart_process',
                recognized.box,
              );
              return;
            }
            if (recognized.kind === 'rect') {
              const converted: WhiteboardStroke = {
                ...finished,
                tool: 'rect',
                points: [
                  [recognized.box.x, recognized.box.y],
                  [recognized.box.x + recognized.box.w, recognized.box.y + recognized.box.h],
                ],
                widths: undefined,
              };
              if (onConvertStrokeToItem) {
                onConvertStrokeToItem(
                  convertStrokeToDrawingItem(converted, maxZ + 1),
                  finished.id,
                  true,
                );
                return;
              }
              onStrokesChange?.(upsertStroke(page.strokes, converted));
              return;
            }
          }
        }
      }
      if (onConvertStrokeToItem) {
        const isShapeTool =
          finished.tool === 'line' ||
          finished.tool === 'arrow' ||
          finished.tool === 'rect' ||
          finished.tool === 'circle';
        onConvertStrokeToItem(
          convertStrokeToDrawingItem(finished, maxZ + 1),
          finished.id,
          isShapeTool,
        );
        return;
      }
      onStrokesChange?.(upsertStroke(page.strokes, finished));
    }
  };

  const beginLassoTransform = (
    mode: 'move' | 'nw' | 'ne' | 'sw' | 'se',
    e: ReactPointerEvent<HTMLElement>,
  ) => {
    if (!interactive || !lassoSelection || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    lastLiveSyncRef.current = Date.now();
    lassoDragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origBox: { ...lassoSelection.bounds },
      origStrokes: page.strokes,
      origItems: page.items,
      strokeIds: new Set(lassoSelection.strokeIds),
      itemIds: new Set(lassoSelection.itemIds),
    };
  };

  const computeLassoTransformResult = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = lassoDragRef.current;
    const board = boardRef.current;
    if (!drag || !board) return null;
    const rect = board.getBoundingClientRect();
    const dx = (e.clientX - drag.startX) / Math.max(1, rect.width);
    const dy = (e.clientY - drag.startY) / Math.max(1, rect.height);

    if (drag.mode === 'move') {
      return translateSelection(
        drag.origStrokes,
        drag.origItems,
        drag.strokeIds,
        drag.itemIds,
        drag.origBox,
        dx,
        dy,
      );
    }

    const { origBox, mode } = drag;
    const minW = 0.04;
    const minH = 0.04;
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

    return resizeSelection(
      drag.origStrokes,
      drag.origItems,
      drag.strokeIds,
      drag.itemIds,
      origBox,
      { x: nx, y: ny, w: nw, h: nh },
    );
  };

  const moveLassoTransform = (e: ReactPointerEvent<HTMLElement>) => {
    const res = computeLassoTransformResult(e);
    if (!res) return;
    e.preventDefault();
    setLassoPreviewBox(res.bounds);
    const now = Date.now();
    if (now - lastLiveSyncRef.current >= 40) {
      lastLiveSyncRef.current = now;
      onTransformLassoSelection?.(res.strokes, res.items, res.bounds, false);
    }
  };

  const endLassoTransform = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = lassoDragRef.current;
    if (!drag) return;
    const moved = Math.abs(e.clientX - drag.startX) >= 2 || Math.abs(e.clientY - drag.startY) >= 2;
    const res = moved ? computeLassoTransformResult(e) : null;
    const label = drag.mode === 'move' ? 'ย้ายพื้นที่ที่เลือก' : 'ปรับขนาดพื้นที่ที่เลือก';
    lassoDragRef.current = null;
    setLassoPreviewBox(null);
    if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    }
    if (res) {
      onTransformLassoSelection?.(res.strokes, res.items, res.bounds, true, label);
    }
  };

  const handleBoardContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!interactive || !onBoardContextMenu || !boardRef.current) return;
    if (e.target instanceof Element && e.target.closest('input, textarea, select')) return;
    e.preventDefault();
    const [nx, ny] = normalizeWorldPoint(e.clientX, e.clientY);
    onBoardContextMenu({
      kind: 'canvas',
      clientX: e.clientX,
      clientY: e.clientY,
      nx,
      ny,
    });
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const types = Array.from(e.dataTransfer.types ?? []);
    const isInternalTool = types.includes('application/x-gorclass-tool') && Boolean(onDropTool);
    const isExternalPayload =
      Boolean(onDropExternal) &&
      (types.includes('Files') ||
        types.includes('text/html') ||
        types.includes('text/uri-list') ||
        types.includes('text/plain'));
    if (isInternalTool || isExternalPayload) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (isExternalPayload && !isExternalDragOver) {
        setIsExternalDragOver(true);
      }
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsExternalDragOver(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    setIsExternalDragOver(false);
    if (!interactive || !boardRef.current) return;
    const [nx, ny] = normalizeWorldPoint(e.clientX, e.clientY);
    const rawType = e.dataTransfer.getData('application/x-gorclass-tool') as CanvasItemType;
    if (rawType && onDropTool) {
      e.preventDefault();
      onDropTool(rawType, nx, ny);
      return;
    }
    if (onDropExternal) {
      const files = Array.from(e.dataTransfer.files ?? []);
      const html = e.dataTransfer.getData('text/html') ?? '';
      const uriList = e.dataTransfer.getData('text/uri-list') ?? '';
      const text = e.dataTransfer.getData('text/plain') ?? '';
      if (files.length > 0 || html || uriList || text.trim()) {
        e.preventDefault();
        onDropExternal({ html, uriList, text, files, nx, ny });
      }
    }
  };

  const validItemMap = new Map(page.items.map((it) => [it.id, it]));
  const safeConnectors = sanitizeConnectors(page.connectors, new Set(validItemMap.keys()));
  const selectedConnector = selectedConnectorId
    ? safeConnectors.find((c) => c.id === selectedConnectorId) ?? null
    : null;

  const beginFrameDrag = (
    mode: 'move' | 'resize',
    frame: PresentationFrame,
    e: ReactPointerEvent<HTMLElement>,
  ) => {
    if (!interactive || !onUpdateFrames || !boardRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    lastFrameDragSyncRef.current = Date.now();
    frameDragRef.current = {
      id: frame.id,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...frame },
      latest: { ...frame },
    };
  };

  const moveFrameDrag = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = frameDragRef.current;
    if (!drag || !interactive || !onUpdateFrames || !boardRef.current) return;
    const rect = boardRef.current.getBoundingClientRect();
    const dx = (e.clientX - drag.startX) / Math.max(1, rect.width);
    const dy = (e.clientY - drag.startY) / Math.max(1, rect.height);
    const updated: PresentationFrame =
      drag.mode === 'move'
        ? {
            ...drag.orig,
            x: Math.max(0, Math.min(1 - drag.orig.w, Math.round((drag.orig.x + dx) * 1000) / 1000)),
            y: Math.max(0, Math.min(1 - drag.orig.h, Math.round((drag.orig.y + dy) * 1000) / 1000)),
          }
        : {
            ...drag.orig,
            w: Math.max(0.15, Math.min(1 - drag.orig.x, Math.round((drag.orig.w + dx) * 1000) / 1000)),
            h: Math.max(0.15, Math.min(1 - drag.orig.y, Math.round((drag.orig.h + dy) * 1000) / 1000)),
          };
    drag.latest = updated;
    setPreviewFrameOverride(updated);
    const now = Date.now();
    if (now - lastFrameDragSyncRef.current >= 40) {
      lastFrameDragSyncRef.current = now;
      const nextFrames = safeFrames.map((f) => (f.id === drag.id ? updated : f));
      onUpdateFrames(sanitizePresentationFrames(nextFrames));
    }
  };

  const endFrameDrag = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = frameDragRef.current;
    if (!drag) return;
    frameDragRef.current = null;
    setPreviewFrameOverride(null);
    if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    }
    if (interactive && onUpdateFrames) {
      const nextFrames = safeFrames.map((f) => (f.id === drag.id ? drag.latest : f));
      onUpdateFrames(sanitizePresentationFrames(nextFrames));
    }
  };

  const inkCaptureActive =
    interactive &&
    (interactionMode === 'draw' ||
      interactionMode === 'text' ||
      interactionMode === 'lasso' ||
      interactionMode === 'laser');
  const activeLassoBounds = lassoPreviewBox ?? lassoSelection?.bounds ?? null;
  const lassoTotalCount = lassoSelection
    ? lassoSelection.strokeIds.length + lassoSelection.itemIds.length
    : 0;
  const showLaserDot = Boolean(laser?.active && Date.now() - laser.ts < 4000);

  const handleOuterPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!interactive || !onCameraChangeRef.current || !boardRef.current) return;

    if (e.pointerType === 'touch') {
      boardTouchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (boardTouchPointersRef.current.size === 2) {
        e.preventDefault();
        const entries = Array.from(boardTouchPointersRef.current.entries());
        const [id1, p1] = entries[0];
        const [id2, p2] = entries[1];
        boardPanRef.current = null;
        setIsBoardPanning(false);
        boardPinchRef.current = {
          id1,
          id2,
          startP1: p1,
          startP2: p2,
          origCamera: activeCameraRef.current,
          latest: activeCameraRef.current,
        };
        return;
      }
    }

    const wantPan =
      interactionMode === 'pan' ||
      e.button === 1 ||
      (e.button === 0 && spacePressedRef.current);
    if (!wantPan) return;

    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setIsBoardPanning(true);
    boardPanRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origPanX: activeCameraRef.current.panX,
      origPanY: activeCameraRef.current.panY,
      latest: activeCameraRef.current,
    };
  };

  const handleOuterPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!interactive || !onCameraChangeRef.current || !boardRef.current) return;

    if (e.pointerType === 'touch' && boardTouchPointersRef.current.has(e.pointerId)) {
      boardTouchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const pinch = boardPinchRef.current;
      if (pinch) {
        const currP1 = boardTouchPointersRef.current.get(pinch.id1);
        const currP2 = boardTouchPointersRef.current.get(pinch.id2);
        if (currP1 && currP2) {
          e.preventDefault();
          const rect = boardRef.current.getBoundingClientRect();
          const next = computeBoardPinchCamera(
            pinch.origCamera,
            pinch.startP1,
            pinch.startP2,
            currP1,
            currP2,
            rect.width,
            rect.height,
          );
          pinch.latest = next;
          activeCameraRef.current = next;
          setPreviewCamera(next);
          const now = Date.now();
          if (now - lastCameraSyncRef.current >= 45) {
            lastCameraSyncRef.current = now;
            onCameraChangeRef.current(next);
          }
          return;
        }
      }
    }

    const pan = boardPanRef.current;
    if (!pan || pan.pointerId !== e.pointerId) return;
    e.preventDefault();
    const rect = boardRef.current.getBoundingClientRect();
    const dx = (e.clientX - pan.startX) / Math.max(1, rect.width);
    const dy = (e.clientY - pan.startY) / Math.max(1, rect.height);
    const next = clampBoardCamera({
      ...activeCameraRef.current,
      panX: pan.origPanX + dx,
      panY: pan.origPanY + dy,
    });
    pan.latest = next;
    activeCameraRef.current = next;
    setPreviewCamera(next);
    const now = Date.now();
    if (now - lastCameraSyncRef.current >= 45) {
      lastCameraSyncRef.current = now;
      onCameraChangeRef.current(next);
    }
  };

  const handleOuterPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') {
      boardTouchPointersRef.current.delete(e.pointerId);
      const pinch = boardPinchRef.current;
      if (pinch && (pinch.id1 === e.pointerId || pinch.id2 === e.pointerId)) {
        boardPinchRef.current = null;
        onCameraChangeRef.current?.(pinch.latest);
        setPreviewCamera(null);
      }
    }

    const pan = boardPanRef.current;
    if (pan && pan.pointerId === e.pointerId) {
      boardPanRef.current = null;
      setIsBoardPanning(false);
      if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      }
      onCameraChangeRef.current?.(pan.latest);
      setPreviewCamera(null);
    }
  };

  return (
    <div
      ref={(el) => {
        outerRef.current = el;
        if (boardContainerRef) boardContainerRef.current = el;
      }}
      onPointerDown={handleOuterPointerDown}
      onPointerMove={handleOuterPointerMove}
      onPointerUp={handleOuterPointerUp}
      onPointerCancel={handleOuterPointerUp}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`relative aspect-video w-full overflow-hidden rounded-3xl border border-slate-800 bg-[#090D16] shadow-2xl select-none ${
        interactive ? 'touch-none' : ''
      } ${
        isBoardPanning
          ? 'cursor-grabbing'
          : interactionMode === 'pan' || spacePressed
            ? 'cursor-grab'
            : ''
      }`}
    >
      {isExternalDragOver && (
        <div className="pointer-events-none absolute inset-3 z-50 flex items-center justify-center rounded-2xl border-2 border-dashed border-cyan-400 bg-cyan-950/35 backdrop-blur-[2px]">
          <div className="rounded-xl border border-cyan-400/60 bg-slate-950/90 px-4 py-2 text-xs font-bold text-cyan-200 shadow-xl">
            วางรูปภาพ / วิดีโอ / ลิงก์ / ข้อความลงบนกระดาน
          </div>
        </div>
      )}
      {interactive && (interactionMode === 'connect' || Boolean(connectSourceId)) && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-50 -translate-x-1/2 rounded-full border border-cyan-400/60 bg-slate-950/90 px-3.5 py-1 text-[11px] font-bold text-cyan-200 shadow-xl">
          {connectSourceId
            ? 'คลิกกล่อง/วัตถุปลายทางเพื่อเชื่อมเส้น (คลิกพื้นที่ว่างเพื่อยกเลิก)'
            : 'โหมดโยงเส้น: คลิกวัตถุต้นทาง -> คลิกวัตถุปลายทาง'}
        </div>
      )}
      {/* Unified 1280x720 Virtual Stage scaled identically across Controller Tablet & Stage TV */}
      <div
        ref={boardRef}
        onPointerDown={(e) => {
          if (interactive && (interactionMode === 'select' || interactionMode === 'connect')) {
            if (e.target === boardRef.current) {
              onSelectItem?.(null);
              onLassoSelectionChange?.(null);
              setSelectedConnectorId(null);
              setConnectSourceId(null);
            }
          }
        }}
        onContextMenu={handleBoardContextMenu}
        style={{
          width: VIRTUAL_BOARD_W,
          height: VIRTUAL_BOARD_H,
          transform: `scale(${mirrorScale})`,
          transformOrigin: 'top left',
        }}
        className="relative overflow-hidden"
      >
        {/* Layer 1: Infinite Background & Educational Templates */}
        <canvas ref={bgCanvasRef} className="pointer-events-none absolute inset-0 z-0 h-full w-full" />
        {/* Infinite Camera Viewport Wrapper */}
        <div
          onPointerDown={(e) => {
            if (interactive && (interactionMode === 'select' || interactionMode === 'connect')) {
              if (e.target === e.currentTarget) {
                onSelectItem?.(null);
                onLassoSelectionChange?.(null);
                setSelectedConnectorId(null);
                setConnectSourceId(null);
              }
            }
          }}
          style={{
            width: VIRTUAL_BOARD_W,
            height: VIRTUAL_BOARD_H,
            transform: `translate(${cameraTransform.tx}px, ${cameraTransform.ty}px) scale(${cameraTransform.scale})`,
            transformOrigin: 'top left',
          }}
          className="relative z-10 h-full w-full"
        >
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

          {/* Phase 5 Presentation Frame Overlays (Controller Edit Mode Only, Never Stage) */}
          {interactive && !previewFrameZoom && safeFrames.length > 0 && (
            <div className="pointer-events-none absolute inset-0 z-[8]">
              {safeFrames.map((f, idx) => {
                const isFocused = page.activeFrameId === f.id;
                return (
                  <div
                    key={f.id}
                    style={{
                      left: `${f.x * 100}%`,
                      top: `${f.y * 100}%`,
                      width: `${f.w * 100}%`,
                      height: `${f.h * 100}%`,
                    }}
                    className={`pointer-events-none absolute rounded-2xl border-2 border-dashed ${
                      isFocused ? 'border-amber-400 bg-amber-500/5' : 'border-amber-400/55'
                    }`}
                  >
                    <div
                      onPointerDown={(e) => beginFrameDrag('move', f, e)}
                      onPointerMove={moveFrameDrag}
                      onPointerUp={endFrameDrag}
                      onPointerCancel={endFrameDrag}
                      className="pointer-events-auto inline-flex cursor-move items-center gap-1 rounded-br-xl rounded-tl-xl bg-amber-500/90 px-2 py-0.5 text-[10px] font-extrabold text-slate-950 shadow touch-none"
                    >
                      <span>เฟรม {idx + 1}:</span>
                      <input
                        type="text"
                        value={f.title}
                        onPointerDown={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          onUpdateFrames?.(
                            safeFrames.map((fr) =>
                              fr.id === f.id ? { ...fr, title: e.target.value.slice(0, 60) } : fr,
                            ),
                          )
                        }
                        className="w-24 bg-transparent text-[10px] font-bold text-slate-950 outline-none"
                      />
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => onSelectActiveFrame?.(isFocused ? null : f.id)}
                        title="โฟกัสเฟรมนี้บนจอ Stage"
                        className="rounded px-1 text-[9px] hover:bg-amber-600/40"
                      >
                        {isFocused ? 'ซ่อน' : 'ฉาย'}
                      </button>
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          if (page.activeFrameId === f.id) onSelectActiveFrame?.(null);
                          onUpdateFrames?.(safeFrames.filter((fr) => fr.id !== f.id));
                        }}
                        title="ลบเฟรม"
                        className="rounded px-0.5 hover:bg-rose-600 hover:text-white"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </div>
                    <div
                      onPointerDown={(e) => beginFrameDrag('resize', f, e)}
                      onPointerMove={moveFrameDrag}
                      onPointerUp={endFrameDrag}
                      onPointerCancel={endFrameDrag}
                      title="ลากปรับขนาดเฟรมนำเสนอ"
                      className="pointer-events-auto absolute bottom-0 right-0 h-4 w-4 cursor-nwse-resize rounded-tl-lg bg-amber-400/90 touch-none"
                    />
                  </div>
                );
              })}
            </div>
          )}

          {/* Phase 3 Smart Mind Map Connectors Layer */}
          {safeConnectors.length > 0 && (
            <svg
              viewBox={`0 0 ${VIRTUAL_BOARD_W} ${VIRTUAL_BOARD_H}`}
              className="pointer-events-none absolute inset-0 z-[9] h-full w-full"
            >
              {safeConnectors.map((conn) => {
                const fromItem = validItemMap.get(conn.fromId);
                const toItem = validItemMap.get(conn.toId);
                if (!fromItem || !toItem) return null;
                const geom = computeConnectorGeometry(fromItem, toItem, VIRTUAL_BOARD_W, VIRTUAL_BOARD_H);
                const isSel = interactive && selectedConnectorId === conn.id;
                const makeArrowPts = (px: number, py: number, ang: number) => {
                  const len = 13;
                  const p1x = px - len * Math.cos(ang - Math.PI / 6);
                  const p1y = py - len * Math.sin(ang - Math.PI / 6);
                  const p2x = px - len * Math.cos(ang + Math.PI / 6);
                  const p2y = py - len * Math.sin(ang + Math.PI / 6);
                  return `${px.toFixed(1)},${py.toFixed(1)} ${p1x.toFixed(1)},${p1y.toFixed(1)} ${p2x.toFixed(1)},${p2y.toFixed(1)}`;
                };
                return (
                  <g key={conn.id}>
                    <path
                      d={geom.pathD}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={18}
                      className={interactive && !inkCaptureActive ? 'pointer-events-auto cursor-pointer' : ''}
                      onClick={(e) => {
                        if (!interactive) return;
                        e.stopPropagation();
                        setSelectedConnectorId(conn.id);
                      }}
                    />
                    <path
                      d={geom.pathD}
                      fill="none"
                      stroke={isSel ? '#facc15' : conn.color}
                      strokeWidth={isSel ? 4.5 : 3}
                      strokeDasharray={conn.style === 'dashed' ? '9 6' : undefined}
                    />
                    {(conn.arrow === 'end' || conn.arrow === 'both') && (
                      <polygon
                        points={makeArrowPts(geom.ex, geom.ey, geom.endAngleRad)}
                        fill={isSel ? '#facc15' : conn.color}
                      />
                    )}
                    {conn.arrow === 'both' && (
                      <polygon
                        points={makeArrowPts(geom.sx, geom.sy, geom.startAngleRad + Math.PI)}
                        fill={isSel ? '#facc15' : conn.color}
                      />
                    )}
                    {conn.label && (
                      <g
                        transform={`translate(${geom.mx}, ${geom.my})`}
                        className={interactive && !inkCaptureActive ? 'pointer-events-auto cursor-pointer' : ''}
                        onClick={(e) => {
                          if (!interactive) return;
                          e.stopPropagation();
                          setSelectedConnectorId(conn.id);
                        }}
                      >
                        <rect
                          x={-Math.max(36, conn.label.length * 4.5 + 10)}
                          y={-12}
                          width={Math.max(72, conn.label.length * 9 + 20)}
                          height={24}
                          rx={8}
                          fill="rgba(15, 23, 42, 0.9)"
                          stroke={conn.color}
                          strokeWidth={1.5}
                        />
                        <text
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="#f8fafc"
                          fontSize="12"
                          fontWeight="bold"
                        >
                          {conn.label}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>
          )}

          {/* Selected Connector Quick Edit Pill (Controller Only) */}
          {interactive && selectedConnector && (() => {
            const fromIt = validItemMap.get(selectedConnector.fromId);
            const toIt = validItemMap.get(selectedConnector.toId);
            if (!fromIt || !toIt) return null;
            const geom = computeConnectorGeometry(fromIt, toIt, VIRTUAL_BOARD_W, VIRTUAL_BOARD_H);
            return (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                style={{
                  left: `${Math.max(10, Math.min(82, (geom.mx / VIRTUAL_BOARD_W) * 100))}%`,
                  top: `${Math.max(6, Math.min(84, (geom.my / VIRTUAL_BOARD_H) * 100))}%`,
                }}
                className="pointer-events-auto absolute z-40 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-xl border border-amber-400/60 bg-slate-950/95 px-2 py-1 text-[11px] text-slate-100 shadow-2xl backdrop-blur"
              >
                <input
                  type="text"
                  value={selectedConnector.label ?? ''}
                  placeholder="ป้ายบนเส้น..."
                  onChange={(e) =>
                    onUpdateConnector?.(selectedConnector.id, {
                      label: e.target.value.slice(0, 60),
                    })
                  }
                  className="w-24 rounded bg-slate-900 px-1.5 py-0.5 text-[11px] text-white outline-none focus:ring-1 focus:ring-cyan-400"
                />
                <button
                  type="button"
                  onClick={() =>
                    onUpdateConnector?.(selectedConnector.id, {
                      style: selectedConnector.style === 'dashed' ? 'solid' : 'dashed',
                    })
                  }
                  className="rounded bg-slate-800 px-1.5 py-0.5 font-bold hover:bg-slate-700"
                  title="สลับเส้นทึบ / เส้นประ"
                >
                  {selectedConnector.style === 'dashed' ? 'ประ' : 'ทึบ'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateConnector?.(selectedConnector.id, {
                      arrow:
                        selectedConnector.arrow === 'end'
                          ? 'both'
                          : selectedConnector.arrow === 'both'
                            ? 'none'
                            : 'end',
                    })
                  }
                  className="rounded bg-slate-800 px-1.5 py-0.5 font-bold hover:bg-slate-700"
                  title="สลับหัวลูกศร"
                >
                  {selectedConnector.arrow === 'both'
                    ? '↔'
                    : selectedConnector.arrow === 'none'
                      ? '—'
                      : '→'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteConnector?.(selectedConnector.id);
                    setSelectedConnectorId(null);
                  }}
                  className="rounded bg-rose-500/20 p-1 text-rose-300 hover:bg-rose-500/35"
                  title="ลบเส้นเชื่อม"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedConnectorId(null)}
                  className="rounded p-0.5 text-slate-400 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })()}

          {/* Active Student Presenter Pill on Mirror */}
          {presenter && (
            <div className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-full border border-emerald-400/45 bg-emerald-950/90 px-3.5 py-1 text-xs font-bold text-emerald-200 shadow-lg backdrop-blur">
              🎮 นักเรียนกำลังคุมจอ: #{presenter.no} {presenter.nickname}
            </div>
          )}

          {/* Layer 2: Freeform Media & Interactive Classroom Widgets (keep insertion order so zIndex changes never drop focus) */}
          <div className="absolute inset-0 z-10 pointer-events-none">
            {(() => {
              const maxStickyVotes = page.items.reduce(
                (m, it) => (it.data.kind === 'sticky' ? Math.max(m, it.data.data.votes) : m),
                0
              );
              const brainstormVotingOpen = Boolean(page.brainstorm?.votingOpen);
              const safeBgHex = sanitizeHexColor(page.backgroundColor);
              const isLightBoard = safeBgHex
                ? !isDarkHexColor(safeBgHex)
                : page.background !== 'dark';
              return page.items.map((item) => {
                const isTextItem = item.type === 'text';
                const isStickyItem = item.type === 'sticky';
                const isElementItem = item.type === 'element';
                const isDrawingItem = item.type === 'drawing';
                const isFramelessItem = isTextItem || isStickyItem || isElementItem || isDrawingItem;
                const autoHideChrome =
                  isFramelessItem ||
                  (item.data.kind === 'timer' && Boolean(item.data.data.isRunning));
                const isSelectedOrConnectSource =
                  selectedItemId === item.id || connectSourceId === item.id;
                return (
                  <CanvasItemFrame
                    key={item.id}
                    item={item}
                    interactive={interactive}
                    passThroughPointer={
                      inkCaptureActive ||
                      interactionMode === 'pan' ||
                      spacePressed ||
                      (interactive && previewFrameZoom)
                    }
                    autoHideChrome={autoHideChrome}
                    frameless={isFramelessItem}
                    isLightBoard={isLightBoard}
                    selected={isSelectedOrConnectSource}
                    isConnectSource={connectSourceId === item.id}
                    boardZoom={activeCamera.zoom}
                    boardRef={boardRef}
                    onChangeGeometry={(id, patch) => {
                      const movedOnly =
                        typeof patch.x === 'number' &&
                        typeof patch.y === 'number' &&
                        Math.abs((patch.w ?? item.w) - item.w) < 0.001 &&
                        Math.abs((patch.h ?? item.h) - item.h) < 0.001;
                      if (movedOnly && patch.x !== undefined && patch.y !== undefined) {
                        const snap = computeAlignmentGuides(
                          { id, x: patch.x, y: patch.y, w: patch.w ?? item.w, h: patch.h ?? item.h },
                          page.items,
                        );
                        setAlignmentGuides(snap.guides);
                        if (alignmentClearTimerRef.current !== null) {
                          window.clearTimeout(alignmentClearTimerRef.current);
                        }
                        alignmentClearTimerRef.current = window.setTimeout(() => {
                          setAlignmentGuides([]);
                        }, 600);
                        onUpdateItemGeometry?.(id, { ...patch, x: snap.x, y: snap.y });
                        return;
                      }
                      onUpdateItemGeometry?.(id, patch);
                    }}
                    onChangeViewport={(id, patch) => onUpdateItemViewport?.(id, patch)}
                    onSelect={(id) => {
                      if (interactive && (interactionMode === 'connect' || Boolean(connectSourceId))) {
                        if (!connectSourceId) {
                          connectSourcePortRef.current = null;
                          setConnectSourceId(id);
                        } else if (connectSourceId === id) {
                          connectSourcePortRef.current = null;
                          setConnectSourceId(null);
                        } else {
                          const srcItem = validItemMap.get(connectSourceId);
                          let autoLabel: string | undefined;
                          if (
                            srcItem?.data.kind === 'element' &&
                            srcItem.data.data.elementId === 'flowchart_decision'
                          ) {
                            if (connectSourcePortRef.current === 'bottom') {
                              autoLabel = srcItem.data.data.yesLabel || 'จริง';
                            } else if (connectSourcePortRef.current === 'right') {
                              autoLabel = srcItem.data.data.noLabel || 'เท็จ';
                            }
                          }
                          onCreateConnector?.(connectSourceId, id, autoLabel);
                          connectSourcePortRef.current = null;
                          setConnectSourceId(null);
                        }
                        return;
                      }
                      setSelectedConnectorId(null);
                      onSelectItem?.(id);
                    }}
                    onCopy={onCopyItem ? (id) => onCopyItem(id) : undefined}
                    onDuplicate={onDuplicateItem ? (id) => onDuplicateItem(id) : undefined}
                    onQuickConnect={
                      onCreateConnector
                        ? (id, port) => {
                            if (!connectSourceId) {
                              connectSourcePortRef.current = port;
                              setConnectSourceId(id);
                            } else if (connectSourceId === id) {
                              connectSourcePortRef.current = null;
                              setConnectSourceId(null);
                            } else {
                              const srcItem = validItemMap.get(connectSourceId);
                              let autoLabel: string | undefined;
                              if (
                                srcItem?.data.kind === 'element' &&
                                srcItem.data.data.elementId === 'flowchart_decision'
                              ) {
                                if (connectSourcePortRef.current === 'bottom') {
                                  autoLabel = srcItem.data.data.yesLabel || 'จริง';
                                } else if (connectSourcePortRef.current === 'right') {
                                  autoLabel = srcItem.data.data.noLabel || 'เท็จ';
                                }
                              }
                              onCreateConnector(connectSourceId, id, autoLabel);
                              connectSourcePortRef.current = null;
                              setConnectSourceId(null);
                            }
                          }
                        : undefined
                    }
                  onContextMenu={(id, ev) => {
                    if (!onBoardContextMenu || !boardRef.current) return;
                    const [nx, ny] = normalizeWorldPoint(ev.clientX, ev.clientY);
                    onBoardContextMenu({
                      kind: 'item',
                      itemId: id,
                      clientX: ev.clientX,
                      clientY: ev.clientY,
                      nx,
                      ny,
                    });
                  }}
                  onBringToFront={(id) => onBringItemToFront?.(id)}
                  onToggleLock={(id) => onToggleItemLock?.(id)}
                  onDelete={(id) => onDeleteItem?.(id)}
                >
                  <CanvasWidgetContent
                    item={item}
                    interactive={interactive}
                    isLightBoard={isLightBoard}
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
                    maxStickyVotes={maxStickyVotes}
                    brainstormVotingOpen={brainstormVotingOpen}
                    onUpdateData={(id, nextData) => onUpdateItemData?.(id, nextData)}
                    onSpinStudent={onSpinStudent}
                    onResetStudentPool={onResetStudentPool}
                    onClearActivityResponses={onClearActivityResponses}
                    onAwardPoint={onAwardPoint}
                    onStampCompassCircle={onStampCompassCircle}
                  />
                </CanvasItemFrame>
              );
            });
          })()}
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

      {/* Live Lasso Polygon Preview (Controller Only) */}
      {interactive && lassoDraftPath.length >= 2 && (
        <svg
          viewBox={`0 0 ${VIRTUAL_BOARD_W} ${VIRTUAL_BOARD_H}`}
          className="pointer-events-none absolute inset-0 z-25 h-full w-full"
        >
          <polygon
            points={lassoDraftPath
              .map(([px, py]) => `${px * VIRTUAL_BOARD_W},${py * VIRTUAL_BOARD_H}`)
              .join(' ')}
            fill="rgba(34, 211, 238, 0.14)"
            stroke="#22d3ee"
            strokeWidth={3}
            strokeDasharray="8 6"
          />
        </svg>
      )}

      {/* Interactive Lasso Selection Manipulation Box (Move / Resize / Duplicate / Delete — Controller Only) */}
      {interactive && activeLassoBounds && lassoTotalCount > 0 && (
        <div
          onPointerDown={(e) => beginLassoTransform('move', e)}
          onPointerMove={moveLassoTransform}
          onPointerUp={endLassoTransform}
          onPointerCancel={endLassoTransform}
          onContextMenu={(e) => {
            if (!onBoardContextMenu || !boardRef.current) return;
            e.preventDefault();
            e.stopPropagation();
            const rect = boardRef.current.getBoundingClientRect();
            const [nx, ny] = normalizePoint(e.clientX, e.clientY, rect);
            onBoardContextMenu({
              kind: 'lasso',
              clientX: e.clientX,
              clientY: e.clientY,
              nx,
              ny,
            });
          }}
          style={{
            left: `${activeLassoBounds.x * 100}%`,
            top: `${activeLassoBounds.y * 100}%`,
            width: `${activeLassoBounds.w * 100}%`,
            height: `${activeLassoBounds.h * 100}%`,
          }}
          className="pointer-events-auto absolute z-[28] cursor-move rounded-xl border-2 border-dashed border-cyan-400 bg-cyan-500/10 touch-none"
        >
          {/* Floating Lasso Quick Action Pill */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className={`absolute left-0 flex items-center gap-1 rounded-xl border border-cyan-400/50 bg-slate-950/95 px-2 py-1 text-[11px] font-bold text-slate-100 shadow-xl backdrop-blur ${
              activeLassoBounds.y < 0.08 ? '-bottom-9' : '-top-9'
            }`}
          >
            <span className="text-cyan-300">เลือก {lassoTotalCount} รายการ</span>
            {onDuplicateLassoSelection && (
              <button
                type="button"
                onClick={onDuplicateLassoSelection}
                title="ทำซ้ำพื้นที่ที่เลือก"
                className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 px-1.5 py-0.5 text-cyan-200 hover:bg-cyan-500/35"
              >
                <CopyPlus className="h-3 w-3" /> คัดลอก
              </button>
            )}
            {onDeleteLassoSelection && (
              <button
                type="button"
                onClick={onDeleteLassoSelection}
                title="ลบพื้นที่ที่เลือก (Del)"
                className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-1.5 py-0.5 text-rose-200 hover:bg-rose-500/35"
              >
                <Trash2 className="h-3 w-3" /> ลบ
              </button>
            )}
            <button
              type="button"
              onClick={() => onLassoSelectionChange?.(null)}
              title="ยกเลิกการเลือก"
              className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </div>

          {/* 4 Corner Resize Handles */}
          {(
            [
              { corner: 'nw', cls: '-left-1.5 -top-1.5 cursor-nwse-resize' },
              { corner: 'ne', cls: '-right-1.5 -top-1.5 cursor-nesw-resize' },
              { corner: 'sw', cls: '-left-1.5 -bottom-1.5 cursor-nesw-resize' },
              { corner: 'se', cls: '-right-1.5 -bottom-1.5 cursor-nwse-resize' },
            ] as const
          ).map(({ corner, cls }) => (
            <div
              key={corner}
              onPointerDown={(e) => beginLassoTransform(corner, e)}
              onPointerMove={moveLassoTransform}
              onPointerUp={endLassoTransform}
              onPointerCancel={endLassoTransform}
              title="ลากเพื่อย่อ/ขยายพื้นที่ที่เลือก"
              className={`absolute h-3.5 w-3.5 rounded-full border-2 border-white bg-cyan-400 shadow touch-none ${cls}`}
            />
          ))}
        </div>
      )}

      {showLaserDot && laser && (
        <div
          style={{ left: `${laser.x * 100}%`, top: `${laser.y * 100}%` }}
          className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2"
        >
          <span className="block h-5 w-5 rounded-full bg-rose-500 shadow-[0_0_24px_8px_rgba(244,63,94,0.85)] ring-2 ring-white" />
        </div>
      )}

      {/* Layer 4.5: Magnetic Alignment Guides (Controller Only) */}
      {interactive && alignmentGuides.length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-30">
          {alignmentGuides.map((g, idx) =>
            g.axis === 'x' ? (
              <div
                key={`gx-${idx}`}
                style={{ left: `${g.pos * 100}%` }}
                className="absolute inset-y-0 w-px border-l border-dashed border-cyan-400/90"
              />
            ) : (
              <div
                key={`gy-${idx}`}
                style={{ top: `${g.pos * 100}%` }}
                className="absolute inset-x-0 h-px border-t border-dashed border-cyan-400/90"
              />
            ),
          )}
        </div>
      )}

      {/* Layer 5: Spotlight Mode (ไฟฉายส่องจุดเน้นบนกระดาน) */}
      {page.spotlight?.enabled &&
        (() => {
          const sp = page.spotlight;
          const sx = previewSpotlightGeom?.x ?? sp.x;
          const sy = previewSpotlightGeom?.y ?? sp.y;
          const sw = previewSpotlightGeom?.w ?? sp.w;
          const sh = previewSpotlightGeom?.h ?? sp.h;
          const maskId = `spotlight-mask-${page.id}`;

          const beginSpotTransform = (
            mode: 'move' | ResizeHandleDirection,
            e: ReactPointerEvent<HTMLElement>,
          ) => {
            if (!interactive) return;
            e.preventDefault();
            e.stopPropagation();
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            const orig = { x: sx, y: sy, w: sw, h: sh };
            spotlightTransformRef.current = {
              mode,
              pointerId: e.pointerId,
              startX: e.clientX,
              startY: e.clientY,
              orig,
              latest: orig,
            };
          };

          const moveSpotTransform = (e: ReactPointerEvent<HTMLElement>) => {
            const st = spotlightTransformRef.current;
            if (!st || st.pointerId !== e.pointerId || !boardRef.current) return;
            e.preventDefault();
            e.stopPropagation();
            const rect = boardRef.current.getBoundingClientRect();
            const scale = Math.max(0.25, activeCamera.zoom);
            const dx = (e.clientX - st.startX) / (Math.max(1, rect.width) * scale);
            const dy = (e.clientY - st.startY) / (Math.max(1, rect.height) * scale);
            const nextGeom =
              st.mode === 'move'
                ? {
                    x: Math.max(-4, Math.min(5 - st.orig.w, Math.round((st.orig.x + dx) * 1000) / 1000)),
                    y: Math.max(-4, Math.min(5 - st.orig.h, Math.round((st.orig.y + dy) * 1000) / 1000)),
                    w: st.orig.w,
                    h: st.orig.h,
                  }
                : computeResizedItemGeometry(st.orig, st.mode, dx, dy, {
                    minW: 0.1,
                    minH: 0.1,
                    minX: -4,
                    minY: -4,
                    maxX: 5,
                    maxY: 5,
                  });
            st.latest = nextGeom;
            setPreviewSpotlightGeom(nextGeom);
            const now = Date.now();
            if (now - lastLiveSyncRef.current >= 40) {
              lastLiveSyncRef.current = now;
              onSpotlightChange?.({ enabled: true, shape: sp.shape, ...nextGeom });
            }
          };

          const endSpotTransform = (e: ReactPointerEvent<HTMLElement>) => {
            const st = spotlightTransformRef.current;
            if (!st || st.pointerId !== e.pointerId) return;
            spotlightTransformRef.current = null;
            setPreviewSpotlightGeom(null);
            if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
              (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
            }
            onSpotlightChange?.({ enabled: true, shape: sp.shape, ...st.latest });
          };

          return (
            <>
              {/* Dark surrounding mask */}
              <svg
                viewBox={`0 0 ${VIRTUAL_BOARD_W} ${VIRTUAL_BOARD_H}`}
                className="pointer-events-none absolute inset-0 z-30 h-full w-full overflow-visible"
              >
                <defs>
                  <mask id={maskId}>
                    <rect
                      x={-VIRTUAL_BOARD_W * 4}
                      y={-VIRTUAL_BOARD_H * 4}
                      width={VIRTUAL_BOARD_W * 9}
                      height={VIRTUAL_BOARD_H * 9}
                      fill="white"
                    />
                    {sp.shape === 'circle' ? (
                      <ellipse
                        cx={(sx + sw / 2) * VIRTUAL_BOARD_W}
                        cy={(sy + sh / 2) * VIRTUAL_BOARD_H}
                        rx={(sw / 2) * VIRTUAL_BOARD_W}
                        ry={(sh / 2) * VIRTUAL_BOARD_H}
                        fill="black"
                      />
                    ) : (
                      <rect
                        x={sx * VIRTUAL_BOARD_W}
                        y={sy * VIRTUAL_BOARD_H}
                        width={sw * VIRTUAL_BOARD_W}
                        height={sh * VIRTUAL_BOARD_H}
                        rx={18}
                        fill="black"
                      />
                    )}
                  </mask>
                </defs>
                <rect
                  x={-VIRTUAL_BOARD_W * 4}
                  y={-VIRTUAL_BOARD_H * 4}
                  width={VIRTUAL_BOARD_W * 9}
                  height={VIRTUAL_BOARD_H * 9}
                  fill={interactive ? 'rgba(2, 6, 23, 0.68)' : 'rgba(2, 6, 23, 0.9)'}
                  mask={`url(#${maskId})`}
                />
              </svg>

              {/* Interactive Spotlight Frame (Controller Only) */}
              {interactive && (
                <div
                  onPointerDown={(e) => beginSpotTransform('move', e)}
                  onPointerMove={moveSpotTransform}
                  onPointerUp={endSpotTransform}
                  onPointerCancel={endSpotTransform}
                  style={{
                    left: `${sx * 100}%`,
                    top: `${sy * 100}%`,
                    width: `${sw * 100}%`,
                    height: `${sh * 100}%`,
                  }}
                  className={`absolute z-30 cursor-grab active:cursor-grabbing border-2 border-amber-400/90 touch-none ${
                    sp.shape === 'circle' ? 'rounded-full' : 'rounded-2xl'
                  }`}
                >
                  <div
                    onPointerDown={(e) => e.stopPropagation()}
                    className="absolute -top-8 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-amber-400/60 bg-slate-950/95 px-2 py-0.5 text-[10px] font-bold text-amber-200 shadow-xl"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onSpotlightChange?.({
                          enabled: true,
                          shape: sp.shape === 'circle' ? 'rect' : 'circle',
                          x: sx,
                          y: sy,
                          w: sw,
                          h: sh,
                        })
                      }
                      className="rounded bg-amber-500/20 px-1.5 py-0.5 hover:bg-amber-500/35"
                    >
                      {sp.shape === 'circle' ? 'เปลี่ยนเป็นสี่เหลี่ยม' : 'เปลี่ยนเป็นวงกลม'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSpotlightChange?.({
                          enabled: false,
                          shape: sp.shape,
                          x: sx,
                          y: sy,
                          w: sw,
                          h: sh,
                        })
                      }
                      className="rounded p-0.5 text-slate-300 hover:bg-rose-500/30 hover:text-white"
                      title="ปิดสปอตไลท์"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>

                  {(
                    [
                      { dir: 'nw', cls: '-left-1.5 -top-1.5 cursor-nwse-resize' },
                      { dir: 'ne', cls: '-right-1.5 -top-1.5 cursor-nesw-resize' },
                      { dir: 'sw', cls: '-left-1.5 -bottom-1.5 cursor-nesw-resize' },
                      { dir: 'se', cls: '-right-1.5 -bottom-1.5 cursor-nwse-resize' },
                    ] as const
                  ).map(({ dir, cls }) => (
                    <div
                      key={dir}
                      onPointerDown={(e) => beginSpotTransform(dir, e)}
                      onPointerMove={moveSpotTransform}
                      onPointerUp={endSpotTransform}
                      onPointerCancel={endSpotTransform}
                      className={`absolute h-3.5 w-3.5 rounded-full border-2 border-white bg-amber-400 shadow touch-none ${cls}`}
                    />
                  ))}
                </div>
              )}
            </>
          );
        })()}

      {/* Layer 4: Screen Shade / Curtain (ม่านบังเฉลย — ย้ายและปรับขนาดอิสระ 8 ทิศทาง) */}
      {page.shade?.enabled &&
        (() => {
          const fallbackH = Math.max(0.06, Math.min(1, page.shade.heightRatio ?? 0.5));
          const sx = previewShadeGeom?.x ?? page.shade.x ?? 0;
          const sy = previewShadeGeom?.y ?? page.shade.y ?? 1 - fallbackH;
          const sw = previewShadeGeom?.w ?? page.shade.w ?? 1;
          const sh = previewShadeGeom?.h ?? page.shade.h ?? fallbackH;

          const beginShadeTransform = (
            mode: 'move' | ResizeHandleDirection,
            e: ReactPointerEvent<HTMLElement>,
          ) => {
            if (!interactive) return;
            e.preventDefault();
            e.stopPropagation();
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            const orig = { x: sx, y: sy, w: sw, h: sh };
            shadeTransformRef.current = {
              mode,
              pointerId: e.pointerId,
              startX: e.clientX,
              startY: e.clientY,
              orig,
              latest: orig,
            };
          };

          const moveShadeTransform = (e: ReactPointerEvent<HTMLElement>) => {
            const st = shadeTransformRef.current;
            if (!st || st.pointerId !== e.pointerId || !boardRef.current) return;
            e.preventDefault();
            e.stopPropagation();
            const rect = boardRef.current.getBoundingClientRect();
            const scale = Math.max(0.25, activeCamera.zoom);
            const dx = (e.clientX - st.startX) / (Math.max(1, rect.width) * scale);
            const dy = (e.clientY - st.startY) / (Math.max(1, rect.height) * scale);
            const nextGeom =
              st.mode === 'move'
                ? {
                    x: Math.max(-4, Math.min(5 - st.orig.w, Math.round((st.orig.x + dx) * 1000) / 1000)),
                    y: Math.max(-4, Math.min(5 - st.orig.h, Math.round((st.orig.y + dy) * 1000) / 1000)),
                    w: st.orig.w,
                    h: st.orig.h,
                  }
                : computeResizedItemGeometry(st.orig, st.mode, dx, dy, {
                    minW: 0.08,
                    minH: 0.06,
                    minX: -4,
                    minY: -4,
                    maxX: 5,
                    maxY: 5,
                  });
            st.latest = nextGeom;
            setPreviewShadeGeom(nextGeom);
            const now = Date.now();
            if (now - lastLiveSyncRef.current >= 40) {
              lastLiveSyncRef.current = now;
              onShadeChange?.({
                enabled: true,
                heightRatio: Math.max(0.06, Math.min(1, nextGeom.h)),
                ...nextGeom,
              });
            }
          };

          const endShadeTransform = (e: ReactPointerEvent<HTMLElement>) => {
            const st = shadeTransformRef.current;
            if (!st || st.pointerId !== e.pointerId) return;
            shadeTransformRef.current = null;
            setPreviewShadeGeom(null);
            if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
              (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
            }
            onShadeChange?.({
              enabled: true,
              heightRatio: Math.max(0.06, Math.min(1, st.latest.h)),
              ...st.latest,
            });
          };

          return (
            <div
              onPointerDown={(e) => {
                if (interactive) e.stopPropagation();
              }}
              style={{
                left: `${sx * 100}%`,
                top: `${sy * 100}%`,
                width: `${sw * 100}%`,
                height: `${sh * 100}%`,
                opacity: interactive ? 0.8 : 0.98,
              }}
              className="group/shade absolute z-30 flex flex-col justify-between rounded-xl border-2 border-cyan-400 bg-slate-950/95 shadow-2xl backdrop-blur-md"
            >
              {interactive ? (
                <>
                  {/* Draggable Header */}
                  <div
                    onPointerDown={(e) => beginShadeTransform('move', e)}
                    onPointerMove={moveShadeTransform}
                    onPointerUp={endShadeTransform}
                    onPointerCancel={endShadeTransform}
                    className="flex cursor-grab active:cursor-grabbing items-center justify-between gap-2 rounded-t-[10px] bg-cyan-500/20 px-2.5 py-1 text-[11px] font-bold text-cyan-200 touch-none"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <Eye className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">ม่านบังเฉลย (ลากย้าย / ปรับขนาด 8 ด้าน)</span>
                    </span>
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() =>
                        onShadeChange?.({
                          enabled: false,
                          heightRatio: Math.max(0.06, Math.min(1, sh)),
                          x: sx,
                          y: sy,
                          w: sw,
                          h: sh,
                        })
                      }
                      title="ปิดม่านบังเฉลย"
                      className="rounded p-0.5 text-cyan-200 hover:bg-rose-500/30 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Draggable Body */}
                  <div
                    onPointerDown={(e) => beginShadeTransform('move', e)}
                    onPointerMove={moveShadeTransform}
                    onPointerUp={endShadeTransform}
                    onPointerCancel={endShadeTransform}
                    className="flex flex-1 cursor-grab active:cursor-grabbing items-center justify-center px-3 text-center text-xs font-semibold text-slate-400 touch-none"
                  >
                    <span>ฝั่งครูกึ่งโปร่งใส • จอใหญ่เด็กมองไม่เห็น ({Math.round(sw * 100)}% × {Math.round(sh * 100)}%)</span>
                  </div>

                  {/* 8-Point Resize Handles */}
                  {(
                    [
                      { dir: 'n', cls: 'inset-x-3 -top-1 h-2 cursor-ns-resize' },
                      { dir: 's', cls: 'inset-x-3 -bottom-1 h-2 cursor-ns-resize' },
                      { dir: 'w', cls: 'inset-y-3 -left-1 w-2 cursor-ew-resize' },
                      { dir: 'e', cls: 'inset-y-3 -right-1 w-2 cursor-ew-resize' },
                      { dir: 'nw', cls: '-left-1.5 -top-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-full border-2 border-white bg-cyan-400' },
                      { dir: 'ne', cls: '-right-1.5 -top-1.5 h-3.5 w-3.5 cursor-nesw-resize rounded-full border-2 border-white bg-cyan-400' },
                      { dir: 'sw', cls: '-left-1.5 -bottom-1.5 h-3.5 w-3.5 cursor-nesw-resize rounded-full border-2 border-white bg-cyan-400' },
                      { dir: 'se', cls: '-right-1.5 -bottom-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-full border-2 border-white bg-cyan-400' },
                    ] as const
                  ).map(({ dir, cls }) => (
                    <div
                      key={dir}
                      onPointerDown={(e) => beginShadeTransform(dir, e)}
                      onPointerMove={moveShadeTransform}
                      onPointerUp={endShadeTransform}
                      onPointerCancel={endShadeTransform}
                      title="ลากเพื่อปรับขนาดม่านบังเฉลย"
                      className={`absolute z-40 touch-none ${cls}`}
                    />
                  ))}
                </>
              ) : (
                <div className="flex h-full items-center justify-center px-4 text-center text-lg font-bold text-slate-400">
                  ม่านบังคำตอบ (รอครูเปิดเฉลย)
                </div>
              )}
            </div>
          );
        })()}
        </div>

        {/* Layer 3: Full-Viewport Ink Drawing + Shapes + Laser Pointer (screen-locked for crisp zoom & infinite pan) */}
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
      </div>
    </div>
  );
}
