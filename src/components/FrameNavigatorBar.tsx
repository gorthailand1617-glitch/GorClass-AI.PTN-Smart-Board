import { ChevronLeft, ChevronRight, Eye, Maximize2, Plus } from 'lucide-react';
import type { PresentationFrame } from '../types';

interface FrameNavigatorBarProps {
  frames: PresentationFrame[];
  activeFrameId: string | null;
  previewZoom: boolean;
  onSelectFrame: (id: string | null) => void;
  onAddFrame: () => void;
  onTogglePreviewZoom: () => void;
  inHeader?: boolean;
}

export function FrameNavigatorBar({
  frames,
  activeFrameId,
  previewZoom,
  onSelectFrame,
  onAddFrame,
  onTogglePreviewZoom,
  inHeader = false,
}: FrameNavigatorBarProps) {
  const activeIdx = activeFrameId ? frames.findIndex((f) => f.id === activeFrameId) : -1;
  const activeFrame = activeIdx >= 0 ? frames[activeIdx] : null;

  const stepFrame = (delta: -1 | 1) => {
    if (frames.length === 0) return;
    if (activeIdx === -1) {
      onSelectFrame(delta > 0 ? frames[0].id : frames[frames.length - 1].id);
      return;
    }
    const nextIdx = activeIdx + delta;
    if (nextIdx < 0 || nextIdx >= frames.length) {
      onSelectFrame(null);
      return;
    }
    onSelectFrame(frames[nextIdx].id);
  };

  return (
    <div
      className={
        inHeader
          ? 'flex w-fit max-w-full items-center gap-1 rounded-xl border border-amber-500/35 bg-slate-900 px-1.5 py-0.5 text-[11px] text-slate-200'
          : 'mb-1.5 flex w-fit max-w-full flex-wrap items-center justify-center gap-1 rounded-2xl border border-amber-500/35 bg-slate-950/90 px-2.5 py-1 text-[11px] text-slate-200 shadow-lg backdrop-blur'
      }
    >
      <button
        type="button"
        onClick={onAddFrame}
        className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 px-2 py-0.5 font-bold text-amber-200 hover:bg-amber-500/30"
        title="ปักหมุดเฟรมนำเสนอใหม่บนหน้านี้"
      >
        <Plus className="h-3 w-3" />
        <span>เพิ่มเฟรม</span>
      </button>

      {frames.length > 0 && (
        <>
          <span className="mx-0.5 h-4 w-px bg-slate-700" />
          <button
            type="button"
            onClick={() => stepFrame(-1)}
            title="เฟรมก่อนหน้า"
            className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onSelectFrame(null)}
            title="แสดงภาพรวมทั้งกระดาน (Overview)"
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-bold transition ${
              !activeFrame
                ? 'bg-cyan-500/25 text-cyan-200'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Maximize2 className="h-3 w-3 shrink-0" />
            <span className={inHeader ? 'max-w-[9rem] truncate' : ''}>
              {activeFrame
                ? `เฟรม ${activeIdx + 1}/${frames.length}: ${activeFrame.title}`
                : `ภาพรวม (${frames.length})`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => stepFrame(1)}
            title="เฟรมถัดไป"
            className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onTogglePreviewZoom}
            title="ซิงก์มุมซูมเฟรมบนจอครูด้วย (ถ้าปิด จอครูจะเห็นกรอบเต็ม)"
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-semibold transition ${
              previewZoom
                ? 'bg-indigo-500/30 text-indigo-200 ring-1 ring-indigo-400/50'
                : 'text-slate-400 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Eye className="h-3 w-3 shrink-0" />
            <span className={inHeader ? 'hidden xl:inline' : ''}>ซิงก์ซูมจอครู</span>
          </button>
        </>
      )}
    </div>
  );
}
