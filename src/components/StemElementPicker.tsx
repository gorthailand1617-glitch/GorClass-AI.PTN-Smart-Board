import { useEffect, useState } from 'react';
import { Atom, Award, BookOpenText, BrainCircuit, Calculator, Compass, GitBranch, Shapes, Smile, X } from 'lucide-react';
import { STEM_ELEMENT_CATALOG, type StemElementMeta } from '../lib/connectorEngine';
import type { StemElementId } from '../types';

interface StemElementPickerProps {
  open: boolean;
  initialFilter?: 'all' | StemElementMeta['category'];
  onClose: () => void;
  onSelectElement: (id: StemElementId) => void;
}

const CATEGORY_INFO: ReadonlyArray<{
  key: StemElementMeta['category'];
  label: string;
  shortLabel: string;
  icon: typeof Calculator;
}> = [
  { key: 'thinking', label: 'Thinking School (สอนคิด)', shortLabel: 'สอนคิด', icon: BrainCircuit },
  { key: 'math', label: 'คณิตศาสตร์', shortLabel: 'คณิต', icon: Calculator },
  { key: 'science', label: 'วิทยาศาสตร์', shortLabel: 'วิทย์', icon: Atom },
  { key: 'flowchart', label: 'เทคโนโลยี/ผังงาน', shortLabel: 'ผังงาน', icon: GitBranch },
  { key: 'language', label: 'ภาษาไทย & ต่างประเทศ', shortLabel: 'ภาษา', icon: BookOpenText },
  { key: 'humanities', label: 'สังคม/ศิลป์/สุขฯ/การงาน', shortLabel: 'สังคม/ศิลป์ฯ', icon: Compass },
  { key: 'shapes', label: 'รูปทรงเรขาคณิต 2D/3D', shortLabel: 'รูปทรง', icon: Shapes },
  { key: 'sticker', label: 'สติกเกอร์การสอน', shortLabel: 'สติกเกอร์', icon: Smile },
  { key: 'stamp', label: 'ตราประทับ', shortLabel: 'ตราประทับ', icon: Award },
];

export function StemElementPicker({
  open,
  initialFilter = 'all',
  onClose,
  onSelectElement,
}: StemElementPickerProps) {
  const [filter, setFilter] = useState<'all' | StemElementMeta['category']>(initialFilter);

  useEffect(() => {
    if (open) {
      setFilter(initialFilter);
    }
  }, [open, initialFilter]);

  if (!open) return null;

  const visibleCategories =
    filter === 'all' ? CATEGORY_INFO : CATEGORY_INFO.filter((c) => c.key === filter);

  return (
    <div className="fixed left-20 bottom-20 z-50 w-80 sm:w-96 rounded-2xl border border-cyan-500/40 bg-slate-950/95 p-3 text-slate-100 shadow-2xl backdrop-blur-md">
      <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-2">
        <span className="text-xs font-bold text-cyan-300">
          คลังสื่อสอนคิด Thinking School & 8 กลุ่มสาระ
        </span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Category filter pills */}
      <div className="mb-2 flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`rounded-lg px-2 py-0.5 text-[10px] font-bold transition ${
            filter === 'all'
              ? 'bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/50'
              : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
          }`}
        >
          ทั้งหมด ({STEM_ELEMENT_CATALOG.length})
        </button>
        {CATEGORY_INFO.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => setFilter(c.key)}
            className={`rounded-lg px-2 py-0.5 text-[10px] font-bold transition ${
              filter === c.key
                ? 'bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/50'
                : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            {c.shortLabel}
          </button>
        ))}
      </div>

      <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
        {visibleCategories.map(({ key, label, icon: Icon }) => {
          const entries = STEM_ELEMENT_CATALOG.filter((e) => e.category === key);
          return (
            <div key={key}>
              <div className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <Icon className="h-3 w-3 text-cyan-400" />
                {label}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {entries.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectElement(item.id);
                      onClose();
                    }}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 px-2.5 py-2 text-left text-[11px] font-semibold text-slate-200 transition hover:border-cyan-400/50 hover:bg-slate-800 hover:text-white"
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: item.defaultAccent }}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
