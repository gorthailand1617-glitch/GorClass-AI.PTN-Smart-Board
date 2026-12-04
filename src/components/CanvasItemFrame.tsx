import {
  useRef,
  useState,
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
  Trash2,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { CanvasItem } from '../types';

interface CanvasItemFrameProps {
  item: CanvasItem;
  interactive: boolean;
  passThroughPointer: boolean;
  autoHideChrome?: boolean;
  boardRef: React.RefObject<HTMLDivElement | null>;
  onChangeGeometry: (id: string, patch: Partial<Pick<CanvasItem, 'x' | 'y' | 'w' | 'h'>>) => void;
  onChangeZoom?: (id: string, zoom: number) => void;
  onBringToFront: (id: string) => void;
  onToggleLock: (id: string) => void;
  onDelete: (id: string) => void;
  children: ReactNode;
}

export function CanvasItemFrame({
  item,
  interactive,
  passThroughPointer,
  autoHideChrome = false,
  boardRef,
  onChangeGeometry,
  onChangeZoom,
  onBringToFront,
  onToggleLock,
  onDelete,
  children,
}: CanvasItemFrameProps) {
  const [prevGeom, setPrevGeom] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [previewGeom, setPreviewGeom] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const lastSyncRef = useRef<number>(0);
  const dragRef = useRef<{
    mode: 'drag' | 'resize';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const activeGeom = previewGeom ?? { x: item.x, y: item.y, w: item.w, h: item.h };
  const isMaximized =
    activeGeom.x <= 0.02 && activeGeom.y <= 0.02 && activeGeom.w >= 0.96 && activeGeom.h >= 0.95;
  const zoom = Number.isFinite(item.zoom) ? Math.max(0.5, Math.min(2.5, item.zoom!)) : 1;

  const beginPointer = (mode: 'drag' | 'resize', e: ReactPointerEvent<HTMLElement>) => {
    if (!interactive || item.locked) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    onBringToFront(item.id);
    lastSyncRef.current = Date.now();
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origX: item.x,
      origY: item.y,
      origW: item.w,
      origH: item.h,
    };
  };

  const computePatch = (e: ReactPointerEvent<HTMLElement>) => {
    const state = dragRef.current;
    const board = boardRef.current;
    if (!state || !board) return null;
    const rect = board.getBoundingClientRect();
    const dx = (e.clientX - state.startX) / Math.max(1, rect.width);
    const dy = (e.clientY - state.startY) / Math.max(1, rect.height);

    if (state.mode === 'drag') {
      const nextX = Math.max(0, Math.min(1 - state.origW, state.origX + dx));
      const nextY = Math.max(0, Math.min(1 - state.origH, state.origY + dy));
      return { x: nextX, y: nextY, w: state.origW, h: state.origH };
    }
    const nextW = Math.max(0.16, Math.min(1 - state.origX, state.origW + dx));
    const nextH = Math.max(0.14, Math.min(1 - state.origY, state.origH + dy));
    return { x: state.origX, y: state.origY, w: nextW, h: nextH };
  };

  const movePointer = (e: ReactPointerEvent<HTMLElement>) => {
    const next = computePatch(e);
    if (!next) return;
    e.preventDefault();
    setPreviewGeom(next);
    const now = Date.now();
    if (now - lastSyncRef.current >= 40) {
      lastSyncRef.current = now;
      onChangeGeometry(item.id, next);
    }
  };

  const endPointer = (e: ReactPointerEvent<HTMLElement>) => {
    if (!dragRef.current) return;
    const finalGeom = computePatch(e);
    dragRef.current = null;
    setPreviewGeom(null);
    if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    }
    if (finalGeom) {
      onChangeGeometry(item.id, finalGeom);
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
    onChangeZoom?.(item.id, next);
  };

  const handleWheelZoom = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (!interactive || !(e.ctrlKey || e.metaKey) || !onChangeZoom) return;
    e.preventDefault();
    e.stopPropagation();
    stepZoom(e.deltaY < 0 ? 0.1 : -0.1);
  };

  return (
    <div
      onPointerDownCapture={() => {
        if (interactive && !passThroughPointer) {
          onBringToFront(item.id);
        }
      }}
      onWheel={handleWheelZoom}
      style={{
        left: `${activeGeom.x * 100}%`,
        top: `${activeGeom.y * 100}%`,
        width: `${activeGeom.w * 100}%`,
        height: `${activeGeom.h * 100}%`,
        zIndex: item.zIndex,
      }}
      className={`group/frame absolute flex flex-col overflow-hidden rounded-2xl border shadow-2xl ${
        previewGeom ? '' : 'transition-all duration-150'
      } ${
        autoHideChrome
          ? 'border-transparent hover:border-cyan-400/35 bg-slate-900/55 hover:bg-slate-900/90 backdrop-blur-sm hover:backdrop-blur-md'
          : interactive
            ? 'border-cyan-400/35 bg-slate-900/90 backdrop-blur-md'
            : 'border-slate-700/70 bg-slate-900/90 backdrop-blur-md'
      } ${passThroughPointer ? 'pointer-events-none' : 'pointer-events-auto'}`}
    >
      {/* Teacher Control Header Bar */}
      {interactive && (
        <div
          onPointerDown={(e) => beginPointer('drag', e)}
          onPointerMove={movePointer}
          onPointerUp={endPointer}
          onPointerCancel={endPointer}
          className={`flex shrink-0 items-center justify-between gap-1 border-b border-slate-800 bg-slate-950/85 px-2.5 py-1.5 text-[11px] text-slate-300 select-none transition-opacity duration-150 ${
            item.locked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing touch-none'
          } ${
            autoHideChrome
              ? 'opacity-0 pointer-events-none group-hover/frame:opacity-100 group-hover/frame:pointer-events-auto'
              : ''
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
            {onChangeZoom && (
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
                  onClick={() => onChangeZoom(item.id, 1)}
                  title="รีเซ็ตซูม 100%"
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

      {/* Independently Zoomable Widget Content */}
      <div className="relative flex-1 overflow-auto p-2.5">
        {zoom === 1 ? (
          <div className="h-full w-full">{children}</div>
        ) : (
          <div
            style={{
              width: zoom > 1 ? `${zoom * 100}%` : '100%',
              height: zoom > 1 ? `${zoom * 100}%` : '100%',
            }}
          >
            <div
              style={{
                width: `${100 / zoom}%`,
                height: `${100 / zoom}%`,
                transform: `scale(${zoom})`,
                transformOrigin: 'top left',
              }}
            >
              {children}
            </div>
          </div>
        )}
      </div>

      {/* Bottom-Right Resize Handle */}
      {interactive && !item.locked && (
        <div
          onPointerDown={(e) => beginPointer('resize', e)}
          onPointerMove={movePointer}
          onPointerUp={endPointer}
          onPointerCancel={endPointer}
          title="ลากเพื่อปรับขนาด"
          className={`absolute bottom-0 right-0 z-20 flex h-5 w-5 cursor-nwse-resize items-end justify-end p-1 touch-none transition-opacity duration-150 ${
            autoHideChrome ? 'opacity-0 group-hover/frame:opacity-100' : ''
          }`}
        >
          <span className="h-2.5 w-2.5 rounded-br border-b-2 border-r-2 border-cyan-400/80" />
        </div>
      )}
    </div>
  );
}
