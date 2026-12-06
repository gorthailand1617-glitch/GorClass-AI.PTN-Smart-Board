import { useEffect, useState } from 'react';
import {
  CheckSquare,
  Clock,
  FileSpreadsheet,
  Users2,
  Volume2,
} from 'lucide-react';
import {
  formatPhaseElapsed,
  LESSON_PHASES,
} from '../lib/lessonFlow';
import type { LessonFlowPhaseId, LessonFlowState } from '../types';

interface LessonFlowBarProps {
  lessonFlow?: LessonFlowState;
  exitTicketActive: boolean;
  exitTicketResponseCount: number;
  onSelectPhase: (phase: LessonFlowPhaseId) => void;
  onOpenExitTicket: () => void;
  onOpenTeamGrouping: () => void;
  onExportSheets: () => void;
  onAnnouncePhase: (phaseLabel: string) => void;
}

export function LessonFlowBar({
  lessonFlow,
  exitTicketActive,
  exitTicketResponseCount,
  onSelectPhase,
  onOpenExitTicket,
  onOpenTeamGrouping,
  onExportSheets,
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
    <div className="mb-1 flex w-full flex-wrap items-center justify-between gap-1.5 rounded-2xl border border-line bg-white/95 px-2.5 py-1 text-xs text-ink shadow-xs">
      {/* 4-Stage Lesson Flow Stepper */}
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="ลำดับขั้นตอนการสอน">
        {LESSON_PHASES.map((phase, idx) => {
          const isActive = activePhase === phase.id;
          const elapsed = formatPhaseElapsed(lessonFlow, phase.id, nowMs);
          return (
            <button
              key={phase.id}
              type="button"
              onClick={() => onSelectPhase(phase.id)}
              title={`${phase.label}: ${phase.hint}`}
              className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition ${
                isActive
                  ? 'border-ink bg-ink text-paper shadow-xs'
                  : 'border-line bg-paper text-muted hover:border-ink/50 hover:text-ink'
              }`}
            >
              <span className="opacity-70">{idx + 1}.</span>
              <span>{phase.label}</span>
              <span
                className={`inline-flex items-center gap-0.5 font-mono text-[10px] ${
                  isActive ? 'text-sun' : 'text-muted'
                }`}
              >
                <Clock className="h-2.5 w-2.5" />
                {elapsed}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => onAnnouncePhase(`เข้าสู่ช่วง ${activeMeta.label} แล้วครับ`)}
          title="ประกาศเสียง (TTS) แจ้งช่วงเวลาสอนปัจจุบัน"
          aria-label="ประกาศเสียงช่วงเวลาสอน"
          className="inline-flex min-h-[32px] items-center justify-center rounded-xl border border-line bg-paper px-2 py-1 text-ink hover:bg-sun-soft"
        >
          <Volume2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Quick Classroom Actions (<= 2 clicks) */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onOpenExitTicket}
          className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition ${
            exitTicketActive
              ? 'border-coral bg-coral-soft text-ink'
              : 'border-line bg-paper text-ink hover:bg-mint-soft/70'
          }`}
          title="Exit Ticket / ควิซสั้นท้ายคาบ"
        >
          <CheckSquare className="h-3.5 w-3.5" />
          <span>Exit Ticket</span>
          {exitTicketActive && (
            <span className="rounded-full bg-ink px-1.5 py-0.2 font-mono text-[10px] text-paper">
              {exitTicketResponseCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenTeamGrouping}
          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-xl border border-line bg-paper px-2.5 py-1 text-[11px] font-bold text-ink transition hover:bg-sun-soft/70"
          title="จัดกลุ่ม / ผังที่นั่ง / คะแนนทีม"
        >
          <Users2 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">จัดกลุ่ม/ทีม</span>
        </button>

        <button
          type="button"
          onClick={onExportSheets}
          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-xl border border-line bg-paper px-2.5 py-1 text-[11px] font-bold text-ink transition hover:bg-mint-soft/70"
          title="ส่งออกคะแนนและเช็กชื่อไป Google Sheets"
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Sheets</span>
        </button>
      </div>
    </div>
  );
}
