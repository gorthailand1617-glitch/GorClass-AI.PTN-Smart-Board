import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import {
  ArrowUpToLine,
  GripHorizontal,
  Lock,
  Maximize2,
  Minimize2,
  Trash2,
  Unlock,
} from 'lucide-react';
import type { CanvasItem } from '../types';

interface CanvasItemFrameProps {
  item: CanvasItem;
  interactive: boolean;
  passThroughPointer: boolean;
  boardRef: React.RefObject<HTMLDivElement | null>;
  onChangeGeometry: (id: string, patch: Partial<Pick<CanvasItem, 'x' | 'y' | 'w' | 'h'>>) => void;
  onBringToFront: (id: string) => void;
  onToggleLock: (id: string) => void;
  onDelete: (id: string) => void;
  children: ReactNode;
}

export function CanvasItemFrame({
  item,
  interactive,
  passThroughPointer,
  boardRef,
  onChangeGeometry,
  onBringToFront,
  onToggleLock,
  onDelete,
  children,
}: CanvasItemFrameProps) {
  const [prevGeom, setPrevGeom] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const dragRef = useRef<{
    mode: 'drag' | 'resize';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const isMaximized = item.x <= 0.02 && item.y <= 0.02 && item.w >= 0.96 && item.h >= 0.95;

  const beginPointer = (mode: 'drag' | 'resize', e: ReactPointerEvent<HTMLElement>) => {
    if (!interactive || item.locked) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    onBringToFront(item.id);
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

  const movePointer = (e: ReactPointerEvent<HTMLElement>) => {
    const state = dragRef.current;
    const board = boardRef.current;
    if (!state || !board) return;
    e.preventDefault();
    const rect = board.getBoundingClientRect();
    const dx = (e.clientX - state.startX) / Math.max(1, rect.width);
    const dy = (e.clientY - state.startY) / Math.max(1, rect.height);

    if (state.mode === 'drag') {
      const nextX = Math.max(0, Math.min(1 - state.origW, state.origX + dx));
      const nextY = Math.max(0, Math.min(1 - state.origH, state.origY + dy));
      onChangeGeometry(item.id, { x: nextX, y: nextY });
    } else {
      const nextW = Math.max(0.16, Math.min(1 - state.origX, state.origW + dx));
      const nextH = Math.max(0.14, Math.min(1 - state.origY, state.origH + dy));
      onChangeGeometry(item.id, { w: nextW, h: nextH });
    }
  };

  const endPointer = (e: ReactPointerEvent<HTMLElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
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

  return (
    <div
      style={{
        left: `${item.x * 100}%`,
        top: `${item.y * 100}%`,
        width: `${item.w * 100}%`,
        height: `${item.h * 100}%`,
        zIndex: item.zIndex,
      }}
      className={`absolute flex flex-col overflow-hidden rounded-2xl border shadow-2xl transition-shadow ${
        interactive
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
          className={`flex shrink-0 items-center justify-between gap-1 border-b border-slate-800 bg-slate-950/85 px-2.5 py-1.5 text-[11px] text-slate-300 select-none ${
            item.locked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing touch-none'
          }`}
        >
          <div className="flex items-center gap-1.5 truncate font-semibold text-cyan-300">
            <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span className="truncate">{item.type.toUpperCase()}</span>
          </div>

          <div
            className="flex items-center gap-1"
            onPointerDown={(e) => e.stopPropagation()}
          >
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

      {/* Widget Content */}
      <div className="relative flex-1 overflow-auto p-2.5">{children}</div>

      {/* Bottom-Right Resize Handle */}
      {interactive && !item.locked && (
        <div
          onPointerDown={(e) => beginPointer('resize', e)}
          onPointerMove={movePointer}
          onPointerUp={endPointer}
          onPointerCancel={endPointer}
          title="ลากเพื่อปรับขนาด"
          className="absolute bottom-0 right-0 z-20 flex h-5 w-5 cursor-nwse-resize items-end justify-end p-1 touch-none"
        >
          <span className="h-2.5 w-2.5 rounded-br border-b-2 border-r-2 border-cyan-400/80" />
        </div>
      )}
    </div>
  );
}
