import { ArrowDown, ArrowUp, Layers, Lock, Trash2, Unlock, X } from 'lucide-react';
import type { CanvasItem } from '../types';

interface LayerManagerPopoverProps {
  open: boolean;
  items: CanvasItem[];
  selectedItemId: string | null;
  onClose: () => void;
  onSelectItem: (id: string) => void;
  onReorderZ: (id: string, direction: 'up' | 'down') => void;
  onToggleLock: (id: string) => void;
  onDeleteItem: (id: string) => void;
}

function describeItem(it: CanvasItem): string {
  const d = it.data;
  if (d.kind === 'text') return `ข้อความ: ${d.data.text.slice(0, 22) || '(ว่าง)'}`;
  if (d.kind === 'sticky') return `โพสต์อิท: ${d.data.text.slice(0, 22) || '(ว่าง)'}`;
  if (d.kind === 'formula') return `สูตร: ${d.data.title || d.data.formula.slice(0, 20)}`;
  if (d.kind === 'table') return `ตาราง (${d.data.rows.length}×${d.data.rows[0]?.length ?? 0})`;
  if (d.kind === 'geometry') return `เรขาคณิต (${d.data.tool})`;
  if (d.kind === 'calculator') return 'เครื่องคิดเลขวิทยาศาสตร์';
  if (d.kind === 'element') return d.data.label || d.data.elementId;
  if (d.kind === 'note') return `โน้ต: ${d.data.title.slice(0, 20)}`;
  if (d.kind === 'browser') return `เว็บ: ${d.data.title.slice(0, 20)}`;
  if (d.kind === 'image' || d.kind === 'pdf_slide' || d.kind === 'youtube' || d.kind === 'embed') {
    return `${it.type}: ${d.title.slice(0, 20)}`;
  }
  return it.type.toUpperCase();
}

export function LayerManagerPopover({
  open,
  items,
  selectedItemId,
  onClose,
  onSelectItem,
  onReorderZ,
  onToggleLock,
  onDeleteItem,
}: LayerManagerPopoverProps) {
  if (!open) return null;

  const sorted = [...items].sort((a, b) => b.zIndex - a.zIndex);

  return (
    <div className="fixed right-16 top-16 z-50 w-72 rounded-2xl border border-cyan-500/40 bg-slate-950/95 p-3 text-slate-100 shadow-2xl backdrop-blur-md">
      <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-300">
          <Layers className="h-3.5 w-3.5" />
          <span>จัดการเลเยอร์ ({sorted.length})</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {sorted.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500">
          ยังไม่มีวัตถุหรือสื่อบนกระดานหน้านี้
        </div>
      ) : (
        <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
          {sorted.map((it, idx) => {
            const isSel = selectedItemId === it.id;
            return (
              <div
                key={it.id}
                onClick={() => onSelectItem(it.id)}
                className={`flex cursor-pointer items-center justify-between gap-1.5 rounded-xl border px-2 py-1.5 text-[11px] transition ${
                  isSel
                    ? 'border-cyan-400 bg-cyan-500/20 text-white'
                    : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-700'
                }`}
              >
                <span className="min-w-0 flex-1 truncate font-semibold">{describeItem(it)}</span>
                <div
                  className="flex items-center gap-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => onReorderZ(it.id, 'up')}
                    title="เลื่อนขึ้นด้านบน"
                    className="rounded p-1 hover:bg-slate-800 disabled:opacity-30"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === sorted.length - 1}
                    onClick={() => onReorderZ(it.id, 'down')}
                    title="เลื่อนลงด้านล่าง"
                    className="rounded p-1 hover:bg-slate-800 disabled:opacity-30"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleLock(it.id)}
                    title={it.locked ? 'ปลดล็อก' : 'ล็อกตำแหน่ง'}
                    className={`rounded p-1 hover:bg-slate-800 ${it.locked ? 'text-amber-300' : ''}`}
                  >
                    {it.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteItem(it.id)}
                    title="ลบ"
                    className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
