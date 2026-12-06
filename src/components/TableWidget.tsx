import { Minus, Plus } from 'lucide-react';
import type { TableData } from '../types';

interface TableWidgetProps {
  data: TableData;
  interactive: boolean;
  isLightBoard?: boolean;
  onChange?: (next: TableData) => void;
}

const HEADER_COLORS = ['#0891b2', '#4f46e5', '#059669', '#d97706', '#e11d48'];

export function TableWidget({
  data,
  interactive,
  isLightBoard = false,
  onChange,
}: TableWidgetProps) {
  const rows = data.rows.length > 0 ? data.rows : [['หัวข้อ 1', 'หัวข้อ 2'], ['', '']];
  const colCount = rows[0]?.length ?? 2;
  const headerColor = data.headerColor || '#0891b2';

  const updateCell = (rIdx: number, cIdx: number, val: string) => {
    if (!onChange) return;
    const nextRows = rows.map((row, r) =>
      r === rIdx ? row.map((cell, c) => (c === cIdx ? val.slice(0, 120) : cell)) : row,
    );
    onChange({ ...data, rows: nextRows });
  };

  const addRow = () => {
    if (!onChange || rows.length >= 8) return;
    onChange({ ...data, rows: [...rows, Array.from({ length: colCount }, () => '')] });
  };

  const removeRow = () => {
    if (!onChange || rows.length <= 2) return;
    onChange({ ...data, rows: rows.slice(0, -1) });
  };

  const addCol = () => {
    if (!onChange || colCount >= 8) return;
    onChange({
      ...data,
      rows: rows.map((row, idx) => [...row, idx === 0 ? `หัวข้อ ${colCount + 1}` : '']),
    });
  };

  const removeCol = () => {
    if (!onChange || colCount <= 2) return;
    onChange({ ...data, rows: rows.map((row) => row.slice(0, -1)) });
  };

  return (
    <div className="flex h-full w-full flex-col gap-1.5 overflow-hidden p-2 pt-8 select-none">
      {interactive && onChange && (
        <div
          data-no-pan="true"
          onPointerDown={(e) => e.stopPropagation()}
          className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-300"
        >
          <div className="flex items-center gap-1">
            <span className="font-bold text-slate-400">แถว:</span>
            <button
              type="button"
              onClick={removeRow}
              disabled={rows.length <= 2}
              className="rounded bg-slate-800 px-1 py-0.5 hover:bg-slate-700 disabled:opacity-35"
            >
              <Minus className="h-2.5 w-2.5" />
            </button>
            <span className="font-mono font-bold">{rows.length}</span>
            <button
              type="button"
              onClick={addRow}
              disabled={rows.length >= 8}
              className="rounded bg-slate-800 px-1 py-0.5 hover:bg-slate-700 disabled:opacity-35"
            >
              <Plus className="h-2.5 w-2.5" />
            </button>
            <span className="ml-1.5 font-bold text-slate-400">คอลัมน์:</span>
            <button
              type="button"
              onClick={removeCol}
              disabled={colCount <= 2}
              className="rounded bg-slate-800 px-1 py-0.5 hover:bg-slate-700 disabled:opacity-35"
            >
              <Minus className="h-2.5 w-2.5" />
            </button>
            <span className="font-mono font-bold">{colCount}</span>
            <button
              type="button"
              onClick={addCol}
              disabled={colCount >= 8}
              className="rounded bg-slate-800 px-1 py-0.5 hover:bg-slate-700 disabled:opacity-35"
            >
              <Plus className="h-2.5 w-2.5" />
            </button>
          </div>
          <div className="flex items-center gap-1">
            {HEADER_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => onChange({ ...data, headerColor: c })}
                style={{ backgroundColor: c }}
                className={`h-3.5 w-3.5 rounded-full border ${
                  headerColor === c ? 'border-white scale-110' : 'border-transparent'
                }`}
              />
            ))}
          </div>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-slate-700/70">
        <table className="h-full w-full border-collapse text-xs">
          <tbody>
            {rows.map((row, rIdx) => (
              <tr
                key={rIdx}
                style={rIdx === 0 ? { backgroundColor: headerColor } : undefined}
                className={
                  rIdx === 0
                    ? 'text-white font-bold'
                    : isLightBoard
                      ? 'bg-white/75 text-slate-900'
                      : 'bg-slate-950/65 text-slate-100'
                }
              >
                {row.map((cell, cIdx) => (
                  <td
                    key={cIdx}
                    className={`border px-1.5 py-1 ${
                      isLightBoard ? 'border-slate-300' : 'border-slate-700/80'
                    }`}
                  >
                    {interactive && onChange ? (
                      <input
                        type="text"
                        value={cell}
                        data-no-pan="true"
                        onPointerDown={(e) => e.stopPropagation()}
                        onChange={(e) => updateCell(rIdx, cIdx, e.target.value)}
                        placeholder={rIdx === 0 ? `หัวข้อ ${cIdx + 1}` : '...'}
                        className={`w-full bg-transparent text-center outline-none focus:ring-1 focus:ring-cyan-400 rounded ${
                          rIdx === 0
                            ? 'font-bold text-white placeholder-white/60'
                            : isLightBoard
                              ? 'text-slate-900 placeholder-slate-400'
                              : 'text-slate-100 placeholder-slate-500'
                        }`}
                      />
                    ) : (
                      <div className="text-center font-medium">{cell || (rIdx === 0 ? `หัวข้อ ${cIdx + 1}` : '')}</div>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
