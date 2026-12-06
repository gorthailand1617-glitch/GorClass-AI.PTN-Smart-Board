import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  ArrowUpToLine,
  Copy,
  CopyPlus,
  GripHorizontal,
  Lock,
  Maximize2,
  Minimize2,
  Trash2,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { CanvasItem } from '../types';
import {
  clampItemPan,
  clampItemZoom,
  computePinchViewport,
  computeResizedItemGeometry,
  computeWheelViewport,
  type ResizeHandleDirection,
} from '../lib/canvasHelpers';

const RESIZE_HANDLES: ReadonlyArray<{
  dir: ResizeHandleDirection;
  containerCls: string;
  indicatorCls: string;
}> = [
  {
    dir: 'n',
    containerCls: 'inset-x-10 top-0 h-2.5 cursor-ns-resize items-start justify-center pt-[1px]',
    indicatorCls: 'h-1.5 w-10 rounded-full bg-cyan-400/85',
  },
  {
    dir: 's',
    containerCls: 'inset-x-8 bottom-0 h-4 cursor-ns-resize items-end justify-center pb-[2px]',
    indicatorCls: 'h-1.5 w-10 rounded-full bg-cyan-400/85',
  },
  {
    dir: 'w',
    containerCls: 'inset-y-8 left-0 w-4 cursor-ew-resize items-center justify-start pl-[2px]',
    indicatorCls: 'h-10 w-1.5 rounded-full bg-cyan-400/85',
  },
  {
    dir: 'e',
    containerCls: 'inset-y-8 right-0 w-4 cursor-ew-resize items-center justify-end pr-[2px]',
    indicatorCls: 'h-10 w-1.5 rounded-full bg-cyan-400/85',
  },
  {
    dir: 'nw',
    containerCls: 'top-0 left-0 h-7 w-7 cursor-nwse-resize items-start justify-start p-1',
    indicatorCls: 'h-3 w-3 rounded-tl border-t-[3px] border-l-[3px] border-cyan-400/95',
  },
  {
    dir: 'ne',
    containerCls: 'top-0 right-0 h-7 w-7 cursor-nesw-resize items-start justify-end p-1',
    indicatorCls: 'h-3 w-3 rounded-tr border-t-[3px] border-r-[3px] border-cyan-400/95',
  },
  {
    dir: 'sw',
    containerCls: 'bottom-0 left-0 h-7 w-7 cursor-nesw-resize items-end justify-start p-1',
    indicatorCls: 'h-3 w-3 rounded-bl border-b-[3px] border-l-[3px] border-cyan-400/95',
  },
  {
    dir: 'se',
    containerCls: 'bottom-0 right-0 h-7 w-7 cursor-nwse-resize items-end justify-end p-1',
    indicatorCls: 'h-3 w-3 rounded-br border-b-[3px] border-r-[3px] border-cyan-400/95',
  },
];

interface CanvasItemFrameProps {
  item: CanvasItem;
  interactive: boolean;
  passThroughPointer: boolean;
  autoHideChrome?: boolean;
  frameless?: boolean;
  isLightBoard?: boolean;
  selected?: boolean;
  isConnectSource?: boolean;
  boardZoom?: number;
  boardRef: React.RefObject<HTMLDivElement | null>;
  onChangeGeometry: (id: string, patch: Partial<Pick<CanvasItem, 'x' | 'y' | 'w' | 'h'>>) => void;
  onChangeViewport?: (id: string, patch: { zoom?: number; panX?: number; panY?: number }) => void;
  onSelect?: (id: string) => void;
  onCopy?: (id: string) => void;
  onDuplicate?: (id: string) => void;
  onQuickConnect?: (id: string, port: 'top' | 'right' | 'bottom' | 'left') => void;
  onContextMenu?: (id: string, e: ReactMouseEvent<HTMLDivElement>) => void;
  onBringToFront: (id: string) => void;
  onToggleLock: (id: string) => void;
  onDelete: (id: string) => void;
  children: ReactNode;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest('button, input, textarea, select, a, iframe, [data-no-pan="true"]'),
  );
}

function hasScrollableAncestor(
  target: EventTarget | null,
  boundary: HTMLElement,
  deltaY: number
): boolean {
  let el: Element | null = target instanceof Element ? target : null;
  while (el && el !== boundary) {
    const overflowY = window.getComputedStyle(el).overflowY;
    const canScrollY =
      overflowY === 'auto' ||
      overflowY === 'scroll' ||
      overflowY === 'overlay' ||
      el.tagName === 'TEXTAREA';
    if (canScrollY && el.scrollHeight > el.clientHeight + 1) {
      if (deltaY < 0 && el.scrollTop > 0) return true;
      if (deltaY > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true;
    }
    el = el.parentElement;
  }
  return false;
}

export function CanvasItemFrame({
  item,
  interactive,
  passThroughPointer,
  autoHideChrome = false,
  frameless = false,
  isLightBoard = false,
  selected = false,
  isConnectSource = false,
  boardZoom = 1,
  boardRef,
  onChangeGeometry,
  onChangeViewport,
  onSelect,
  onCopy,
  onDuplicate,
  onQuickConnect,
  onContextMenu,
  onBringToFront,
  onToggleLock,
  onDelete,
  children,
}: CanvasItemFrameProps) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [prevGeom, setPrevGeom] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [previewGeom, setPreviewGeom] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [previewZoom, setPreviewZoom] = useState<number | null>(null);
  const [previewPan, setPreviewPan] = useState<{ panX: number; panY: number } | null>(null);
  const lastSyncRef = useRef<number>(0);
  const lastPinchSyncRef = useRef<number>(0);
  const wheelSettleTimerRef = useRef<number | null>(null);
  const activeTouchPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    id1: number;
    id2: number;
    startP1: { x: number; y: number };
    startP2: { x: number; y: number };
    origZoom: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);
  const dragRef = useRef<{
    mode: 'drag' | 'resize' | 'pan';
    direction?: ResizeHandleDirection;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);

  const activeGeom = previewGeom ?? { x: item.x, y: item.y, w: item.w, h: item.h };
  const isMaximized =
    activeGeom.x <= 0.02 && activeGeom.y <= 0.02 && activeGeom.w >= 0.96 && activeGeom.h >= 0.95;
  const zoom = clampItemZoom(item.zoom);
  const basePanX = clampItemPan(item.panX);
  const basePanY = clampItemPan(item.panY);
  const activeZoom = previewZoom ?? zoom;
  const activePanX = previewPan ? previewPan.panX : basePanX;
  const activePanY = previewPan ? previewPan.panY : basePanY;
  const canZoomContent =
    interactive &&
    !passThroughPointer &&
    item.type !== 'text' &&
    item.type !== 'sticky' &&
    Boolean(onChangeViewport);
  const canPanContent =
    canZoomContent && (activeZoom !== 1 || item.type === 'image' || item.type === 'pdf_slide');

  const latestViewportRef = useRef<{ zoom: number; panX: number; panY: number }>({
    zoom,
    panX: basePanX,
    panY: basePanY,
  });
  if (
    previewZoom === null &&
    previewPan === null &&
    !pinchRef.current &&
    dragRef.current?.mode !== 'pan'
  ) {
    latestViewportRef.current = { zoom, panX: basePanX, panY: basePanY };
  }

  const callbacksRef = useRef({
    itemId: item.id,
    onChangeViewport,
    passThroughPointer,
  });
  callbacksRef.current = {
    itemId: item.id,
    onChangeViewport,
    passThroughPointer,
  };

  const clearWheelSettleTimer = () => {
    if (wheelSettleTimerRef.current !== null) {
      window.clearTimeout(wheelSettleTimerRef.current);
      wheelSettleTimerRef.current = null;
    }
  };

  useEffect(() => {
    const frameEl = frameRef.current;
    const viewportEl = viewportRef.current;
    if (!frameEl || !interactive || item.type === 'text' || item.type === 'sticky' || !onChangeViewport) return;

    const onNativeWheel = (e: WheelEvent) => {
      const { itemId, onChangeViewport: commitViewport, passThroughPointer: passThrough } =
        callbacksRef.current;
      if (passThrough || !commitViewport || e.deltaY === 0) return;
      if (e.ctrlKey || e.metaKey) return;
      if (e.target instanceof Element && e.target.closest('select')) return;
      if (hasScrollableAncestor(e.target, frameEl, e.deltaY)) return;

      e.preventDefault();
      e.stopPropagation();

      const targetBox = (viewportEl ?? frameEl).getBoundingClientRect();
      const focalNormX =
        targetBox.width > 0
          ? (e.clientX - (targetBox.left + targetBox.width / 2)) / targetBox.width
          : 0;
      const focalNormY =
        targetBox.height > 0
          ? (e.clientY - (targetBox.top + targetBox.height / 2)) / targetBox.height
          : 0;

      const next = computeWheelViewport(latestViewportRef.current, e.deltaY, {
        ctrlKey: e.ctrlKey || e.metaKey,
        deltaMode: e.deltaMode,
        focalNormX,
        focalNormY,
      });

      latestViewportRef.current = next;
      setPreviewZoom(next.zoom);
      setPreviewPan({ panX: next.panX, panY: next.panY });

      const now = Date.now();
      if (now - lastSyncRef.current >= 33) {
        lastSyncRef.current = now;
        commitViewport(itemId, next);
      }

      clearWheelSettleTimer();
      wheelSettleTimerRef.current = window.setTimeout(() => {
        wheelSettleTimerRef.current = null;
        if (pinchRef.current || dragRef.current?.mode === 'pan') return;
        commitViewport(callbacksRef.current.itemId, latestViewportRef.current);
        setPreviewZoom(null);
        setPreviewPan(null);
      }, 140);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!callbacksRef.current.passThroughPointer && e.touches.length >= 2) {
        e.preventDefault();
      }
    };

    const onGesture = (e: Event) => {
      if (!callbacksRef.current.passThroughPointer) {
        e.preventDefault();
      }
    };

    const onGlobalTouchEnd = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !activeTouchPointersRef.current.has(e.pointerId)) return;
      activeTouchPointersRef.current.delete(e.pointerId);
      if (
        pinchRef.current &&
        (e.pointerId === pinchRef.current.id1 || e.pointerId === pinchRef.current.id2)
      ) {
        const finalViewport = latestViewportRef.current;
        pinchRef.current = null;
        dragRef.current = null;
        setPreviewZoom(null);
        setPreviewPan(null);
        callbacksRef.current.onChangeViewport?.(callbacksRef.current.itemId, finalViewport);
      }
    };

    const onWindowBlur = () => {
      activeTouchPointersRef.current.clear();
      if (pinchRef.current) {
        const finalViewport = latestViewportRef.current;
        pinchRef.current = null;
        dragRef.current = null;
        setPreviewZoom(null);
        setPreviewPan(null);
        callbacksRef.current.onChangeViewport?.(callbacksRef.current.itemId, finalViewport);
      }
    };

    frameEl.addEventListener('wheel', onNativeWheel, { passive: false });
    viewportEl?.addEventListener('touchmove', onTouchMove, { passive: false });
    viewportEl?.addEventListener('gesturestart', onGesture, { passive: false });
    viewportEl?.addEventListener('gesturechange', onGesture, { passive: false });
    window.addEventListener('pointerup', onGlobalTouchEnd);
    window.addEventListener('pointercancel', onGlobalTouchEnd);
    window.addEventListener('blur', onWindowBlur);

    return () => {
      frameEl.removeEventListener('wheel', onNativeWheel);
      viewportEl?.removeEventListener('touchmove', onTouchMove);
      viewportEl?.removeEventListener('gesturestart', onGesture);
      viewportEl?.removeEventListener('gesturechange', onGesture);
      window.removeEventListener('pointerup', onGlobalTouchEnd);
      window.removeEventListener('pointercancel', onGlobalTouchEnd);
      window.removeEventListener('blur', onWindowBlur);
      clearWheelSettleTimer();
    };
  }, [interactive, item.type, Boolean(onChangeViewport)]);

  const beginPointer = (
    mode: 'drag' | 'resize' | 'pan',
    e: ReactPointerEvent<HTMLElement>,
    direction?: ResizeHandleDirection
  ) => {
    if (!interactive || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if ((mode === 'drag' || mode === 'resize') && item.locked) return;
    if (mode === 'pan') {
      clearWheelSettleTimer();
    }
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    onBringToFront(item.id);
    lastSyncRef.current = Date.now();
    dragRef.current = {
      mode,
      direction,
      startX: e.clientX,
      startY: e.clientY,
      origX: item.x,
      origY: item.y,
      origW: item.w,
      origH: item.h,
      origPanX: activePanX,
      origPanY: activePanY,
    };
  };

  const computePatch = (e: ReactPointerEvent<HTMLElement>) => {
    const state = dragRef.current;
    if (!state) return null;

    if (state.mode === 'pan') {
      const box = (viewportRef.current ?? frameRef.current)?.getBoundingClientRect();
      const dx = (e.clientX - state.startX) / Math.max(1, box?.width ?? 300);
      const dy = (e.clientY - state.startY) / Math.max(1, box?.height ?? 200);
      return {
        kind: 'pan' as const,
        panX: Math.max(-1.5, Math.min(1.5, state.origPanX + dx)),
        panY: Math.max(-1.5, Math.min(1.5, state.origPanY + dy)),
      };
    }

    const board = boardRef.current;
    if (!board) return null;
    const rect = board.getBoundingClientRect();
    const scale = Math.max(0.25, boardZoom);
    const dx = (e.clientX - state.startX) / (Math.max(1, rect.width) * scale);
    const dy = (e.clientY - state.startY) / (Math.max(1, rect.height) * scale);

    if (state.mode === 'drag') {
      const nextX = Math.max(-4, Math.min(5 - state.origW, state.origX + dx));
      const nextY = Math.max(-4, Math.min(5 - state.origH, state.origY + dy));
      return { kind: 'geom' as const, geom: { x: nextX, y: nextY, w: state.origW, h: state.origH } };
    }
    const minW = item.type === 'text' ? 0.1 : item.type === 'sticky' ? 0.13 : 0.16;
    const minH = item.type === 'text' ? 0.07 : 0.14;
    const geom = computeResizedItemGeometry(
      { x: state.origX, y: state.origY, w: state.origW, h: state.origH },
      state.direction ?? 'se',
      dx,
      dy,
      { minW, minH }
    );
    return { kind: 'geom' as const, geom };
  };

  const movePointer = (e: ReactPointerEvent<HTMLElement>) => {
    const next = computePatch(e);
    if (!next) return;
    e.preventDefault();
    const now = Date.now();
    if (next.kind === 'pan') {
      latestViewportRef.current = {
        ...latestViewportRef.current,
        panX: next.panX,
        panY: next.panY,
      };
      setPreviewPan({ panX: next.panX, panY: next.panY });
      if (now - lastSyncRef.current >= 40) {
        lastSyncRef.current = now;
        onChangeViewport?.(item.id, { panX: next.panX, panY: next.panY });
      }
      return;
    }
    setPreviewGeom(next.geom);
    if (now - lastSyncRef.current >= 40) {
      lastSyncRef.current = now;
      onChangeGeometry(item.id, next.geom);
    }
  };

  const endPointer = (e: ReactPointerEvent<HTMLElement>) => {
    if (!dragRef.current) return;
    const finalPatch = computePatch(e);
    dragRef.current = null;
    setPreviewGeom(null);
    setPreviewPan(null);
    if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    }
    if (finalPatch?.kind === 'pan') {
      latestViewportRef.current = {
        ...latestViewportRef.current,
        panX: finalPatch.panX,
        panY: finalPatch.panY,
      };
      onChangeViewport?.(item.id, { panX: finalPatch.panX, panY: finalPatch.panY });
    } else if (finalPatch?.kind === 'geom') {
      onChangeGeometry(item.id, finalPatch.geom);
    }
  };

  const handleToggleMaximize = () => {
    onBringToFront(item.id);
    if (isMaximized && prevGeom) {
      onChangeGeometry(item.id, prevGeom);
      setPrevGeom(null);
    } else {
      setPrevGeom({ x: item.x, y: item.y, w: item.w, h: item.h });
      onChangeGeometry(item.id, { x: 0.01, y: 0.01, w: 0.98, h: 0.97 });
    }
  };

  const stepZoom = (delta: number) => {
    clearWheelSettleTimer();
    const next = clampItemZoom(latestViewportRef.current.zoom + delta);
    const nextViewport = { ...latestViewportRef.current, zoom: next };
    latestViewportRef.current = nextViewport;
    setPreviewZoom(null);
    onChangeViewport?.(item.id, nextViewport);
  };

  const resetViewport = () => {
    clearWheelSettleTimer();
    latestViewportRef.current = { zoom: 1, panX: 0, panY: 0 };
    setPreviewZoom(null);
    setPreviewPan(null);
    onChangeViewport?.(item.id, { zoom: 1, panX: 0, panY: 0 });
  };

  const handleViewportPointerDownCapture = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!canZoomContent || e.pointerType !== 'touch') return;
    activeTouchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activeTouchPointersRef.current.size === 2 && !pinchRef.current) {
      clearWheelSettleTimer();
      dragRef.current = null;
      const [[id1, startP1], [id2, startP2]] = Array.from(activeTouchPointersRef.current.entries());
      pinchRef.current = {
        id1,
        id2,
        startP1,
        startP2,
        origZoom: latestViewportRef.current.zoom,
        origPanX: latestViewportRef.current.panX,
        origPanY: latestViewportRef.current.panY,
      };
      lastPinchSyncRef.current = Date.now();
      const targetEl = viewportRef.current;
      if (targetEl) {
        try {
          targetEl.setPointerCapture(id1);
        } catch {
          // Pointer capture may fail on synthetic or non-active pointers
        }
        try {
          targetEl.setPointerCapture(id2);
        } catch {
          // Pointer capture may fail on synthetic or non-active pointers
        }
      }
      onSelect?.(item.id);
      onBringToFront(item.id);
    }
  };

  const handleViewportPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pinchRef.current || activeTouchPointersRef.current.size >= 2) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (isInteractiveTarget(e.target)) return;
    if (canPanContent) {
      beginPointer('pan', e);
      return;
    }
    if (interactive && !item.locked && !passThroughPointer) {
      beginPointer('drag', e);
    }
  };

  const handleViewportPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' && activeTouchPointersRef.current.has(e.pointerId)) {
      activeTouchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (pinchRef.current) {
      const curP1 = activeTouchPointersRef.current.get(pinchRef.current.id1);
      const curP2 = activeTouchPointersRef.current.get(pinchRef.current.id2);
      if (!curP1 || !curP2) return;
      e.preventDefault();
      e.stopPropagation();
      const box = viewportRef.current?.getBoundingClientRect();
      if (!box) return;
      const next = computePinchViewport(
        {
          zoom: pinchRef.current.origZoom,
          panX: pinchRef.current.origPanX,
          panY: pinchRef.current.origPanY,
        },
        pinchRef.current.startP1,
        pinchRef.current.startP2,
        curP1,
        curP2,
        box
      );
      latestViewportRef.current = next;
      setPreviewZoom(next.zoom);
      setPreviewPan({ panX: next.panX, panY: next.panY });
      const now = Date.now();
      if (now - lastPinchSyncRef.current >= 40) {
        lastPinchSyncRef.current = now;
        onChangeViewport?.(item.id, next);
      }
      return;
    }
    movePointer(e);
  };

  const handleViewportPointerUpOrCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') {
      activeTouchPointersRef.current.delete(e.pointerId);
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore capture release errors
      }
      if (
        pinchRef.current &&
        (e.pointerId === pinchRef.current.id1 || e.pointerId === pinchRef.current.id2)
      ) {
        const finalViewport = latestViewportRef.current;
        pinchRef.current = null;
        dragRef.current = null;
        setPreviewZoom(null);
        setPreviewPan(null);
        onChangeViewport?.(item.id, finalViewport);
        return;
      }
    }
    endPointer(e);
  };

  const frameSurfaceCls = frameless
    ? interactive
      ? selected
        ? isLightBoard
          ? 'border-sky-600/75 border-dashed bg-transparent shadow-none'
          : 'border-cyan-400/75 border-dashed bg-transparent shadow-none'
        : isLightBoard
          ? 'border-transparent hover:border-sky-600/45 hover:border-dashed bg-transparent shadow-none'
          : 'border-transparent hover:border-cyan-400/45 hover:border-dashed bg-transparent shadow-none'
      : 'border-transparent bg-transparent shadow-none'
    : autoHideChrome
      ? interactive
        ? selected
          ? isLightBoard
            ? 'border-sky-600/75 border-dashed bg-transparent shadow-none'
            : 'border-cyan-400/75 border-dashed bg-transparent shadow-none'
          : isLightBoard
            ? 'border-transparent hover:border-sky-600/45 hover:border-dashed bg-transparent shadow-none'
            : 'border-transparent hover:border-cyan-400/45 hover:border-dashed bg-transparent shadow-none'
        : 'border-transparent bg-transparent shadow-none'
      : interactive
        ? selected
          ? isLightBoard
            ? 'border-sky-600/75 bg-transparent shadow-none'
            : 'border-cyan-400/65 bg-transparent shadow-none'
          : isLightBoard
            ? 'border-slate-900/20 hover:border-sky-600/50 bg-transparent shadow-none'
            : 'border-white/15 hover:border-cyan-400/45 bg-transparent shadow-none'
        : 'border-transparent bg-transparent shadow-none';

  return (
    <div
      ref={frameRef}
      onPointerDownCapture={() => {
        if (interactive && !passThroughPointer) {
          onSelect?.(item.id);
          onBringToFront(item.id);
        }
      }}
      onContextMenu={(e) => {
        if (!interactive || !onContextMenu) return;
        if (e.target instanceof Element && e.target.closest('input, textarea, select')) return;
        e.preventDefault();
        e.stopPropagation();
        onSelect?.(item.id);
        onContextMenu(item.id, e);
      }}
      style={{
        left: `${activeGeom.x * 100}%`,
        top: `${activeGeom.y * 100}%`,
        width: `${activeGeom.w * 100}%`,
        height: `${activeGeom.h * 100}%`,
        zIndex: item.zIndex,
      }}
      className={`group/frame absolute ${
        frameless && interactive ? 'overflow-visible' : 'overflow-hidden'
      } rounded-2xl border ${frameSurfaceCls} ${
        passThroughPointer ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
    >
      {/* Floating Overlay Teacher Control Header Bar (keeps exact 1:1 Stage inner dimensions) */}
      {interactive && (
        <div
          onPointerDown={(e) => beginPointer('drag', e)}
          onPointerMove={movePointer}
          onPointerUp={endPointer}
          onPointerCancel={endPointer}
          className={`absolute z-30 flex min-h-[32px] items-center justify-between gap-1 bg-slate-950/80 px-3.5 py-1.5 text-[11px] text-slate-200 backdrop-blur-md select-none transition-opacity duration-150 ${
            frameless
              ? `inset-x-0 ${
                  activeGeom.y < 0.05
                    ? '-bottom-8 rounded-b-xl border border-slate-700/80'
                    : '-top-8 rounded-t-xl border border-slate-700/80'
                }`
              : 'inset-x-0 top-0 border-b border-slate-800/90'
          } ${
            item.locked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing touch-none'
          } ${
            selected
              ? 'opacity-95 pointer-events-auto'
              : autoHideChrome
                ? 'opacity-0 pointer-events-none group-hover/frame:opacity-100 group-hover/frame:pointer-events-auto'
                : 'opacity-85 hover:opacity-100'
          }`}
        >
          <div className="flex items-center gap-1.5 truncate font-semibold text-cyan-300">
            <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span className="truncate">{item.type.toUpperCase()}</span>
          </div>

          <div
            className="flex items-center gap-0.5"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {onChangeViewport && item.type !== 'text' && item.type !== 'sticky' && (
              <div className="mr-1 flex items-center rounded bg-slate-900/90 px-0.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => stepZoom(-0.15)}
                  title="ซูมออกเฉพาะหน้าต่างนี้"
                  className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <ZoomOut className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={resetViewport}
                  title="รีเซ็ตซูม 100% และตำแหน่งกลาง"
                  className="px-1 font-mono text-[10px] font-bold text-cyan-200 hover:text-white"
                >
                  {Math.round(activeZoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => stepZoom(0.15)}
                  title="ซูมเข้าเฉพาะหน้าต่างนี้"
                  className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <ZoomIn className="h-3 w-3" />
                </button>
              </div>
            )}
            {onDuplicate && (
              <button
                type="button"
                onClick={() => onDuplicate(item.id)}
                title="ทำซ้ำเพิ่มอีกอันทันที (Duplicate)"
                aria-label="ทำซ้ำเพิ่มอีกอัน"
                className="rounded bg-cyan-500/20 p-1 text-cyan-200 hover:bg-cyan-500/35 hover:text-white"
              >
                <CopyPlus className="h-3 w-3" />
              </button>
            )}
            {onCopy && (
              <button
                type="button"
                onClick={() => onCopy(item.id)}
                title="คัดลอกเก็บไว้เพื่อวาง (Ctrl+C)"
                aria-label="คัดลอก"
                className="rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-cyan-200"
              >
                <Copy className="h-3 w-3" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onBringToFront(item.id)}
              title="ย้ายมาด้านหน้า"
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <ArrowUpToLine className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => onToggleLock(item.id)}
              title={item.locked ? 'ปลดล็อกตำแหน่ง' : 'ตรึงตำแหน่งบนกระดาน'}
              className={`rounded p-1 hover:bg-slate-800 ${
                item.locked ? 'text-amber-300' : 'text-slate-400 hover:text-white'
              }`}
            >
              {item.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
            </button>
            <button
              type="button"
              onClick={handleToggleMaximize}
              title={isMaximized ? 'ย่อกลับขนาดเดิม' : 'ขยายเต็มกระดาน'}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              {isMaximized ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
            </button>
            <button
              type="button"
              onClick={() => onDelete(item.id)}
              title="ลบออกจากกระดาน"
              className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}

      {/* No Scrollbars: Scroll Wheel / 2-Finger Pinch to Zoom, Drag Inside Window to Pan 1:1 */}
      <div
        ref={viewportRef}
        onPointerDownCapture={handleViewportPointerDownCapture}
        onPointerDown={handleViewportPointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={handleViewportPointerUpOrCancel}
        onPointerCancel={handleViewportPointerUpOrCancel}
        onDoubleClick={(e) => {
          if (!interactive || isInteractiveTarget(e.target)) return;
          if (activeZoom !== 1 || activePanX !== 0 || activePanY !== 0) {
            resetViewport();
          }
        }}
        title={
          canZoomContent
            ? 'เลื่อนลูกกลิ้งเมาส์หรือจีบนิ้วเพื่อซูม • ลากเพื่อเลื่อนดูด้านใน • ดับเบิลคลิกเพื่อรีเซ็ต'
            : undefined
        }
        className={`relative h-full w-full overflow-hidden ${frameless ? 'rounded-2xl p-0' : 'p-2.5'} ${
          canPanContent
            ? 'cursor-grab active:cursor-grabbing touch-none'
            : interactive && !item.locked && !passThroughPointer
              ? 'cursor-grab active:cursor-grabbing touch-none'
              : canZoomContent
                ? 'touch-pan-y'
                : ''
        }`}
      >
        <div
          style={
            item.type === 'dice'
              ? ({
                  '--item-zoom': activeZoom,
                  '--item-pan-x': `${activePanX * 100}%`,
                  '--item-pan-y': `${activePanY * 100}%`,
                } as React.CSSProperties)
              : {
                  transform:
                    activeZoom === 1 && activePanX === 0 && activePanY === 0
                      ? undefined
                      : `translate(${activePanX * 100}%, ${activePanY * 100}%) scale(${activeZoom})`,
                  transformOrigin: 'center center',
                }
          }
          className={`h-full w-full ${
            interactive && !previewPan && previewZoom === null ? 'transition-transform duration-75' : ''
          }`}
        >
          {children}
        </div>
      </div>

      {/* 8-Point Resize Handles (4 Edges + 4 Corners) */}
      {interactive && !item.locked &&
        RESIZE_HANDLES.map((handle) => (
          <div
            key={handle.dir}
            onPointerDown={(e) => beginPointer('resize', e, handle.dir)}
            onPointerMove={movePointer}
            onPointerUp={endPointer}
            onPointerCancel={endPointer}
            title="ลากเพื่อปรับขนาด"
            className={`absolute z-40 flex touch-none transition-opacity duration-150 ${handle.containerCls} ${
              selected
                ? 'opacity-100'
                : autoHideChrome
                  ? 'opacity-0 group-hover/frame:opacity-100'
                  : 'opacity-75 hover:opacity-100'
            }`}
          >
            <span className={handle.indicatorCls} />
          </div>
        ))}

      {/* Quick-Connect Port Dots (Top, Right, Bottom, Left) for 1-click Flowchart / Mind Map linking */}
      {interactive &&
        onQuickConnect &&
        (
          [
            { port: 'top', cls: '-top-2.5 left-1/2 -translate-x-1/2' },
            { port: 'right', cls: '-right-2.5 top-1/2 -translate-y-1/2' },
            { port: 'bottom', cls: '-bottom-2.5 left-1/2 -translate-x-1/2' },
            { port: 'left', cls: '-left-2.5 top-1/2 -translate-y-1/2' },
          ] as const
        ).map(({ port, cls }) => (
          <button
            key={port}
            type="button"
            data-no-pan="true"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
            }}
            onClick={(e) => {
              e.stopPropagation();
              onQuickConnect(item.id, port);
            }}
            title="คลิกเพื่อโยงเส้นเชื่อมไปยังกล่องอื่น"
            className={`absolute z-40 flex h-5 w-5 items-center justify-center rounded-full border border-cyan-300 bg-slate-950 text-[11px] font-bold text-cyan-300 shadow transition hover:scale-110 hover:bg-cyan-400 hover:text-slate-950 touch-none ${cls} ${
              isConnectSource || selected
                ? 'opacity-95'
                : 'opacity-0 group-hover/frame:opacity-90'
            }`}
          >
            +
          </button>
        ))}
    </div>
  );
}
