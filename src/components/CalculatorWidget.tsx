import { Compass, Ruler } from 'lucide-react';
import type { CalculatorData } from '../types';

interface CalculatorWidgetProps {
  data: CalculatorData;
  interactive: boolean;
  onChange?: (next: CalculatorData) => void;
}

function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0 || n > 170) return NaN;
  let res = 1;
  for (let i = 2; i <= n; i += 1) res *= i;
  return res;
}

function safeEvalSciMath(expr: string, angleUnit: 'DEG' | 'RAD'): string {
  const toRad = angleUnit === 'DEG' ? (Math.PI / 180) : 1;
  const sin = (x: number) => Math.sin(x * toRad);
  const cos = (x: number) => Math.cos(x * toRad);
  const tan = (x: number) => Math.tan(x * toRad);
  const log = (x: number) => Math.log10(x);
  const ln = (x: number) => Math.log(x);
  const sqrt = (x: number) => Math.sqrt(x);

  const cleaned = expr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/\^/g, '**')
    .replace(/π/g, String(Math.PI))
    .replace(/\be\b/g, String(Math.E))
    .replace(/(\d+)!/g, 'fact($1)');

  const stripped = cleaned.replace(/\b(sin|cos|tan|log|ln|sqrt|fact)\b/g, '');
  if (!/^[0-9+\-*/().\s*]+$/.test(stripped)) return 'Error';

  try {
    const fn = new Function(
      'sin',
      'cos',
      'tan',
      'log',
      'ln',
      'sqrt',
      'fact',
      `"use strict"; return (${cleaned});`,
    );
    const val = fn(sin, cos, tan, log, ln, sqrt, factorial);
    if (typeof val !== 'number' || !Number.isFinite(val)) return 'Error';
    return String(Math.round(val * 1_000_000_000) / 1_000_000_000);
  } catch {
    return 'Error';
  }
}

const BASIC_KEYS = [
  ['C', '(', ')', '÷'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '-'],
  ['1', '2', '3', '+'],
  ['0', '.', '√', '='],
];

const SCI_KEYS = [
  ['sin', 'cos', 'tan', 'π'],
  ['log', 'ln', 'x²', '^'],
  ['C', '(', ')', '÷'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '-'],
  ['1', '2', '3', '+'],
  ['0', '.', '√', '='],
];

export function CalculatorWidget({ data, interactive, onChange }: CalculatorWidgetProps) {
  const mode = data.mode ?? 'sci';
  const angleUnit = data.angleUnit ?? 'DEG';
  const keys = mode === 'sci' ? SCI_KEYS : BASIC_KEYS;

  const pressKey = (key: string) => {
    if (!interactive || !onChange) return;
    if (key === 'C') {
      onChange({ ...data, expr: '', result: '0' });
      return;
    }
    if (key === '=') {
      if (!data.expr.trim()) return;
      onChange({ ...data, result: safeEvalSciMath(data.expr, angleUnit) });
      return;
    }
    if (key === '√') {
      onChange({ ...data, expr: (data.expr + 'sqrt(').slice(0, 64) });
      return;
    }
    if (key === 'sin' || key === 'cos' || key === 'tan' || key === 'log' || key === 'ln') {
      onChange({ ...data, expr: (data.expr + `${key}(`).slice(0, 64) });
      return;
    }
    if (key === 'x²') {
      onChange({ ...data, expr: (data.expr + '^2').slice(0, 64) });
      return;
    }
    onChange({ ...data, expr: (data.expr + key).slice(0, 64) });
  };

  return (
    <div className="flex h-full w-full flex-col gap-1.5 rounded-2xl bg-slate-950/90 p-2.5 pt-8 text-slate-100 select-none">
      {interactive && onChange && (
        <div
          data-no-pan="true"
          onPointerDown={(e) => e.stopPropagation()}
          className="flex items-center justify-between text-[10px]"
        >
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => onChange({ ...data, mode: 'basic' })}
              className={`rounded px-1.5 py-0.5 font-bold ${
                mode === 'basic' ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
            >
              พื้นฐาน
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...data, mode: 'sci' })}
              className={`rounded px-1.5 py-0.5 font-bold ${
                mode === 'sci' ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
            >
              วิทย์ (Sci)
            </button>
          </div>
          {mode === 'sci' && (
            <button
              type="button"
              onClick={() => onChange({ ...data, angleUnit: angleUnit === 'DEG' ? 'RAD' : 'DEG' })}
              className="rounded bg-indigo-500/25 px-1.5 py-0.5 font-mono font-bold text-indigo-200"
            >
              {angleUnit}
            </button>
          )}
        </div>
      )}

      <div className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-right font-mono">
        <div className="min-h-[1rem] truncate text-[11px] text-slate-400">
          {data.expr || '0'}
        </div>
        <div className="truncate text-lg font-bold text-cyan-300">{data.result || '0'}</div>
      </div>

      {interactive ? (
        <div
          data-no-pan="true"
          onPointerDown={(e) => e.stopPropagation()}
          className="grid flex-1 grid-cols-4 gap-1"
        >
          {keys.flat().map((k) => {
            const isOp = k === '÷' || k === '×' || k === '-' || k === '+';
            const isEq = k === '=';
            const isClear = k === 'C';
            const isSci =
              k === 'sin' ||
              k === 'cos' ||
              k === 'tan' ||
              k === 'log' ||
              k === 'ln' ||
              k === 'x²' ||
              k === '^' ||
              k === 'π';
            return (
              <button
                key={k}
                type="button"
                onClick={() => pressKey(k)}
                className={`rounded-xl text-xs font-bold transition ${
                  isEq
                    ? 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
                    : isClear
                      ? 'bg-rose-500/25 text-rose-200 hover:bg-rose-500/40'
                      : isOp
                        ? 'bg-indigo-500/25 text-indigo-200 hover:bg-indigo-500/40'
                        : isSci
                          ? 'bg-slate-900 text-amber-200 border border-slate-700/70 hover:bg-slate-800'
                          : 'bg-slate-800/90 text-slate-100 hover:bg-slate-700'
                }`}
              >
                {k}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center gap-1 text-xs text-slate-400">
          <Ruler className="h-3.5 w-3.5" />
          <Compass className="h-3.5 w-3.5" />
          <span>เครื่องคิดเลขวิทยาศาสตร์ ({angleUnit})</span>
        </div>
      )}
    </div>
  );
}
