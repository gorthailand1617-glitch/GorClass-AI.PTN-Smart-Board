import {
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {
  ArrowUpToLine,
  GripHorizontal,
  Lock,
  Maximize2,
  Minimize2,
  Plus,
  Trash2,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { CanvasItem } from '../types';
import {
  computeResizedItemGeometry,
  type ResizeHandleDirection,
} from '../lib/canvasHelpers';

const RESIZE_HANDLES: ReadonlyArray<{
  dir: ResizeHandleDirection;
  containerCls: string;
  indicatorCls: string;
}> = [
  {
    dir: 'n',
    containerCls: 'inset-x-3.5 top-0 h-1 cursor-ns-resize items-start justify-center',
    indicatorCls: 'h-1 w-8 rounded-full bg-cyan-400/75',
  },
  {
    dir: 's',
    containerCls: 'inset-x-3.5 bottom-0 h-1.5 cursor-ns-resize items-end justify-center pb-[1px]',
    indicatorCls: 'h-1 w-8 rounded-full bg-cyan-400/75',
  },
  {
    dir: 'w',
    containerCls: 'inset-y-3.5 left-0 w-1.5 cursor-ew-resize items-center justify-start pl-[1px]',
    indicatorCls: 'h-8 w-1 rounded-full bg-cyan-400/75',
  },
  {
    dir: 'e',
    containerCls: 'inset-y-3.5 right-0 w-1.5 cursor-ew-resize items-center justify-end pr-[1px]',
    indicatorCls: 'h-8 w-1 rounded-full bg-cyan-400/75',
  },
  {
    dir: 'nw',
    containerCls: 'top-0 left-0 h-3.5 w-3.5 cursor-nwse-resize items-start justify-start p-0.5',
    indicatorCls: 'h-2.5 w-2.5 rounded-tl border-t-2 border-l-2 border-cyan-400/85',
  },
  {
    dir: 'ne',
    containerCls: 'top-0 right-0 h-3.5 w-3.5 cursor-nesw-resize items-start justify-end p-0.5',
    indicatorCls: 'h-2.5 w-2.5 rounded-tr border-t-2 border-r-2 border-cyan-400/85',
  },
  {
    dir: 'sw',
    containerCls: 'bottom-0 left-0 h-3.5 w-3.5 cursor-nesw-resize items-end justify-start p-0.5',
    indicatorCls: 'h-2.5 w-2.5 rounded-bl border-b-2 border-l-2 border-cyan-400/85',
  },
  {
    dir: 'se',
    containerCls: 'bottom-0 right-0 h-3.5 w-3.5 cursor-nwse-resize items-end justify-end p-0.5',
    indicatorCls: 'h-2.5 w-2.5 rounded-br border-b-2 border-r-2 border-cyan-400/85',
  },
];

interface CanvasItemFrameProps {
  item: CanvasItem;
  interactive: boolean;
  passThroughPointer: boolean;
  autoHideChrome?: boolean;
  frameless?: boolean;
  selected?: boolean;
  boardRef: React.RefObject<HTMLDivElement | null>;
  onChangeGeometry: (id: string, patch: Partial<Pick<CanvasItem, 'x' | 'y' | 'w' | 'h'>>) => void;
  onChangeViewport?: (id: string, patch: { zoom?: number; panX?: number; panY?: number }) => void;
  onSelect?: (id: string) => void;
  onDuplicate?: (id: string) => void;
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

export function CanvasItemFrame({
  item,
  interactive,
  passThroughPointer,
  autoHideChrome = false,
  frameless = false,
  selected = false,
  boardRef,
  onChangeGeometry,
  onChangeViewport,
  onSelect,
  onDuplicate,
  onContextMenu,
  onBringToFront,
  onToggleLock,
  onDelete,
  children,
}: CanvasItemFrameProps) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [prevGeom, setPrevGeom] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [previewGeom, setPreviewGeom] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [previewPan, setPreviewPan] = useState<{ panX: number; panY: number } | null>(null);
  const lastSyncRef = useRef<number>(0);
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
  const zoom = Number.isFinite(item.zoom) ? Math.max(0.5, Math.min(2.5, item.zoom!)) : 1;
  const basePanX = Number.isFinite(item.panX) ? Math.max(-1.5, Math.min(1.5, item.panX!)) : 0;
  const basePanY = Number.isFinite(item.panY) ? Math.max(-1.5, Math.min(1.5, item.panY!)) : 0;
  const activePanX = previewPan ? previewPan.panX : basePanX;
  const activePanY = previewPan ? previewPan.panY : basePanY;
  const canPanContent =
    interactive &&
    !passThroughPointer &&
    item.type !== 'text' &&
    Boolean(onChangeViewport) &&
    (zoom !== 1 || item.type === 'image' || item.type === 'pdf_slide');

  const beginPointer = (
    mode: 'drag' | 'resize' | 'pan',
    e: ReactPointerEvent<HTMLElement>,
    direction?: ResizeHandleDirection
  ) => {
    if (!interactive || e.button !== 0) return;
    if ((mode === 'drag' || mode === 'resize') && item.locked) return;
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
      origPanX: basePanX,
      origPanY: basePanY,
    };
  };

  const computePatch = (e: ReactPointerEvent<HTMLElement>) => {
    const state = dragRef.current;
    if (!state) return null;

    if (state.mode === 'pan') {
      const box = frameRef.current?.getBoundingClientRect();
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
    const dx = (e.clientX - state.startX) / Math.max(1, rect.width);
    const dy = (e.clientY - state.startY) / Math.max(1, rect.height);

    if (state.mode === 'drag') {
      const nextX = Math.max(0, Math.min(1 - state.origW, state.origX + dx));
      const nextY = Math.max(0, Math.min(1 - state.origH, state.origY + dy));
      return { kind: 'geom' as const, geom: { x: nextX, y: nextY, w: state.origW, h: state.origH } };
    }
    const minW = item.type === 'text' ? 0.1 : 0.16;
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
    const next = Math.max(0.5, Math.min(2.5, Math.round((zoom + delta) * 100) / 100));
    onChangeViewport?.(item.id, { zoom: next });
  };

  const resetViewport = () => {
    onChangeViewport?.(item.id, { zoom: 1, panX: 0, panY: 0 });
  };

  const handleWheelZoom = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (!interactive || item.type === 'text' || !(e.ctrlKey || e.metaKey) || !onChangeViewport) return;
    e.preventDefault();
    e.stopPropagation();
    stepZoom(e.deltaY < 0 ? 0.15 : -0.15);
  };

  const frameSurfaceCls = frameless
    ? interactive
      ? selected
        ? 'border-cyan-400/75 border-dashed bg-transparent shadow-none'
        : 'border-transparent hover:border-cyan-400/45 hover:border-dashed bg-transparent shadow-none'
      : 'border-transparent bg-transparent shadow-none'
    : autoHideChrome
      ? 'border-transparent hover:border-cyan-400/35 bg-slate-900/55 hover:bg-slate-900/90 backdrop-blur-sm hover:backdrop-blur-md shadow-2xl'
      : interactive
        ? 'border-cyan-400/35 bg-slate-900/90 backdrop-blur-md shadow-2xl'
        : 'border-slate-700/70 bg-slate-900/90 backdrop-blur-md shadow-2xl';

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
      onWheel={handleWheelZoom}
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
          className={`absolute z-30 flex items-center justify-between gap-1 bg-slate-950/90 px-3.5 py-1 text-[11px] text-slate-300 backdrop-blur-sm select-none transition-opacity duration-150 ${
            frameless
              ? `inset-x-0 ${
                  activeGeom.y < 0.05
                    ? '-bottom-6 rounded-b-xl border border-slate-700/80'
                    : '-top-6 rounded-t-xl border border-slate-700/80'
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
            {onChangeViewport && item.type !== 'text' && (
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
                  {Math.round(zoom * 100)}%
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
            {onDuplicate && item.type === 'text' && (
              <button
                type="button"
                onClick={() => onDuplicate(item.id)}
                title="คัดลอกกล่องข้อความเพิ่ม (+)"
                aria-label="คัดลอกกล่องข้อความเพิ่ม"
                className="rounded bg-cyan-500/20 p-1 text-cyan-200 hover:bg-cyan-500/35 hover:text-white"
              >
                <Plus className="h-3 w-3" />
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

      {/* No Scrollbars: Hold & Drag Anywhere Inside Window to Pan Content 1:1 */}
      <div
        onPointerDown={(e) => {
          if (!canPanContent || isInteractiveTarget(e.target)) return;
          beginPointer('pan', e);
        }}
        onPointerMove={movePointer}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onDoubleClick={(e) => {
          if (!interactive || isInteractiveTarget(e.target)) return;
          if (zoom !== 1 || activePanX !== 0 || activePanY !== 0) {
            resetViewport();
          }
        }}
        title={canPanContent ? 'กดค้างแล้วลากเพื่อเลื่อนดูภาพ/เอกสาร (ดับเบิลคลิกเพื่อรีเซ็ต)' : undefined}
        className={`relative h-full w-full overflow-hidden ${frameless ? 'rounded-2xl p-0' : 'p-2.5'} ${
          canPanContent ? 'cursor-grab active:cursor-grabbing touch-none' : ''
        }`}
      >
        <div
          style={{
            transform:
              zoom === 1 && activePanX === 0 && activePanY === 0
                ? undefined
                : `translate(${activePanX * 100}%, ${activePanY * 100}%) scale(${zoom})`,
            transformOrigin: 'center center',
          }}
          className={`h-full w-full ${interactive && !previewPan ? 'transition-transform duration-75' : ''}`}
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
    </div>
  );
}
