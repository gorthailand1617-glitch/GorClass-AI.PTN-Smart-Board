import { Eye, EyeOff, Maximize2, Minus, Plus, RotateCcw } from 'lucide-react';
import type { BoardCameraState } from '../types';

interface CameraControlBarProps {
  camera: BoardCameraState;
  onZoomStep: (deltaFactor: number) => void;
  onResetCamera: () => void;
  onFitAll: () => void;
  onToggleSyncToStage: () => void;
}

export function CameraControlBar({
  camera,
  onZoomStep,
  onResetCamera,
  onFitAll,
  onToggleSyncToStage,
}: CameraControlBarProps) {
  const pct = Math.round(camera.zoom * 100);
  const synced = camera.syncToStage !== false;
  const isDefault =
    Math.abs(camera.zoom - 1) < 0.01 &&
    Math.abs(camera.panX) < 0.005 &&
    Math.abs(camera.panY) < 0.005;

  return (
    <div className="flex w-fit max-w-full items-center gap-0.5 rounded-xl border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-[11px] text-slate-200">
      <button
        type="button"
        onClick={() => onZoomStep(1 / 1.2)}
        disabled={camera.zoom <= 0.26}
        title="ย่อกระดาน (Zoom Out)"
        className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35"
      >
        <Minus className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={onResetCamera}
        title="รีเซ็ตมุมมองเป็น 100% กลางกระดาน"
        className={`inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 font-mono text-[11px] font-bold transition ${
          isDefault
            ? 'text-slate-200 hover:bg-slate-800'
            : 'bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/30'
        }`}
      >
        <span>{pct}%</span>
        {!isDefault && <RotateCcw className="h-2.5 w-2.5" />}
      </button>

      <button
        type="button"
        onClick={() => onZoomStep(1.2)}
        disabled={camera.zoom >= 3.99}
        title="ขยายกระดาน (Zoom In)"
        className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={onFitAll}
        title="จัดภาพให้เห็นสื่อและลายเส้นทั้งหมด (Fit All)"
        className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
      >
        <Maximize2 className="h-3 w-3 text-cyan-300" />
        <span className="hidden xl:inline">พอดีจอ</span>
      </button>

      <span className="mx-0.5 h-4 w-px bg-slate-700" />

      <button
        type="button"
        onClick={onToggleSyncToStage}
        title={
          synced
            ? 'จอใหญ่ (/stage) กำลังซูมและเลื่อนตามครู — คลิกเพื่อล็อกจอใหญ่'
            : 'ล็อกจอใหญ่ (/stage) อยู่ — ครูซูม/เลื่อนดูส่วนตัวได้ คลิกเพื่อซิงก์กลับ'
        }
        className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-semibold transition ${
          synced
            ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/40'
            : 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40'
        }`}
      >
        {synced ? <Eye className="h-3 w-3 shrink-0" /> : <EyeOff className="h-3 w-3 shrink-0" />}
        <span className="hidden xl:inline">{synced ? 'ซิงก์จอใหญ่' : 'ล็อกจอใหญ่'}</span>
      </button>
    </div>
  );
}
