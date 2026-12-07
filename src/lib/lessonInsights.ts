import { computeExitTicketSummary, LESSON_PHASES } from './lessonFlow';
import type {
  AttendanceDoc,
  ExitTicketConfig,
  LessonFlowPhaseId,
  LessonFlowState,
  ResponseDoc,
} from '../types';

export interface TrafficStatsInput {
  green: number;
  yellow: number;
  red: number;
  total: number;
}

export interface LessonInsightsSummary {
  attendanceCount: number;
  totalMinutes: number;
  phaseBreakdown: Array<{ id: LessonFlowPhaseId; label: string; seconds: number }>;
  understandingPct: number;
  confusedPct: number;
  exitTicketTotal: number;
  exitTicketCorrect: number;
  miniBoardCount: number;
  privateQaCount: number;
  topStudents: Array<{ sid: string; no: string; nickname: string; score: number }>;
  spokenSummary: string;
}

export function computeLessonInsights(params: {
  lessonFlow?: LessonFlowState;
  attendance: AttendanceDoc[];
  trafficStats: TrafficStatsInput;
  exitTicket?: ExitTicketConfig;
  responses: ResponseDoc[];
  scores: Record<string, number>;
  nowMs?: number;
}): LessonInsightsSummary {
  const { lessonFlow, attendance, trafficStats, exitTicket, responses, scores, nowMs = Date.now() } = params;

  const phaseBreakdown = LESSON_PHASES.map((p) => {
    const saved = lessonFlow?.durationsSec[p.id] ?? 0;
    const running =
      lessonFlow && lessonFlow.activePhase === p.id
        ? Math.max(0, Math.round((nowMs - lessonFlow.phaseStartedAtMs) / 1000))
        : 0;
    return {
      id: p.id,
      label: p.label,
      seconds: saved + running,
    };
  });

  const totalSec = phaseBreakdown.reduce((sum, p) => sum + p.seconds, 0);
  const totalMinutes = Math.round((totalSec / 60) * 10) / 10;

  const tTotal = Math.max(0, trafficStats.total);
  const understandingPct = tTotal > 0 ? Math.round((trafficStats.green / tTotal) * 100) : 0;
  const confusedPct =
    tTotal > 0 ? Math.round(((trafficStats.yellow + trafficStats.red) / tTotal) * 100) : 0;

  const etSummary = exitTicket ? computeExitTicketSummary(exitTicket, responses) : null;
  const miniBoardCount = responses.filter((r) => r.actId === 'mini_board').length;
  const privateQaCount = responses.filter((r) => r.actId === 'private_qa').length;

  const topStudents = attendance
    .map((st) => ({
      sid: st.sid,
      no: st.no,
      nickname: st.nickname,
      score: scores[st.sid] ?? 0,
    }))
    .filter((st) => st.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  const spokenSummary = `สรุปผลคาบเรียน มีนักเรียนเช็กชื่อ ${attendance.length} คน เข้าใจบทเรียนร้อยละ ${understandingPct}${
    etSummary ? ` ตอบ Exit Ticket ${etSummary.totalResponses} คน` : ''
  }`;

  return {
    attendanceCount: attendance.length,
    totalMinutes,
    phaseBreakdown,
    understandingPct,
    confusedPct,
    exitTicketTotal: etSummary?.totalResponses ?? 0,
    exitTicketCorrect: etSummary?.correctCount ?? 0,
    miniBoardCount,
    privateQaCount,
    topStudents,
    spokenSummary,
  };
}
