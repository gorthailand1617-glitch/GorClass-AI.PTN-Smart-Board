import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Dices,
  Eraser,
  Highlighter,
  Monitor,
  Pen,
  Play,
  Pause,
  Radio,
  Undo2,
} from 'lucide-react';
import { encodePresenterCommand } from '../lib/canvasHelpers';
import { appendPointIfFarEnough, normalizePoint } from '../lib/whiteboardEngine';
import type { CanvasBoardPayload, PresenterCommand, WhiteboardTool } from '../types';
import { SmartBoardCanvas } from './SmartBoardCanvas';

interface StudentPresenterDeckProps {
  pin: string;
  board: CanvasBoardPayload;
  nowMs: number;
  disabled?: boolean;
  onSendCommand: (encoded: string) => Promise<void>;
}

const COLORS = ['#22d3ee', '#facc15', '#f43f5e', '#34d399', '#ffffff'];

export function StudentPresenterDeck({
  pin,
  board,
  nowMs,
  disabled = false,
  onSendCommand,
}: StudentPresenterDeckProps) {
  const [mode, setMode] = useState<'laser' | 'draw'>('draw');
  const [tool, setTool] = useState<WhiteboardTool>('pen');
  const [color, setColor] = useState('#facc15');
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const pointsRef = useRef<Array<[number, number]>>([]);
  const drawingRef = useRef(false);
  const nonceRef = useRef(1);
  const lastLaserRef = useRef(0);

  const activePage = board.pages[board.activePageIndex] ?? board.pages[0];
  if (!activePage) return null;

  const pdfSlideItem = activePage.items.find((it) => it.data.kind === 'pdf_slide');
  const diceItem = activePage.items.find((it) => it.data.kind === 'dice');
  const youtubeItem = activePage.items.find((it) => it.data.kind === 'youtube');

  const emitCmd = (cmd: PresenterCommand) => {
    if (disabled) return;
    const encoded = encodePresenterCommand(cmd);
    void onSendCommand(encoded).catch(() => {});
  };

  const nextNonce = () => {
    nonceRef.current += 1;
    return Date.now() * 100 + (nonceRef.current % 100);
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || !overlayRef.current) return;
    e.preventDefault();
    overlayRef.current.setPointerCapture(e.pointerId);
    const rect = overlayRef.current.getBoundingClientRect();
    const pt = normalizePoint(e.clientX, e.clientY, rect);
    drawingRef.current = true;

    if (mode === 'laser') {
      lastLaserRef.current = Date.now();
      emitCmd({ kind: 'laser', x: pt[0], y: pt[1], active: true, nonce: nextNonce() });
    } else {
      pointsRef.current = [pt];
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drawingRef.current || !overlayRef.current || disabled) return;
    e.preventDefault();
    const rect = overlayRef.current.getBoundingClientRect();
    const pt = normalizePoint(e.clientX, e.clientY, rect);

    if (mode === 'laser') {
      const now = Date.now();
      if (now - lastLaserRef.current >= 90) {
        lastLaserRef.current = now;
        emitCmd({ kind: 'laser', x: pt[0], y: pt[1], active: true, nonce: nextNonce() });
      }
      return;
    }

    pointsRef.current = appendPointIfFarEnough(pointsRef.current, pt);
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (overlayRef.current?.hasPointerCapture(e.pointerId)) {
      overlayRef.current.releasePointerCapture(e.pointerId);
    }

    if (mode === 'laser') {
      emitCmd({ kind: 'laser', x: 0.5, y: 0.5, active: false, nonce: nextNonce() });
      return;
    }

    if (pointsRef.current.length > 0 && !disabled) {
      const n = nextNonce();
      emitCmd({
        kind: 'stroke',
        stroke: {
          id: `stu-${n}`,
          tool,
          color,
          width: tool === 'highlighter' ? 10 : 4,
          points: pointsRef.current,
        },
        nonce: n,
      });
    }
    pointsRef.current = [];
  };

  return (
    <section className="rounded-3xl border-2 border-emerald-400/50 bg-gradient-to-b from-emerald-950/35 to-slate-900 p-4 shadow-2xl space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 text-xs font-bold text-emerald-300">
          <Monitor className="h-4 w-4" />
          คุณได้รับสิทธิ์ควบคุมจอใหญ่จากคุณครู!
        </div>
        <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
          แตะวาด/ชี้บนกระดานด้านล่าง
        </span>
      </div>

      {/* Live 1:1 Mirror Preview with Touch Control Surface */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-700">
        <SmartBoardCanvas
          page={activePage}
          laser={board.laser}
          presenter={board.presenter}
          interactive={false}
          pin={pin}
          joinUrl=""
          roster={[]}
          pickedStudentIds={[]}
          attendance={[]}
          activityResponses={[]}
          nowMs={nowMs}
        />
        <div
          ref={overlayRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="absolute inset-0 z-40 cursor-crosshair touch-none"
        />
      </div>

      {/* Draw / Laser Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setMode('draw');
              setTool('pen');
            }}
            className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 font-bold ${
              mode === 'draw' && tool === 'pen'
                ? 'bg-cyan-500 text-slate-950'
                : 'bg-slate-950 text-slate-300'
            }`}
          >
            <Pen className="h-3.5 w-3.5" /> ปากกา
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('draw');
              setTool('highlighter');
            }}
            className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 font-bold ${
              mode === 'draw' && tool === 'highlighter'
                ? 'bg-amber-400 text-slate-950'
                : 'bg-slate-950 text-slate-300'
            }`}
          >
            <Highlighter className="h-3.5 w-3.5" /> ไฮไลต์
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('draw');
              setTool('eraser');
            }}
            className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 font-bold ${
              mode === 'draw' && tool === 'eraser'
                ? 'bg-rose-500 text-white'
                : 'bg-slate-950 text-slate-300'
            }`}
          >
            <Eraser className="h-3.5 w-3.5" /> ลบ
          </button>
          <button
            type="button"
            onClick={() => setMode('laser')}
            className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 font-bold ${
              mode === 'laser' ? 'bg-rose-600 text-white' : 'bg-slate-950 text-slate-300'
            }`}
          >
            <Radio className="h-3.5 w-3.5" /> เลเซอร์
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => emitCmd({ kind: 'undo_stroke', nonce: nextNonce() })}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200 disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" /> ย้อน
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                setColor(c);
                setMode('draw');
              }}
              className={`h-5 w-5 rounded-full border ${
                color === c ? 'scale-110 border-white ring-2 ring-cyan-400' : 'border-slate-700'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </div>

      {/* Quick Slide / Page / Widget Remote Buttons */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {board.pages.length > 1 && (
          <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950 px-2 py-1">
            <button
              type="button"
              disabled={disabled || board.activePageIndex <= 0}
              onClick={() => emitCmd({ kind: 'page', delta: -1, nonce: nextNonce() })}
              className="rounded p-1 text-slate-200 disabled:opacity-35"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="font-mono font-bold text-cyan-200">
              หน้า {board.activePageIndex + 1}/{board.pages.length}
            </span>
            <button
              type="button"
              disabled={disabled || board.activePageIndex >= board.pages.length - 1}
              onClick={() => emitCmd({ kind: 'page', delta: 1, nonce: nextNonce() })}
              className="rounded p-1 text-slate-200 disabled:opacity-35"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {pdfSlideItem && (
          <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950 px-2 py-1">
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                emitCmd({ kind: 'slide', itemId: pdfSlideItem.id, delta: -1, nonce: nextNonce() })
              }
              className="rounded px-2 py-1 font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-40"
            >
              ◀ สไลด์ก่อน
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                emitCmd({ kind: 'slide', itemId: pdfSlideItem.id, delta: 1, nonce: nextNonce() })
              }
              className="rounded px-2 py-1 font-bold text-cyan-200 hover:bg-slate-800 disabled:opacity-40"
            >
              สไลด์ถัดไป ▶
            </button>
          </div>
        )}

        {diceItem && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => emitCmd({ kind: 'dice', itemId: diceItem.id, nonce: nextNonce() })}
            className="inline-flex items-center gap-1 rounded-xl bg-purple-600 px-3 py-1.5 font-bold text-white disabled:opacity-40"
          >
            <Dices className="h-3.5 w-3.5" /> ทอยลูกเต๋า
          </button>
        )}

        {youtubeItem && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                emitCmd({
                  kind: 'yt',
                  itemId: youtubeItem.id,
                  action: 'play',
                  nonce: nextNonce(),
                })
              }
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1.5 font-bold text-white disabled:opacity-40"
            >
              <Play className="h-3 w-3" /> เล่นคลิป
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                emitCmd({
                  kind: 'yt',
                  itemId: youtubeItem.id,
                  action: 'pause',
                  nonce: nextNonce(),
                })
              }
              className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-2.5 py-1.5 font-bold text-white disabled:opacity-40"
            >
              <Pause className="h-3 w-3" /> หยุด
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
