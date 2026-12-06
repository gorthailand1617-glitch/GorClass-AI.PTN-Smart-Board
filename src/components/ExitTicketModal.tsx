import { useState } from 'react';
import { CheckCircle2, Eye, EyeOff, Play, Square, X } from 'lucide-react';
import { computeExitTicketSummary } from '../lib/lessonFlow';
import type { ExitTicketConfig, ResponseDoc } from '../types';

interface ExitTicketModalProps {
  open: boolean;
  exitTicket?: ExitTicketConfig;
  responses: ResponseDoc[];
  onClose: () => void;
  onUpdateExitTicket: (next: ExitTicketConfig | undefined) => void;
  onAnnounce?: (text: string) => void;
}

const PRESETS: Array<{ title: string; question: string; options: string[]; correctIndex?: number }> = [
  {
    title: 'Exit Ticket ท้ายคาบ',
    question: 'วันนี้เข้าใจบทเรียนระดับใด และอยากให้ครูทบทวนจุดไหนเพิ่ม?',
    options: ['เข้าใจ 100% พร้อมลุยต่อ', 'เข้าใจส่วนใหญ่ แต่ขอลองทำโจทย์เพิ่ม', 'ยังไม่เข้าใจ ขออธิบายซ้ำ'],
  },
  {
    title: 'ควิซสั้น 4 ตัวเลือก',
    question: 'ข้อใดสรุปสาระสำคัญของบทเรียนวันนี้ได้ถูกต้องที่สุด?',
    options: ['ตัวเลือก A', 'ตัวเลือก B', 'ตัวเลือก C', 'ตัวเลือก D'],
    correctIndex: 0,
  },
  {
    title: 'คำถามปลายเปิด 1 ประโยค',
    question: 'สรุปสิ่งที่ได้เรียนรู้วันนี้ใน 1 ประโยคสั้นๆ',
    options: [],
  },
];

export function ExitTicketModal({
  open,
  exitTicket,
  responses,
  onClose,
  onUpdateExitTicket,
  onAnnounce,
}: ExitTicketModalProps) {
  const [title, setTitle] = useState(exitTicket?.title ?? PRESETS[0].title);
  const [question, setQuestion] = useState(exitTicket?.question ?? PRESETS[0].question);
  const [optionsText, setOptionsText] = useState(
    exitTicket?.options?.join('\n') ?? PRESETS[0].options.join('\n'),
  );
  const [correctIndex, setCorrectIndex] = useState<number | undefined>(exitTicket?.correctIndex);

  if (!open) return null;

  const parsedOptions = optionsText
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6);

  const summary = exitTicket ? computeExitTicketSummary(exitTicket, responses) : null;

  const handleLaunch = () => {
    const next: ExitTicketConfig = {
      active: true,
      title: title.trim() || 'Exit Ticket',
      question: question.trim() || 'สรุปสิ่งที่ได้เรียนรู้วันนี้',
      options: parsedOptions,
      ...(typeof correctIndex === 'number' && correctIndex < parsedOptions.length
        ? { correctIndex }
        : {}),
      isRevealed: false,
      nonce: (exitTicket?.nonce ?? 0) + 1,
    };
    onUpdateExitTicket(next);
    onAnnounce?.(`เริ่มกิจกรรม ${next.title} แล้ว นักเรียนตอบบนมือถือได้เลย`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-line bg-paper p-5 text-ink shadow-2xl">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <div>
            <h3 className="font-display text-lg font-extrabold text-ink">
              Exit Ticket & ควิซสั้นท้ายคาบ
            </h3>
            <p className="text-xs text-muted">
              เฉลยจะถูกซ่อนจากจอ Stage และมือถือนักเรียนอัตโนมัติจนกว่าครูจะกด "เปิดเฉลย"
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง Exit Ticket"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-white text-ink hover:bg-line/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Presets */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.title}
              type="button"
              onClick={() => {
                setTitle(p.title);
                setQuestion(p.question);
                setOptionsText(p.options.join('\n'));
                setCorrectIndex(p.correctIndex);
              }}
              className="rounded-xl border border-line bg-white px-3 py-1.5 text-xs font-bold text-ink hover:bg-sun-soft/60"
            >
              {p.title}
            </button>
          ))}
        </div>

        {/* Form */}
        <div className="mt-3 space-y-3 rounded-2xl border border-line bg-white p-4">
          <div>
            <label className="mb-1 block text-xs font-bold text-ink">หัวข้อ</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm font-semibold text-ink outline-none focus:border-ink"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-ink">คำถาม</label>
            <textarea
              rows={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              className="w-full rounded-xl border border-line bg-paper p-3 text-sm text-ink outline-none focus:border-ink"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-ink">
              ตัวเลือก (บรรทัดละ 1 ข้อ — เว้นว่างถ้าต้องการให้นักเรียนพิมพ์ตอบสั้น)
            </label>
            <textarea
              rows={3}
              value={optionsText}
              onChange={(e) => setOptionsText(e.target.value)}
              className="w-full rounded-xl border border-line bg-paper p-3 text-xs font-medium text-ink outline-none focus:border-ink"
            />
          </div>
          {parsedOptions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-ink">ข้อที่ถูก (ถ้ามีเฉลย):</span>
              <select
                value={typeof correctIndex === 'number' ? String(correctIndex) : ''}
                onChange={(e) =>
                  setCorrectIndex(e.target.value === '' ? undefined : Number(e.target.value))
                }
                className="min-h-[38px] rounded-xl border border-line bg-paper px-2.5 text-xs font-semibold text-ink"
              >
                <option value="">ไม่มีเฉลยตายตัว (แบบสำรวจ)</option>
                {parsedOptions.map((opt, idx) => (
                  <option key={idx} value={idx}>
                    ข้อ {idx + 1}: {opt.slice(0, 40)}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleLaunch}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-xs font-bold text-paper hover:bg-ink/90"
          >
            <Play className="h-4 w-4 text-mint" />
            {exitTicket?.active ? 'ส่งคำถามรอบใหม่ให้นักเรียน' : 'เริ่มส่งให้นักเรียนตอบ'}
          </button>

          {exitTicket?.active && (
            <>
              <button
                type="button"
                onClick={() =>
                  onUpdateExitTicket({ ...exitTicket, isRevealed: !exitTicket.isRevealed })
                }
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-bold ${
                  exitTicket.isRevealed
                    ? 'border-mint bg-mint-soft text-ink'
                    : 'border-sun bg-sun-soft text-ink'
                }`}
              >
                {exitTicket.isRevealed ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
                {exitTicket.isRevealed ? 'ซ่อนเฉลยบนจอใหญ่' : 'เปิดเฉลยบนจอใหญ่'}
              </button>

              <button
                type="button"
                onClick={() => onUpdateExitTicket({ ...exitTicket, active: false })}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-coral bg-coral-soft px-4 py-2 text-xs font-bold text-ink"
              >
                <Square className="h-3.5 w-3.5" />
                ปิด Exit Ticket
              </button>
            </>
          )}
        </div>

        {/* Live Summary */}
        {exitTicket && summary && (
          <div className="mt-4 rounded-2xl border border-line bg-white p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-ink">
                ผลคำตอบล่าสุด ({summary.totalResponses} คน)
              </span>
              {typeof exitTicket.correctIndex === 'number' && (
                <span className="rounded-full bg-mint-soft px-2.5 py-0.5 text-[11px] font-bold text-ink">
                  ตอบถูก {summary.correctCount} คน
                </span>
              )}
            </div>

            {exitTicket.options.length > 0 ? (
              <div className="mt-2.5 space-y-2">
                {exitTicket.options.map((opt, idx) => {
                  const count = summary.optionCounts[idx] ?? 0;
                  const pct =
                    summary.totalResponses > 0
                      ? Math.round((count / summary.totalResponses) * 100)
                      : 0;
                  const isCorrect = exitTicket.correctIndex === idx;
                  return (
                    <div key={idx} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="inline-flex items-center gap-1">
                          {isCorrect && <CheckCircle2 className="h-3.5 w-3.5 text-mint" />}
                          {opt}
                        </span>
                        <span className="font-mono text-muted">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-paper">
                        <div
                          style={{ width: `${pct}%` }}
                          className={`h-full rounded-full ${isCorrect ? 'bg-mint' : 'bg-ink'}`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mt-2.5 max-h-40 space-y-1.5 overflow-y-auto">
                {summary.shortAnswers.length === 0 ? (
                  <p className="text-xs text-muted">ยังไม่มีคำตอบเข้ามา...</p>
                ) : (
                  summary.shortAnswers.map((ans, idx) => (
                    <div
                      key={`${ans.sid}-${idx}`}
                      className="rounded-xl border border-line bg-paper px-3 py-2 text-xs text-ink"
                    >
                      {ans.answer}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
