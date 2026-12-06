import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Check, Eraser, RotateCcw, Sparkles, Type, X } from 'lucide-react';
import { getTextFontStack } from '../lib/canvasHelpers';
import type { TextFontFamily } from '../types';

interface HandwritingToFontModalProps {
  open: boolean;
  defaultColor?: string;
  onClose: () => void;
  onInsertText: (payload: {
    text: string;
    fontFamily: TextFontFamily;
    color: string;
    fontSize: number;
  }) => void;
}

interface StrokeTrace {
  xs: number[];
  ys: number[];
  ts: number[];
}

const FONT_CHOICES: Array<{ id: TextFontFamily; label: string; sample: string }> = [
  { id: 'mali', label: 'Mali (ลายมือน่ารัก)', sample: 'กขค Abc 123' },
  { id: 'charm', label: 'Charm (ลายมืออ่อนช้อย)', sample: 'กขค Abc 123' },
  { id: 'display', label: 'Kanit (หัวข้อทันสมัย)', sample: 'กขค Abc 123' },
  { id: 'sans', label: 'Prompt (คมชัด)', sample: 'กขค Abc 123' },
  { id: 'serif', label: 'Sarabun (สารบรรณ)', sample: 'กขค Abc 123' },
  { id: 'chakra', label: 'Chakra (วิทย์/เทค)', sample: 'กขค Abc 123' },
  { id: 'caveat', label: 'Caveat (ลายมืออังกฤษ)', sample: 'Abc 123' },
  { id: 'mono', label: 'JetBrains Mono', sample: 'x² + y² = r²' },
];

const TEXT_COLORS = ['#ffffff', '#fde047', '#38bdf8', '#4ade80', '#fb7185', '#c4b5fd', '#0f172a'];

async function recognizeViaNativeApi(
  traces: StrokeTrace[],
  lang: 'th' | 'en',
): Promise<string[] | null> {
  const nav = navigator as unknown as {
    createHandwritingRecognizer?: (opts: { languages: string[] }) => Promise<{
      startDrawing: (opts?: { recognitionType?: string }) => {
        addStroke: (stroke: unknown) => void;
        getPrediction: () => Promise<Array<{ text: string }>>;
      };
    }>;
  };
  const HwStrokeCtor = (window as unknown as {
    HandwritingStroke?: new () => { addPoint: (pt: { x: number; y: number; t: number }) => void };
  }).HandwritingStroke;
  if (!nav?.createHandwritingRecognizer || !HwStrokeCtor) return null;
  try {
    const recognizer = await nav.createHandwritingRecognizer({
      languages: lang === 'th' ? ['th', 'en'] : ['en'],
    });
    const drawing = recognizer.startDrawing({ recognitionType: 'text' });
    for (const tr of traces) {
      const s = new HwStrokeCtor();
      for (let i = 0; i < tr.xs.length; i++) {
        s.addPoint({ x: tr.xs[i], y: tr.ys[i], t: tr.ts[i] });
      }
      drawing.addStroke(s);
    }
    const preds = await drawing.getPrediction();
    return preds.map((p) => p.text).filter(Boolean);
  } catch {
    return null;
  }
}

async function recognizeViaGoogleInputTools(
  traces: StrokeTrace[],
  lang: 'th' | 'en',
  width: number,
  height: number,
): Promise<string[]> {
  const itc = lang === 'th' ? 'th-t-i0-handwrit' : 'en-t-i0-handwrit';
  const ink = traces.map((tr) => [tr.xs, tr.ys, tr.ts]);
  const res = await fetch(
    `https://inputtools.google.com/request?itc=${encodeURIComponent(itc)}&app=demopage`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        options: 'enable_pre_space',
        requests: [
          {
            writing_guide: { writing_area_width: width, writing_area_height: height },
            ink,
            language: lang,
          },
        ],
      }),
    },
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as unknown[];
  if (data[0] !== 'SUCCESS' || !Array.isArray(data[1])) return [];
  const firstGroup = data[1][0] as unknown[];
  const candidates = Array.isArray(firstGroup?.[1]) ? (firstGroup[1] as string[]) : [];
  return candidates.filter((c) => typeof c === 'string' && c.trim().length > 0);
}

export function HandwritingToFontModal({
  open,
  defaultColor = '#ffffff',
  onClose,
  onInsertText,
}: HandwritingToFontModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tracesRef = useRef<StrokeTrace[]>([]);
  const activeTraceRef = useRef<StrokeTrace | null>(null);
  const startTimeRef = useRef<number>(Date.now());
  const autoRecognizeTimerRef = useRef<number | null>(null);

  const [lang, setLang] = useState<'th' | 'en'>('th');
  const [strokeCount, setStrokeCount] = useState(0);
  const [recognizedText, setRecognizedText] = useState('');
  const [candidates, setCandidates] = useState<string[]>([]);
  const [recognizing, setRecognizing] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [fontFamily, setFontFamily] = useState<TextFontFamily>('mali');
  const [color, setColor] = useState(defaultColor === '#0f172a' ? '#ffffff' : defaultColor);
  const [fontSize, setFontSize] = useState(34);

  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Faint writing guide line
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(16, canvas.height * 0.68);
    ctx.lineTo(canvas.width - 16, canvas.height * 0.68);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const all = [...tracesRef.current, ...(activeTraceRef.current ? [activeTraceRef.current] : [])];
    for (const tr of all) {
      if (tr.xs.length === 0) continue;
      ctx.beginPath();
      ctx.moveTo(tr.xs[0], tr.ys[0]);
      for (let i = 1; i < tr.xs.length; i++) {
        ctx.lineTo(tr.xs[i], tr.ys[i]);
      }
      ctx.stroke();
    }
  }, []);

  const runRecognition = useCallback(async () => {
    const traces = tracesRef.current;
    if (traces.length === 0) {
      setCandidates([]);
      return;
    }
    const canvas = canvasRef.current;
    const width = canvas?.width ?? 640;
    const height = canvas?.height ?? 220;
    setRecognizing(true);
    setStatusNote(null);
    try {
      let list = await recognizeViaNativeApi(traces, lang);
      if (!list || list.length === 0) {
        list = await recognizeViaGoogleInputTools(traces, lang, width, height);
      }
      if (list.length > 0) {
        setCandidates(list.slice(0, 6));
        setRecognizedText(list[0]);
      } else {
        setStatusNote('ยังอ่านลายมือไม่ออก ลองเขียนตัวใหญ่ขึ้นหรือพิมพ์แก้ด้านล่างได้');
      }
    } catch {
      setStatusNote('แปลงลายมืออัตโนมัติไม่สำเร็จ (อาจออฟไลน์) — พิมพ์ข้อความในช่องด้านล่างเพื่อใช้ฟ้อนท์สวยๆ ได้ทันที');
    } finally {
      setRecognizing(false);
    }
  }, [lang]);

  useEffect(() => {
    if (!open) return;
    tracesRef.current = [];
    activeTraceRef.current = null;
    setStrokeCount(0);
    setRecognizedText('');
    setCandidates([]);
    setStatusNote(null);
    const id = window.requestAnimationFrame(() => redrawCanvas());
    return () => {
      window.cancelAnimationFrame(id);
      if (autoRecognizeTimerRef.current !== null) {
        window.clearTimeout(autoRecognizeTimerRef.current);
      }
    };
  }, [open, redrawCanvas]);

  if (!open) return null;

  const getCanvasPoint = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width);
    const y = Math.round(((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height);
    return { x, y, t: Math.max(0, Date.now() - startTimeRef.current) };
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    if (autoRecognizeTimerRef.current !== null) {
      window.clearTimeout(autoRecognizeTimerRef.current);
      autoRecognizeTimerRef.current = null;
    }
    if (tracesRef.current.length === 0) {
      startTimeRef.current = Date.now();
    }
    const pt = getCanvasPoint(e);
    activeTraceRef.current = { xs: [pt.x], ys: [pt.y], ts: [pt.t] };
    redrawCanvas();
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const cur = activeTraceRef.current;
    if (!cur) return;
    const pt = getCanvasPoint(e);
    cur.xs.push(pt.x);
    cur.ys.push(pt.y);
    cur.ts.push(pt.t);
    redrawCanvas();
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const cur = activeTraceRef.current;
    activeTraceRef.current = null;
    if (cur && cur.xs.length > 0) {
      tracesRef.current = [...tracesRef.current, cur];
      setStrokeCount(tracesRef.current.length);
      redrawCanvas();
      autoRecognizeTimerRef.current = window.setTimeout(() => {
        autoRecognizeTimerRef.current = null;
        void runRecognition();
      }, 650);
    }
  };

  const handleUndoStroke = () => {
    if (tracesRef.current.length === 0) return;
    tracesRef.current = tracesRef.current.slice(0, -1);
    setStrokeCount(tracesRef.current.length);
    redrawCanvas();
    if (tracesRef.current.length > 0) {
      void runRecognition();
    } else {
      setCandidates([]);
    }
  };

  const handleClearPad = () => {
    tracesRef.current = [];
    activeTraceRef.current = null;
    setStrokeCount(0);
    setCandidates([]);
    setRecognizedText('');
    setStatusNote(null);
    redrawCanvas();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-3xl border border-slate-700 bg-slate-900 p-4 shadow-2xl sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-300">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-white">
                เขียนตัวอักษร → แปลงเป็นฟ้อนท์สวยๆ
              </h3>
              <p className="text-[11px] text-slate-400">
                เขียนด้วยนิ้ว ปากกา S Pen หรือเมาส์ แล้วเลือกแบบอักษรที่ชอบเพื่อวางลงกระดาน
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {(['th', 'en'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={`rounded-xl px-2.5 py-1 text-xs font-bold transition ${
                  lang === code
                    ? 'bg-cyan-500 text-slate-950'
                    : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {code === 'th' ? 'ไทย (TH)' : 'EN / 123'}
              </button>
            ))}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              title="ปิด"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Handwriting Pad */}
        <div className="mt-3">
          <div className="relative overflow-hidden rounded-2xl border border-cyan-500/35 bg-slate-950">
            <canvas
              ref={canvasRef}
              width={640}
              height={210}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="h-44 w-full cursor-crosshair touch-none sm:h-48"
            />
            {strokeCount === 0 && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-500">
                เขียนคำหรือตัวอักษรตรงนี้ (ระบบจะแปลงเป็นข้อความอัตโนมัติหลังยกปากกา)
              </div>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleUndoStroke}
                disabled={strokeCount === 0}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                ย้อนเส้น
              </button>
              <button
                type="button"
                onClick={handleClearPad}
                disabled={strokeCount === 0 && !recognizedText}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
              >
                <Eraser className="h-3.5 w-3.5" />
                ล้างช่องเขียน
              </button>
            </div>
            <button
              type="button"
              onClick={() => void runRecognition()}
              disabled={strokeCount === 0 || recognizing}
              className="inline-flex items-center gap-1 rounded-xl bg-cyan-500/20 px-3 py-1 text-xs font-bold text-cyan-200 ring-1 ring-cyan-400/50 hover:bg-cyan-500/30 disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {recognizing ? 'กำลังอ่านลายมือ...' : 'แปลงลายมือทันที'}
            </button>
          </div>
        </div>

        {/* Candidate chips */}
        {candidates.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-400">คำแนะนำ:</span>
            {candidates.map((cand, idx) => (
              <button
                key={`${cand}-${idx}`}
                type="button"
                onClick={() => setRecognizedText(cand)}
                className={`rounded-lg border px-2.5 py-0.5 text-xs font-semibold transition ${
                  recognizedText === cand
                    ? 'border-cyan-400 bg-cyan-500/25 text-white'
                    : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-cyan-500/50'
                }`}
              >
                {cand}
              </button>
            ))}
          </div>
        )}

        {statusNote && (
          <p className="mt-2 text-[11px] text-amber-300">{statusNote}</p>
        )}

        {/* Editable Result + Live Font Preview */}
        <div className="mt-3 rounded-2xl border border-slate-800 bg-slate-950/80 p-3">
          <div className="flex items-center gap-2">
            <Type className="h-4 w-4 shrink-0 text-cyan-300" />
            <input
              type="text"
              value={recognizedText}
              onChange={(e) => setRecognizedText(e.target.value)}
              placeholder="ข้อความที่ได้ (แก้ไขเพิ่มเติมได้)..."
              style={{
                fontFamily: getTextFontStack(fontFamily),
                color: color === '#0f172a' ? '#ffffff' : color,
                fontSize: `${Math.min(28, Math.max(18, Math.round(fontSize * 0.68)))}px`,
              }}
              className="w-full bg-transparent font-semibold placeholder-slate-600 focus:outline-none"
            />
          </div>
        </div>

        {/* Font Picker Grid */}
        <div className="mt-3">
          <div className="mb-1.5 text-[11px] font-semibold text-slate-400">
            เลือกแบบฟ้อนท์สวยๆ
          </div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {FONT_CHOICES.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFontFamily(f.id)}
                className={`rounded-xl border px-2 py-1.5 text-left transition ${
                  fontFamily === f.id
                    ? 'border-cyan-400 bg-cyan-500/15 text-white'
                    : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600'
                }`}
              >
                <div className="truncate text-[10px] text-slate-400">{f.label}</div>
                <div
                  style={{ fontFamily: getTextFontStack(f.id) }}
                  className="truncate text-sm font-semibold"
                >
                  {recognizedText.trim() || f.sample}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Color & Size + Submit */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              {TEXT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  style={{ backgroundColor: c }}
                  className={`h-5 w-5 rounded-full border transition ${
                    color === c
                      ? 'ring-2 ring-cyan-300 ring-offset-1 ring-offset-slate-900'
                      : 'border-slate-600 opacity-80 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-300">
              <span>ขนาด</span>
              <input
                type="range"
                min={20}
                max={72}
                step={2}
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                className="w-20 accent-cyan-400"
              />
              <span className="font-mono text-cyan-300">{fontSize}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={!recognizedText.trim()}
            onClick={() => {
              onInsertText({
                text: recognizedText.trim(),
                fontFamily,
                color,
                fontSize,
              });
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-lg transition hover:bg-cyan-300 disabled:opacity-40"
          >
            <Check className="h-4 w-4" />
            วางลงกระดาน
          </button>
        </div>
      </div>
    </div>
  );
}
