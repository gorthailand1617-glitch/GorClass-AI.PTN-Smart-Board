import type { CalculatorData } from '../types';

interface CalculatorWidgetProps {
  data: CalculatorData;
  interactive: boolean;
  onChange?: (next: CalculatorData) => void;
}

function safeEvalMath(expr: string): string {
  const cleaned = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/π/g, String(Math.PI));
  if (!/^[0-9+\-*/().\s]+$/.test(cleaned)) return 'Error';
  try {
    // Safe arithmetic-only evaluator after strict whitelist regex
    const fn = new Function(`"use strict"; return (${cleaned});`);
    const val = fn();
    if (typeof val !== 'number' || !Number.isFinite(val)) return 'Error';
    return String(Math.round(val * 1_000_000) / 1_000_000);
  } catch {
    return 'Error';
  }
}

const KEYS = [
  ['C', '(', ')', '÷'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '-'],
  ['1', '2', '3', '+'],
  ['0', '.', '√', '='],
];

export function CalculatorWidget({ data, interactive, onChange }: CalculatorWidgetProps) {
  const pressKey = (key: string) => {
    if (!interactive || !onChange) return;
    if (key === 'C') {
      onChange({ expr: '', result: '0' });
      return;
    }
    if (key === '=') {
      if (!data.expr.trim()) return;
      onChange({ ...data, result: safeEvalMath(data.expr) });
      return;
    }
    if (key === '√') {
      const base = data.expr ? Number(safeEvalMath(data.expr)) : Number(data.result);
      if (!Number.isFinite(base) || base < 0) {
        onChange({ expr: data.expr, result: 'Error' });
        return;
      }
      const res = String(Math.round(Math.sqrt(base) * 1_000_000) / 1_000_000);
      onChange({ expr: `√(${base})`, result: res });
      return;
    }
    const nextExpr = (data.expr + key).slice(0, 48);
    onChange({ ...data, expr: nextExpr });
  };

  return (
    <div className="flex h-full w-full flex-col gap-1.5 rounded-2xl bg-slate-950/90 p-2.5 pt-8 text-slate-100 select-none">
      <div className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-right font-mono">
        <div className="min-h-[1rem] truncate text-[11px] text-slate-400">
          {data.expr || '0'}
        </div>
        <div className="truncate text-xl font-bold text-cyan-300">{data.result || '0'}</div>
      </div>

      {interactive ? (
        <div
          data-no-pan="true"
          onPointerDown={(e) => e.stopPropagation()}
          className="grid flex-1 grid-cols-4 gap-1"
        >
          {KEYS.flat().map((k) => {
            const isOp = k === '÷' || k === '×' || k === '-' || k === '+';
            const isEq = k === '=';
            const isClear = k === 'C';
            return (
              <button
                key={k}
                type="button"
                onClick={() => pressKey(k)}
                className={`rounded-xl text-sm font-bold transition ${
                  isEq
                    ? 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
                    : isClear
                      ? 'bg-rose-500/25 text-rose-200 hover:bg-rose-500/40'
                      : isOp
                        ? 'bg-indigo-500/25 text-indigo-200 hover:bg-indigo-500/40'
                        : 'bg-slate-800/90 text-slate-100 hover:bg-slate-700'
                }`}
              >
                {k}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
          เครื่องคิดเลขห้องเรียน
        </div>
      )}
    </div>
  );
}
