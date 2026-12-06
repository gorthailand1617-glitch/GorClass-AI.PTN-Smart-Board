import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Eraser, Pen, Send, Trash2 } from 'lucide-react';

interface StudentMiniBoardPadProps {
  onSubmitDrawing: (dataUrl: string) => Promise<void>;
}

const COLORS = ['#22d3ee', '#facc15', '#f43f5e', '#34d399', '#ffffff'];

export function StudentMiniBoardPad({ onSubmitDrawing }: StudentMiniBoardPadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const [color, setColor] = useState('#22d3ee');
  const [eraser, setEraser] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentOk, setSentOk] = useState(false);

  const fillBg = () => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#090D16';
    ctx.fillRect(0, 0, c.width, c.height);
  };

  useEffect(() => {
    fillBg();
  }, []);

  const toCanvasPt = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current;
    if (!c) return { x: 0, y: 0 };
    const rect = c.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * c.width,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * c.height,
    };
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = toCanvasPt(e);
    lastPtRef.current = pt;
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, eraser ? 9 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = eraser ? '#090D16' : color;
      ctx.fill();
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPtRef.current) return;
    e.preventDefault();
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pt = toCanvasPt(e);
    ctx.beginPath();
    ctx.moveTo(lastPtRef.current.x, lastPtRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.strokeStyle = eraser ? '#090D16' : color;
    ctx.lineWidth = eraser ? 18 : 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    lastPtRef.current = pt;
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPtRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleSend = async () => {
    const c = canvasRef.current;
    if (!c || sending) return;
    setSending(true);
    setSentOk(false);
    try {
      let dataUrl = c.toDataURL('image/webp', 0.72);
      if (dataUrl.length > 42000 || !dataUrl.startsWith('data:image/webp')) {
        dataUrl = c.toDataURL('image/jpeg', 0.65);
      }
      await onSubmitDrawing(dataUrl);
      setSentOk(true);
      window.setTimeout(() => setSentOk(false), 2500);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setEraser(false)}
            className={`rounded-lg p-1.5 ${
              !eraser ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800 text-slate-300'
            }`}
            title="ปากกา"
          >
            <Pen className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setEraser(true)}
            className={`rounded-lg p-1.5 ${
              eraser ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
            }`}
            title="ยางลบ"
          >
            <Eraser className="h-3.5 w-3.5" />
          </button>
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                setColor(c);
                setEraser(false);
              }}
              style={{ backgroundColor: c }}
              className={`h-5 w-5 rounded-full border-2 ${
                !eraser && color === c ? 'border-white scale-110' : 'border-transparent'
              }`}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={fillBg}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
        >
          <Trash2 className="h-3 w-3" /> ล้างกระดาน
        </button>
      </div>

      <canvas
        ref={canvasRef}
        width={560}
        height={315}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="aspect-video w-full cursor-crosshair rounded-2xl border border-slate-700 bg-[#090D16] touch-none"
      />

      <button
        type="button"
        disabled={sending}
        onClick={() => void handleSend()}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg disabled:opacity-50"
      >
        <Send className="h-4 w-4" />
        {sending ? 'กำลังส่ง...' : sentOk ? 'ส่งผลงานให้ครูแล้ว!' : 'ส่งกระดานคำตอบให้คุณครู'}
      </button>
    </div>
  );
}
