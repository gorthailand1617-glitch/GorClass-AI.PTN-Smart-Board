import { useState } from 'react';
import type { FormulaData } from '../types';

interface FormulaWidgetProps {
  data: FormulaData;
  interactive: boolean;
  isLightBoard?: boolean;
  onChange?: (next: FormulaData) => void;
}

const FORMULA_TEMPLATES: ReadonlyArray<{ label: string; insert: string }> = [
  { label: 'เศษส่วน a/b', insert: '(a)/(b)' },
  { label: '√x', insert: '√(x)' },
  { label: 'x²', insert: '²' },
  { label: 'xⁿ', insert: '^n' },
  { label: 'x₁', insert: '_1' },
  { label: 'π', insert: 'π' },
  { label: 'θ', insert: 'θ' },
  { label: 'α', insert: 'α' },
  { label: 'β', insert: 'β' },
  { label: 'Δ', insert: 'Δ' },
  { label: 'Σ', insert: 'Σ' },
  { label: '∫', insert: '∫' },
  { label: '±', insert: '±' },
  { label: '×', insert: '×' },
  { label: '÷', insert: '÷' },
  { label: '≤', insert: '≤' },
  { label: '≥', insert: '≥' },
  { label: '≠', insert: '≠' },
  { label: '≈', insert: '≈' },
  { label: '→', insert: '→' },
  { label: '⇌', insert: '⇌' },
  { label: '°', insert: '°' },
];

const FORMULA_PRESETS: ReadonlyArray<{ title: string; formula: string }> = [
  { title: 'สมการกำลังสอง', formula: 'x = (-b ± √(b² - 4ac)) / 2a' },
  { title: 'ทฤษฎีบทพีทาโกรัส', formula: 'a² + b² = c²' },
  { title: 'พื้นที่วงกลม', formula: 'A = πr²' },
  { title: 'กฎของนิวตัน', formula: 'ΣF = ma' },
  { title: 'กฎของโอห์ม', formula: 'V = I × R' },
  { title: 'สังเคราะห์ด้วยแสง', formula: '6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂' },
];

export function FormulaWidget({
  data,
  interactive,
  isLightBoard = false,
  onChange,
}: FormulaWidgetProps) {
  const [editing, setEditing] = useState(false);
  const color = data.color || '#38bdf8';

  return (
    <div className="flex h-full w-full flex-col justify-between gap-1.5 p-2.5 pt-8 select-none">
      {interactive && onChange ? (
        <div
          data-no-pan="true"
          onPointerDown={(e) => e.stopPropagation()}
          className="flex flex-wrap items-center justify-between gap-1"
        >
          <input
            type="text"
            value={data.title ?? ''}
            onChange={(e) => onChange({ ...data, title: e.target.value.slice(0, 60) })}
            placeholder="ชื่อสูตร (เช่น พีทาโกรัส)"
            className={`min-w-0 flex-1 rounded bg-transparent px-1 text-[11px] font-bold outline-none focus:ring-1 focus:ring-cyan-400 ${
              isLightBoard ? 'text-slate-700 placeholder-slate-400' : 'text-cyan-300 placeholder-slate-500'
            }`}
          />
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="rounded-lg bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/35"
          >
            {editing ? 'แสดงผล' : 'แก้ไขสูตร'}
          </button>
        </div>
      ) : (
        data.title && (
          <div
            className={`text-center text-xs font-bold ${
              isLightBoard ? 'text-slate-700' : 'text-cyan-300'
            }`}
          >
            {data.title}
          </div>
        )
      )}

      <div
        style={{ borderColor: `${color}66` }}
        className={`flex min-h-0 flex-1 flex-col items-center justify-center rounded-2xl border px-3 py-2 ${
          isLightBoard ? 'bg-white/85 text-slate-900' : 'bg-slate-950/75 text-white'
        }`}
      >
        {interactive && editing && onChange ? (
          <div
            data-no-pan="true"
            onPointerDown={(e) => e.stopPropagation()}
            className="flex h-full w-full flex-col gap-1.5 overflow-y-auto"
          >
            <input
              type="text"
              value={data.formula}
              onChange={(e) => onChange({ ...data, formula: e.target.value.slice(0, 200) })}
              placeholder="พิมพ์สูตร..."
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-center font-serif text-base font-bold text-white outline-none focus:border-cyan-400"
            />
            <div className="flex flex-wrap gap-1">
              {FORMULA_TEMPLATES.map((t) => (
                <button
                  key={t.label}
                  type="button"
                  onClick={() =>
                    onChange({ ...data, formula: (data.formula + t.insert).slice(0, 200) })
                  }
                  className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-200 hover:bg-cyan-500/30"
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1 border-t border-slate-800 pt-1">
              {FORMULA_PRESETS.map((p) => (
                <button
                  key={p.title}
                  type="button"
                  onClick={() => onChange({ ...data, title: p.title, formula: p.formula })}
                  className="rounded-lg border border-slate-700 bg-slate-900/90 px-1.5 py-0.5 text-[10px] text-cyan-200 hover:border-cyan-400"
                >
                  {p.title}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div
            onClick={() => interactive && setEditing(true)}
            style={{ color: isLightBoard ? '#0f172a' : color }}
            className="cursor-pointer break-words text-center font-serif text-xl sm:text-2xl font-bold tracking-wide"
            title={interactive ? 'คลิกเพื่อแก้ไขสูตร' : undefined}
          >
            {data.formula || 'a² + b² = c²'}
          </div>
        )}
      </div>
    </div>
  );
}
