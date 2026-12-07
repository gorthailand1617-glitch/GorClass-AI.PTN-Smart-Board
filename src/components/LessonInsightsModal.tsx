import { useState } from 'react';
import {
  Award,
  BarChart3,
  Check,
  Copy,
  FileSpreadsheet,
  MessageSquare,
  PenTool,
  Volume2,
  X,
} from 'lucide-react';
import { computeLessonInsights, type TrafficStatsInput } from '../lib/lessonInsights';
import type {
  AttendanceDoc,
  ExitTicketConfig,
  LessonFlowState,
  ResponseDoc,
} from '../types';

interface LessonInsightsModalProps {
  open: boolean;
  sessionTitle: string;
  lessonFlow?: LessonFlowState;
  attendance: AttendanceDoc[];
  trafficStats: TrafficStatsInput;
  exitTicket?: ExitTicketConfig;
  responses: ResponseDoc[];
  scores: Record<string, number>;
  onSpeakSummary: (text: string) => void;
  onOpenSheetsExport: () => void;
  onClose: () => void;
}

function formatSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function LessonInsightsModal({
  open,
  sessionTitle,
  lessonFlow,
  attendance,
  trafficStats,
  exitTicket,
  responses,
  scores,
  onSpeakSummary,
  onOpenSheetsExport,
  onClose,
}: LessonInsightsModalProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const summary = computeLessonInsights({
    lessonFlow,
    attendance,
    trafficStats,
    exitTicket,
    responses,
    scores,
  });

  const handleCopy = async () => {
    const text = [
      `สรุปผลหลังคาบ: ${sessionTitle}`,
      `- เช็กชื่อ: ${summary.attendanceCount} คน`,
      `- เข้าใจ: ${summary.understandingPct}% | ยังงง/ไม่เข้าใจ: ${summary.confusedPct}%`,
      `- เวลาแต่ละช่วง: ${summary.phaseBreakdown.map((p) => `${p.label} ${formatSec(p.seconds)}`).join(', ')}`,
      `- Exit Ticket: ${summary.exitTicketTotal} คน (ถูก ${summary.exitTicketCorrect})`,
      `- งานกระดานมินิ: ${summary.miniBoardCount} ชิ้น | คำถามส่วนตัว: ${summary.privateQaCount} ข้อ`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-line bg-paper p-5 text-ink shadow-2xl">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-ink" />
            <div>
              <h3 className="font-display text-lg font-extrabold text-ink">
                สรุปผลหลังคาบ (Lesson Insights)
              </h3>
              <p className="text-xs text-muted">{sessionTitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างสรุปผล"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-white text-ink hover:bg-line/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Key KPI Cards */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-line bg-white p-3">
            <div className="text-[11px] font-bold text-muted">เช็กชื่อเข้าเรียน</div>
            <div className="font-display mt-1 text-2xl font-extrabold text-ink">
              {summary.attendanceCount} <span className="text-xs font-semibold">คน</span>
            </div>
          </div>
          <div className="rounded-2xl border border-mint/60 bg-mint-soft/75 p-3">
            <div className="text-[11px] font-bold text-ink">เข้าใจบทเรียน</div>
            <div className="font-display mt-1 text-2xl font-extrabold text-ink">
              {summary.understandingPct}%
            </div>
          </div>
          <div className="rounded-2xl border border-sun/70 bg-sun-soft/75 p-3">
            <div className="text-[11px] font-bold text-ink">ส่ง Exit Ticket</div>
            <div className="font-display mt-1 text-2xl font-extrabold text-ink">
              {summary.exitTicketTotal} <span className="text-xs font-semibold">คน</span>
            </div>
          </div>
          <div className="rounded-2xl border border-line bg-white p-3">
            <div className="text-[11px] font-bold text-muted">เวลารวมในคาบ</div>
            <div className="font-display mt-1 text-2xl font-extrabold text-ink">
              {summary.totalMinutes} <span className="text-xs font-semibold">นาที</span>
            </div>
          </div>
        </div>

        {/* Lesson Flow Phase Breakdown */}
        <div className="mt-4 rounded-2xl border border-line bg-white p-4">
          <div className="text-xs font-bold text-ink">เวลาที่ใช้ในแต่ละช่วงการสอน</div>
          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {summary.phaseBreakdown.map((p) => (
              <div key={p.id} className="rounded-xl border border-line bg-paper px-3 py-2 text-center">
                <div className="text-[11px] font-bold text-muted">{p.label}</div>
                <div className="font-mono mt-0.5 text-sm font-extrabold text-ink">
                  {formatSec(p.seconds)}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Engagement & Top Students */}
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-line bg-white p-4">
            <div className="text-xs font-bold text-ink">การมีส่วนร่วมในคาบ</div>
            <div className="mt-2.5 space-y-2 text-xs font-semibold">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-muted">
                  <PenTool className="h-3.5 w-3.5 text-ink" />
                  ผลงานกระดานมินิ
                </span>
                <span className="font-mono font-bold text-ink">{summary.miniBoardCount} ชิ้น</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-muted">
                  <MessageSquare className="h-3.5 w-3.5 text-ink" />
                  คำถามส่วนตัวถึงครู
                </span>
                <span className="font-mono font-bold text-ink">{summary.privateQaCount} ข้อ</span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-white p-4">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
              <Award className="h-3.5 w-3.5 text-sun" />
              คะแนนสูงสุดในคาบ
            </div>
            {summary.topStudents.length === 0 ? (
              <p className="mt-2 text-xs text-muted">ยังไม่มีการให้คะแนนในคาบนี้</p>
            ) : (
              <div className="mt-2 space-y-1">
                {summary.topStudents.map((st, idx) => (
                  <div key={st.sid} className="flex items-center justify-between text-xs font-semibold">
                    <span>
                      {idx + 1}. #{st.no} {st.nickname}
                    </span>
                    <span className="rounded-full bg-mint-soft px-2 py-0.5 font-mono text-[11px] font-bold text-ink">
                      +{st.score}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => onSpeakSummary(summary.spokenSummary)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 text-xs font-bold text-ink hover:bg-sun-soft/60"
          >
            <Volume2 className="h-4 w-4" />
            อ่านสรุปเสียง
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 text-xs font-bold text-ink hover:bg-line/40"
          >
            {copied ? <Check className="h-4 w-4 text-mint" /> : <Copy className="h-4 w-4" />}
            {copied ? 'คัดลอกแล้ว' : 'คัดลอกสรุป'}
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSheetsExport();
            }}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-ink px-4 text-xs font-bold text-paper hover:bg-ink/90"
          >
            <FileSpreadsheet className="h-4 w-4 text-mint" />
            ส่งออก Google Sheets
          </button>
        </div>
      </div>
    </div>
  );
}
