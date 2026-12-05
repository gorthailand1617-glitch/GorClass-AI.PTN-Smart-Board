import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Eraser, Highlighter, Pen, Snowflake } from 'lucide-react';
import { encodePresenterCommand } from '../lib/canvasHelpers';
import { appendPointIfFarEnough, normalizePoint } from '../lib/whiteboardEngine';
import type { CanvasBoardPayload, WhiteboardTool } from '../types';
import { SmartBoardCanvas } from './SmartBoardCanvas';

interface StudentCoBoardPadProps {
  pin: string;
  board: CanvasBoardPayload;
  nowMs: number;
  frozen: boolean;
  onSendCoStroke: (encoded: string) => Promise<void>;
}

const CO_COLORS = ['#22d3ee', '#facc15', '#f43f5e', '#34d399', '#ffffff'];

export function StudentCoBoardPad({
  pin,
  board,
  nowMs,
  frozen,
  onSendCoStroke,
}: StudentCoBoardPadProps) {
  const [tool, setTool] = useState<WhiteboardTool>('pen');
  const [color, setColor] = useState('#22d3ee');
  const [previewPts, setPreviewPts] = useState<Array<[number, number]>>([]);
  const padRef = useRef<HTMLDivElement | null>(null);
  const ptsRef = useRef<Array<[number, number]>>([]);
  const drawingRef = useRef(false);
  const nonceRef = useRef(1);

  const activePage = board.pages[board.activePageIndex] ?? board.pages[0];
  if (!activePage) return null;

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (frozen || !padRef.current) return;
    e.preventDefault();
    padRef.current.setPointerCapture(e.pointerId);
    const rect = padRef.current.getBoundingClientRect();
    const pt = normalizePoint(e.clientX, e.clientY, rect);
    drawingRef.current = true;
    ptsRef.current = [pt];
    setPreviewPts([pt]);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (frozen || !drawingRef.current || !padRef.current) return;
    e.preventDefault();
    const rect = padRef.current.getBoundingClientRect();
    const pt = normalizePoint(e.clientX, e.clientY, rect);
    const next = appendPointIfFarEnough(ptsRef.current, pt, 0.008);
    if (next !== ptsRef.current) {
      ptsRef.current = next;
      setPreviewPts(next);
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (padRef.current?.hasPointerCapture(e.pointerId)) {
      padRef.current.releasePointerCapture(e.pointerId);
    }
    const pts = ptsRef.current;
    ptsRef.current = [];
    setPreviewPts([]);
    if (frozen || pts.length === 0) return;
    nonceRef.current += 1;
    const n = Date.now() * 100 + (nonceRef.current % 100);
    const encoded = encodePresenterCommand({
      kind: 'stroke',
      stroke: {
        id: `co-${n}`,
        tool,
        color,
        width: tool === 'highlighter' ? 10 : 4,
        points: pts,
      },
      nonce: n,
    });
    void onSendCoStroke(encoded).catch(() => {});
  };

  return (
    <section className="rounded-3xl border border-emerald-500/40 bg-slate-900/90 p-3.5 shadow-xl">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-300">
          <Pen className="h-3.5 w-3.5" />
          กระดานร่วมเขียน (Co-Board)
        </div>
        {frozen ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[11px] font-bold text-rose-200">
            <Snowflake className="h-3 w-3" /> ครูแช่แข็งกระดานชั่วคราว
          </span>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'pen', icon: Pen, label: 'ปากกา' },
                { id: 'highlighter', icon: Highlighter, label: 'ไฮไลต์' },
                { id: 'eraser', icon: Eraser, label: 'ยางลบ' },
              ] as const
            ).map(({ id, icon: Icon, label }) => (
              <button
                key={id}
                type="button"
                title={label}
                onClick={() => setTool(id)}
                className={`rounded-lg p-1.5 transition ${
                  tool === id ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            ))}
            {CO_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`h-4 w-4 rounded-full border ${
                  color === c ? 'scale-110 border-white ring-1 ring-cyan-400' : 'border-slate-700'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        )}
      </div>

      <div className="relative overflow-hidden rounded-2xl border border-slate-800">
        <SmartBoardCanvas
          page={activePage}
          laser={board.laser}
          presenter={board.presenter}
          interactive={false}
          disableFrameCamera
          pin={pin}
          joinUrl=""
          roster={[]}
          pickedStudentIds={[]}
          attendance={[]}
          activityResponses={[]}
          nowMs={nowMs}
        />
        <div
          ref={padRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`absolute inset-0 z-20 ${
            frozen ? 'cursor-not-allowed bg-slate-950/15' : 'cursor-crosshair touch-none'
          }`}
        >
          {previewPts.length > 1 && (
            <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="h-full w-full">
              <polyline
                fill="none"
                stroke={tool === 'eraser' ? '#94a3b8' : color}
                strokeOpacity={tool === 'highlighter' ? 0.35 : 0.9}
                strokeWidth={0.008}
                strokeLinecap="round"
                strokeLinejoin="round"
                points={previewPts.map(([x, y]) => `${x},${y}`).join(' ')}
              />
            </svg>
          )}
        </div>
      </div>
    </section>
  );
}
