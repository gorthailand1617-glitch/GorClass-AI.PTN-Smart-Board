import { ArrowDownWideNarrow, Heart, LayoutGrid, Plus, RotateCcw, Users } from 'lucide-react';
import type { BrainstormPageConfig, StickyNoteColor } from '../types';

interface BrainstormControlBarProps {
  stickyCount: number;
  unlockedStickyCount: number;
  config: BrainstormPageConfig;
  onAddSticky: (color: StickyNoteColor) => void;
  onUpdateConfig: (patch: Partial<BrainstormPageConfig>) => void;
  onResetVotes: () => void;
  onClusterByColor: () => void;
  onSortByVotes: () => void;
}

const QUICK_ADD_SWATCHES: Array<{ color: StickyNoteColor; hex: string; label: string }> = [
  { color: 'yellow', hex: '#fde047', label: 'เหลือง' },
  { color: 'pink', hex: '#f9a8d4', label: 'ชมพู' },
  { color: 'mint', hex: '#86efac', label: 'เขียวมิ้นต์' },
  { color: 'sky', hex: '#7dd3fc', label: 'ฟ้า' },
  { color: 'lavender', hex: '#c4b5fd', label: 'ม่วง' },
];

export function BrainstormControlBar({
  stickyCount,
  unlockedStickyCount,
  config,
  onAddSticky,
  onUpdateConfig,
  onResetVotes,
  onClusterByColor,
  onSortByVotes,
}: BrainstormControlBarProps) {
  return (
    <div className="mb-1.5 flex w-fit max-w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-amber-400/35 bg-slate-900/95 px-2.5 py-1.5 text-xs shadow-lg backdrop-blur-md">
      {/* Quick Add Pastel Sticky */}
      <div className="flex items-center gap-1 pr-1">
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-200">
          <Plus className="h-3.5 w-3.5" />
          โพสต์อิท
        </span>
        {QUICK_ADD_SWATCHES.map((sw) => (
          <button
            key={sw.color}
            type="button"
            title={`เพิ่มโพสต์อิทสี${sw.label}`}
            onClick={() => onAddSticky(sw.color)}
            style={{ backgroundColor: sw.hex }}
            className="h-4 w-4 rounded-full border border-slate-950/60 transition-transform hover:scale-115"
          />
        ))}
        <span className="ml-0.5 rounded-full bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-300">
          {stickyCount}
        </span>
      </div>

      <span className="h-4 w-px bg-slate-800" />

      {/* Allow Student Stickies */}
      <button
        type="button"
        onClick={() =>
          onUpdateConfig({ allowStudentStickies: !config.allowStudentStickies })
        }
        title="เปิด/ปิดให้นักเรียนส่งโพสต์อิทจากมือถือขึ้นกระดาน"
        className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1 text-[11px] font-bold transition ${
          config.allowStudentStickies
            ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
            : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
        }`}
      >
        <Users className="h-3.5 w-3.5" />
        นักเรียนส่งโน้ต
      </button>

      {/* Anonymous Dot Voting */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onUpdateConfig({ votingOpen: !config.votingOpen })}
          title="เปิด/ปิดให้นักเรียนโหวตจุด (Dot Voting) แบบไม่ระบุตัวตน"
          className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1 text-[11px] font-bold transition ${
            config.votingOpen
              ? 'border-rose-400/60 bg-rose-500/20 text-rose-200'
              : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Heart className={`h-3.5 w-3.5 ${config.votingOpen ? 'fill-rose-400 text-rose-300' : ''}`} />
          โหวตจุด
        </button>

        <select
          value={config.maxVotesPerStudent}
          onChange={(e) =>
            onUpdateConfig({ maxVotesPerStudent: Number(e.target.value) || 3 })
          }
          title="จำนวนโหวตต่อคน"
          aria-label="จำนวนโหวตต่อคน"
          className="rounded-lg border border-slate-700 bg-slate-950 px-1.5 py-1 text-[10px] font-bold text-slate-200 outline-none"
        >
          <option value={1}>1 เสียง/คน</option>
          <option value={3}>3 เสียง/คน</option>
          <option value={5}>5 เสียง/คน</option>
        </select>

        <button
          type="button"
          onClick={onResetVotes}
          title="ล้างคะแนนโหวตทั้งหมดในหน้านี้"
          className="rounded-lg border border-slate-700 bg-slate-950 p-1 text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      <span className="h-4 w-px bg-slate-800" />

      {/* Auto-Cluster & Sort */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={unlockedStickyCount < 2}
          onClick={onClusterByColor}
          title="จัดกลุ่มโพสต์อิทตามสีอัตโนมัติ"
          className="inline-flex items-center gap-1 rounded-xl border border-cyan-500/35 bg-cyan-500/15 px-2 py-1 text-[11px] font-bold text-cyan-200 transition hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <LayoutGrid className="h-3.5 w-3.5" />
          จัดกลุ่มสี
        </button>
        <button
          type="button"
          disabled={unlockedStickyCount < 2}
          onClick={onSortByVotes}
          title="เรียงลำดับโพสต์อิทจากคะแนนโหวตมากไปน้อย"
          className="inline-flex items-center gap-1 rounded-xl border border-amber-500/35 bg-amber-500/15 px-2 py-1 text-[11px] font-bold text-amber-200 transition hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ArrowDownWideNarrow className="h-3.5 w-3.5" />
          เรียงตามโหวต
        </button>
      </div>
    </div>
  );
}
