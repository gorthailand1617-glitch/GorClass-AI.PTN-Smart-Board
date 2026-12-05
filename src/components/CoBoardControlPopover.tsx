import { Check, Eye, Snowflake, Users, X } from 'lucide-react';
import { hashStudentPresenter } from '../lib/canvasHelpers';
import type { AttendanceDoc, CoBoardConfig, CoBoardMode } from '../types';

interface CoBoardControlPopoverProps {
  open: boolean;
  pin: string;
  config: CoBoardConfig;
  attendance: AttendanceDoc[];
  onClose: () => void;
  onChange: (next: CoBoardConfig) => void;
}

export function CoBoardControlPopover({
  open,
  pin,
  config,
  attendance,
  onClose,
  onChange,
}: CoBoardControlPopoverProps) {
  if (!open) return null;

  const setMode = (mode: CoBoardMode) => {
    onChange({
      ...config,
      mode,
      grantedAt: Date.now(),
    });
  };

  const toggleStudentHash = (stuHash: string) => {
    const exists = config.allowedHashes.includes(stuHash);
    const nextHashes = exists
      ? config.allowedHashes.filter((h) => h !== stuHash)
      : [...config.allowedHashes, stuHash].slice(0, 60);
    onChange({
      ...config,
      mode: 'selected',
      allowedHashes: nextHashes,
      grantedAt: Date.now(),
    });
  };

  return (
    <div className="fixed right-4 top-16 z-50 w-80 rounded-2xl border border-cyan-500/40 bg-slate-950/95 p-3.5 text-slate-100 shadow-2xl backdrop-blur-md">
      <div className="mb-2.5 flex items-center justify-between border-b border-slate-800 pb-2">
        <span className="flex items-center gap-1.5 text-xs font-bold text-cyan-300">
          <Users className="h-4 w-4" />
          สิทธิ์ร่วมเขียนบนกระดาน (Co-Board)
        </span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Freeze Emergency Button */}
      <button
        type="button"
        onClick={() =>
          onChange({
            ...config,
            frozen: !config.frozen,
            grantedAt: config.frozen ? Date.now() : config.grantedAt,
          })
        }
        className={`mb-3 flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-extrabold transition ${
          config.frozen
            ? 'bg-rose-600 text-white ring-2 ring-rose-400/60'
            : 'border border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
        }`}
      >
        <Snowflake className="h-4 w-4" />
        {config.frozen ? 'กำลังแช่แข็งกระดาน (คลิกเพื่อปลดล็อก)' : 'แช่แข็งกระดานฉุกเฉิน (Freeze)'}
      </button>

      {/* Mode Switcher */}
      <div className="grid grid-cols-3 gap-1.5 text-[11px]">
        <button
          type="button"
          onClick={() => setMode('view_only')}
          className={`flex flex-col items-center gap-0.5 rounded-xl border py-2 font-bold transition ${
            config.mode === 'view_only'
              ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
              : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
          }`}
        >
          <Eye className="h-3.5 w-3.5" />
          ดูอย่างเดียว
        </button>
        <button
          type="button"
          onClick={() => setMode('all')}
          className={`flex flex-col items-center gap-0.5 rounded-xl border py-2 font-bold transition ${
            config.mode === 'all'
              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
              : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          ทั้งห้อง
        </button>
        <button
          type="button"
          onClick={() => setMode('selected')}
          className={`flex flex-col items-center gap-0.5 rounded-xl border py-2 font-bold transition ${
            config.mode === 'selected'
              ? 'border-indigo-400 bg-indigo-500/20 text-indigo-200'
              : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
          }`}
        >
          <Check className="h-3.5 w-3.5" />
          เลือกรายคน
        </button>
      </div>

      {/* Per-student checklist when mode === 'selected' */}
      {config.mode === 'selected' && (
        <div className="mt-3 max-h-48 space-y-1 overflow-y-auto border-t border-slate-800 pt-2 pr-1">
          {attendance.length === 0 ? (
            <div className="py-3 text-center text-[11px] text-slate-500">
              ยังไม่มีนักเรียนเช็กชื่อเข้าห้อง
            </div>
          ) : (
            attendance.map((stu) => {
              const stuHash = hashStudentPresenter(pin, stu.sid);
              const allowed = config.allowedHashes.includes(stuHash);
              return (
                <button
                  key={stu.sid}
                  type="button"
                  onClick={() => toggleStudentHash(stuHash)}
                  className={`flex w-full items-center justify-between rounded-xl border px-2.5 py-1.5 text-left text-xs transition ${
                    allowed
                      ? 'border-indigo-400/60 bg-indigo-500/20 text-white'
                      : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <span className="truncate font-semibold">
                    #{stu.no} {stu.nickname}
                  </span>
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded border ${
                      allowed
                        ? 'border-indigo-400 bg-indigo-500 text-white'
                        : 'border-slate-600'
                    }`}
                  >
                    {allowed && <Check className="h-3 w-3" />}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
