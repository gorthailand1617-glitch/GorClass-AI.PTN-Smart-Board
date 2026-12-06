import type {
  ExitTicketConfig,
  LessonFlowPhaseId,
  LessonFlowState,
  ResponseDoc,
} from '../types';

export const LESSON_PHASES: ReadonlyArray<{
  id: LessonFlowPhaseId;
  label: string;
  hint: string;
}> = [
  { id: 'warm_up', label: 'นำเข้า', hint: 'ทบทวน/กระตุ้นความสนใจ' },
  { id: 'teach', label: 'สอน', hint: 'อธิบายเนื้อหาหลัก' },
  { id: 'practice', label: 'ปฏิบัติ', hint: 'ทำกิจกรรม/ฝึกทักษะ' },
  { id: 'wrap_up', label: 'สรุป', hint: 'สรุปความรู้ & Exit Ticket' },
];

export function createDefaultLessonFlowState(nowMs = Date.now()): LessonFlowState {
  return {
    activePhase: 'warm_up',
    phaseStartedAtMs: nowMs,
    durationsSec: {
      warm_up: 0,
      teach: 0,
      practice: 0,
      wrap_up: 0,
    },
  };
}

export function transitionLessonPhase(
  prev: LessonFlowState | undefined,
  nextPhase: LessonFlowPhaseId,
  nowMs = Date.now(),
): LessonFlowState {
  const base = prev ?? createDefaultLessonFlowState(nowMs);
  if (base.activePhase === nextPhase) return base;
  const elapsedSec = Math.max(0, Math.round((nowMs - base.phaseStartedAtMs) / 1000));
  return {
    activePhase: nextPhase,
    phaseStartedAtMs: nowMs,
    durationsSec: {
      ...base.durationsSec,
      [base.activePhase]: (base.durationsSec[base.activePhase] ?? 0) + elapsedSec,
    },
  };
}

export function formatPhaseElapsed(
  flow: LessonFlowState | undefined,
  phaseId: LessonFlowPhaseId,
  nowMs = Date.now(),
): string {
  const base = flow ?? createDefaultLessonFlowState(nowMs);
  const saved = base.durationsSec[phaseId] ?? 0;
  const running =
    base.activePhase === phaseId ? Math.max(0, Math.floor((nowMs - base.phaseStartedAtMs) / 1000)) : 0;
  const total = saved + running;
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export interface ExitTicketSummary {
  totalResponses: number;
  optionCounts: number[];
  shortAnswers: Array<{ sid: string; answer: string; ts: number }>;
  correctCount: number;
}

export function computeExitTicketSummary(
  exitTicket: ExitTicketConfig,
  responses: ResponseDoc[],
): ExitTicketSummary {
  const matching = responses.filter(
    (r) => r.actId === 'exit_ticket' && (r.resetNonce ?? 0) === exitTicket.nonce,
  );
  const optionCounts = exitTicket.options.map(() => 0);
  const shortAnswers: Array<{ sid: string; answer: string; ts: number }> = [];
  let correctCount = 0;

  for (const r of matching) {
    if (exitTicket.options.length > 0) {
      const idx = Number(r.answer);
      if (Number.isInteger(idx) && idx >= 0 && idx < optionCounts.length) {
        optionCounts[idx] += 1;
        if (typeof exitTicket.correctIndex === 'number' && idx === exitTicket.correctIndex) {
          correctCount += 1;
        }
      }
    } else if (String(r.answer).trim()) {
      shortAnswers.push({
        sid: r.sid,
        answer: String(r.answer).trim(),
        ts: r.ts,
      });
    }
  }

  return {
    totalResponses: matching.length,
    optionCounts,
    shortAnswers,
    correctCount,
  };
}
