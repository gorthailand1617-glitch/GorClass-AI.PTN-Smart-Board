import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Eraser, Grid3X3, Highlighter, Moon, Pen, Sun, Trash2, Undo2 } from 'lucide-react';
import { isSafeMediaImageSrc } from '../lib/mediaParser';
import {
  appendPointIfFarEnough,
  normalizePoint,
  renderWhiteboardCanvas,
  upsertStroke,
} from '../lib/whiteboardEngine';
import type { WhiteboardBackground, WhiteboardStroke, WhiteboardTool } from '../types';

const PEN_COLORS = [
  '#22d3ee', // cyan
  '#facc15', // amber/yellow
  '#f43f5e', // rose
  '#34d399', // emerald
  '#ffffff', // white
  '#0f172a', // slate-900
];

interface WhiteboardCanvasProps {
  strokes: WhiteboardStroke[];
  background: WhiteboardBackground;
  interactive?: boolean;
  overlayMode?: boolean;
  backgroundImageUrl?: string;
  onStrokesChange?: (next: WhiteboardStroke[]) => void;
  onBackgroundChange?: (next: WhiteboardBackground) => void;
  className?: string;
}

export function WhiteboardCanvas({
  strokes,
  background,
  interactive = false,
  overlayMode = false,
  backgroundImageUrl,
  onStrokesChange,
  onBackgroundChange,
  className = '',
}: WhiteboardCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [tool, setTool] = useState<WhiteboardTool>('pen');
  const [color, setColor] = useState<string>('#22d3ee');
  const [strokeWidth, setStrokeWidth] = useState<number>(4);
  const [draftStroke, setDraftStroke] = useState<WhiteboardStroke | null>(null);

  const isDrawingRef = useRef(false);
  const draftRef = useRef<WhiteboardStroke | null>(null);
  const lastLiveSyncRef = useRef<number>(0);

  const safeBgImg =
    backgroundImageUrl && isSafeMediaImageSrc(backgroundImageUrl) ? backgroundImageUrl : undefined;

  const paint = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(320, Math.round(container.clientWidth));
    const height = Math.max(180, Math.round(container.clientHeight));

    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const combined = draftRef.current ? upsertStroke(strokes, draftRef.current) : strokes;
    renderWhiteboardCanvas(ctx, width, height, combined, background, overlayMode || Boolean(safeBgImg));
    ctx.restore();
  }, [strokes, background, overlayMode, safeBgImg]);

  useEffect(() => {
    paint();
  }, [paint, draftStroke]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => paint());
    observer.observe(el);
    return () => observer.disconnect();
  }, [paint]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!interactive || !canvasRef.current) return;
    e.preventDefault();
    canvasRef.current.setPointerCapture(e.pointerId);

    const rect = canvasRef.current.getBoundingClientRect();
    const pt = normalizePoint(e.clientX, e.clientY, rect);
    const nextStroke: WhiteboardStroke = {
      id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tool,
      color,
      width: strokeWidth,
      points: [pt],
    };
    isDrawingRef.current = true;
    draftRef.current = nextStroke;
    lastLiveSyncRef.current = Date.now();
    setDraftStroke(nextStroke);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!interactive || !isDrawingRef.current || !draftRef.current || !canvasRef.current) return;
    e.preventDefault();
    const rect = canvasRef.current.getBoundingClientRect();
    const pt = normalizePoint(e.clientX, e.clientY, rect);
    const nextPoints = appendPointIfFarEnough(draftRef.current.points, pt);
    if (nextPoints === draftRef.current.points) return;

    const updated: WhiteboardStroke = { ...draftRef.current, points: nextPoints };
    draftRef.current = updated;
    setDraftStroke(updated);

    const now = Date.now();
    if (now - lastLiveSyncRef.current >= 220) {
      lastLiveSyncRef.current = now;
      onStrokesChange?.(upsertStroke(strokes, updated));
    }
  };

  const finishStroke = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!interactive || !isDrawingRef.current) return;
    isDrawingRef.current = false;
    if (canvasRef.current?.hasPointerCapture(e.pointerId)) {
      canvasRef.current.releasePointerCapture(e.pointerId);
    }
    const finished = draftRef.current;
    draftRef.current = null;
    setDraftStroke(null);
    if (finished && finished.points.length > 0) {
      onStrokesChange?.(upsertStroke(strokes, finished));
    }
  };

  const handleUndoStroke = () => {
    if (strokes.length === 0) return;
    onStrokesChange?.(strokes.slice(0, -1));
  };

  const handleClear = () => {
    if (strokes.length === 0) return;
    onStrokesChange?.([]);
  };

  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      {interactive && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-950/90 p-2.5">
          {/* Tools */}
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'pen', label: 'ปากกา', icon: Pen },
                { id: 'highlighter', label: 'ไฮไลต์', icon: Highlighter },
                { id: 'eraser', label: 'ยางลบ', icon: Eraser },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTool(id)}
                className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
                  tool === id
                    ? 'bg-cyan-500 text-slate-950'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          {/* Colors */}
          <div className="flex items-center gap-1.5">
            {PEN_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setColor(c);
                  if (tool === 'eraser') setTool('pen');
                }}
                aria-label={`เลือกสี ${c}`}
                className={`h-6 w-6 rounded-full border-2 transition ${
                  color === c && tool !== 'eraser'
                    ? 'scale-110 border-cyan-300 ring-2 ring-cyan-400/40'
                    : 'border-slate-700'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>

          {/* Stroke Width + Actions */}
          <div className="flex flex-wrap items-center gap-1.5">
            {([2, 4, 8] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setStrokeWidth(w)}
                className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                  strokeWidth === w
                    ? 'bg-indigo-500 text-white'
                    : 'bg-slate-900 text-slate-400 hover:bg-slate-800'
                }`}
              >
                {w === 2 ? 'เล็ก' : w === 4 ? 'กลาง' : 'ใหญ่'}
              </button>
            ))}

            {!overlayMode && onBackgroundChange && (
              <div className="ml-1 flex items-center gap-1 border-l border-slate-800 pl-2">
                <button
                  type="button"
                  onClick={() => onBackgroundChange('dark')}
                  title="พื้นหลังดำ"
                  className={`rounded-lg p-1.5 ${
                    background === 'dark' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:bg-slate-800'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onBackgroundChange('light')}
                  title="พื้นหลังขาว"
                  className={`rounded-lg p-1.5 ${
                    background === 'light' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:bg-slate-800'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onBackgroundChange('grid')}
                  title="พื้นหลังตารางกราฟ"
                  className={`rounded-lg p-1.5 ${
                    background === 'grid' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:bg-slate-800'
                  }`}
                >
                  <Grid3X3 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleUndoStroke}
              disabled={strokes.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" />
              ย้อนเส้น
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={strokes.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-xs font-semibold text-rose-200 hover:bg-rose-500/20 disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              ล้าง
            </button>
          </div>
        </div>
      )}

      <div
        ref={containerRef}
        className={`relative w-full overflow-hidden rounded-2xl ${
          overlayMode
            ? 'h-full'
            : 'aspect-video border border-slate-800 bg-[#090D16] shadow-inner'
        }`}
      >
        {safeBgImg && (
          <img
            src={safeBgImg}
            alt="Slide Background"
            className="pointer-events-none absolute inset-0 h-full w-full select-none object-contain"
          />
        )}
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className={`relative z-10 h-full w-full ${
            interactive ? 'cursor-crosshair touch-none' : 'pointer-events-none'
          }`}
        />
      </div>
    </div>
  );
}
