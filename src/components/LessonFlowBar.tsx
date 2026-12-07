import { useEffect, useState } from 'react';
import { ChevronRight, Clock, Volume2 } from 'lucide-react';
import { formatPhaseElapsed, LESSON_PHASES } from '../lib/lessonFlow';
import type { LessonFlowPhaseId, LessonFlowState } from '../types';

interface LessonFlowBarProps {
  lessonFlow?: LessonFlowState;
  onSelectPhase: (phase: LessonFlowPhaseId) => void;
  onAnnouncePhase: (phaseLabel: string) => void;
}

const PHASE_ACTIVE_STYLE: Record<LessonFlowPhaseId, string> = {
  warm_up: 'bg-sky-500 text-white shadow-sm shadow-sky-500/30 border-sky-500',
  teach: 'bg-emerald-500 text-white shadow-sm shadow-emerald-500/30 border-emerald-500',
  practice: 'bg-amber-500 text-white shadow-sm shadow-amber-500/30 border-amber-500',
  wrap_up: 'bg-violet-500 text-white shadow-sm shadow-violet-500/30 border-violet-500',
};

const PHASE_BADGE_IDLE: Record<LessonFlowPhaseId, string> = {
  warm_up: 'bg-sky-100 text-sky-700',
  teach: 'bg-emerald-100 text-emerald-700',
  practice: 'bg-amber-100 text-amber-700',
  wrap_up: 'bg-violet-100 text-violet-700',
};

export function LessonFlowBar({
  lessonFlow,
  onSelectPhase,
  onAnnouncePhase,
}: LessonFlowBarProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const activePhase = lessonFlow?.activePhase ?? 'warm_up';
  const activeMeta = LESSON_PHASES.find((p) => p.id === activePhase) ?? LESSON_PHASES[0];

  return (
    <div
      className="flex flex-nowrap items-center gap-1 overflow-x-auto rounded-full border border-sky-200/80 bg-white/90 px-2 py-1 shadow-sm backdrop-blur-md"
      role="group"
      aria-label="ลำดับขั้นตอนการสอน"
    >
      {LESSON_PHASES.map((phase, idx) => {
        const isActive = activePhase === phase.id;
        const elapsed = formatPhaseElapsed(lessonFlow, phase.id, nowMs);
        return (
          <div key={phase.id} className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => onSelectPhase(phase.id)}
              title={`${phase.label}: ${phase.hint} (${elapsed})`}
              className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-bold transition ${
                isActive
                  ? PHASE_ACTIVE_STYLE[phase.id]
                  : 'border-transparent bg-transparent text-slate-600 hover:bg-sky-50 hover:text-slate-900'
              }`}
            >
              <span
                className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-extrabold ${
                  isActive ? 'bg-white/25 text-white' : PHASE_BADGE_IDLE[phase.id]
                }`}
              >
                {idx + 1}
              </span>
              <span>{phase.label}</span>
              {isActive && (
                <span className="inline-flex items-center gap-0.5 font-mono text-[10px] opacity-90">
                  <Clock className="h-2.5 w-2.5" />
                  {elapsed}
                </span>
              )}
            </button>
            {idx < LESSON_PHASES.length - 1 && (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300" />
            )}
          </div>
        );
      })}
      <button
        type="button"
        onClick={() => onAnnouncePhase(`เข้าสู่ช่วง ${activeMeta.label} แล้วครับ`)}
        title="ประกาศเสียง (TTS) แจ้งช่วงเวลาสอนปัจจุบัน"
        aria-label="ประกาศเสียงช่วงเวลาสอน"
        className="ml-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100"
      >
        <Volume2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
