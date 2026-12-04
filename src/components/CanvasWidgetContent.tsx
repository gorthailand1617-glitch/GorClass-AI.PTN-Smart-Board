import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  ChevronLeft,
  ChevronRight,
  Dices,
  Eye,
  EyeOff,
  Mic,
  MicOff,
  Pause,
  Pin,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Shuffle,
  SkipForward,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { useStageSoundMeter } from '../hooks/useStageSoundMeter';
import { makePublicCommentId } from '../lib/canvasHelpers';
import { isSafeMediaImageSrc, isValidYouTubeId, parseMediaUrl } from '../lib/mediaParser';
import {
  TIMER_PRESETS,
  computeTimerDisplay,
  createInitialTimerPayload,
  formatMmSs,
  pauseTimerPayload,
  playPhaseChime,
  resetTimerPayload,
  skipTimerPhasePayload,
  speakThai,
  startTimerPayload,
} from '../lib/timerEngine';
import type {
  AttendanceDoc,
  CanvasItem,
  CanvasItemData,
  PickedStudentRef,
  ResponseDoc,
} from '../types';

const GROUP_ROLES = ['ประธานกลุ่ม', 'ผู้จดบันทึก', 'ผู้จับเวลา', 'ผู้นำเสนอ', 'ผู้ประสานงาน'];

interface CanvasWidgetContentProps {
  item: CanvasItem;
  interactive: boolean;
  pin: string;
  joinUrl: string;
  roster: PickedStudentRef[];
  pickedStudentIds: string[];
  attendance: AttendanceDoc[];
  activityResponses: ResponseDoc[];
  nowMs: number;
  stageSoundMeter?: ReturnType<typeof useStageSoundMeter>;
  slideDecks?: Record<string, Array<{ title: string; dataUrl: string }>>;
  onUpdateData: (itemId: string, nextData: CanvasItemData) => void;
  onSpinStudent?: (itemId: string) => void;
  onResetStudentPool?: (itemId: string) => void;
  onClearActivityResponses?: (actId: string, sid?: string) => void;
  onAwardPoint?: (sid: string, delta: number) => void;
}

export function CanvasWidgetContent({
  item,
  interactive,
  pin,
  joinUrl,
  roster,
  pickedStudentIds,
  attendance,
  activityResponses,
  nowMs,
  stageSoundMeter,
  slideDecks,
  onUpdateData,
  onSpinStudent,
  onResetStudentPool,
  onClearActivityResponses,
  onAwardPoint,
}: CanvasWidgetContentProps) {
  const { data } = item;
  const ytRef = useRef<HTMLIFrameElement | null>(null);
  const lastYtNonceRef = useRef<number>(0);

  // Sync YouTube remote commands on Stage
  useEffect(() => {
    if (data.kind !== 'youtube' || !data.ytCommand) return;
    if (data.ytCommand.nonce === lastYtNonceRef.current) return;
    lastYtNonceRef.current = data.ytCommand.nonce;
    const win = ytRef.current?.contentWindow;
    if (!win) return;
    const func =
      data.ytCommand.action === 'play'
        ? 'playVideo'
        : data.ytCommand.action === 'pause'
          ? 'pauseVideo'
          : 'seekTo';
    const args = data.ytCommand.action === 'seek' ? [data.ytCommand.seconds ?? 0, true] : [];
    win.postMessage(
      JSON.stringify({ event: 'command', func, args }),
      'https://www.youtube-nocookie.com',
    );
  }, [data]);

  // Timer audio chime on Stage
  const lastPhaseRef = useRef(-1);
  const completedRef = useRef(false);
  useEffect(() => {
    if (interactive || data.kind !== 'timer') return;
    const c = computeTimerDisplay(data.data, nowMs);
    if (lastPhaseRef.current !== -1 && c.phaseIndex !== lastPhaseRef.current) {
      playPhaseChime('phase');
      if (data.data.ttsEnabled && c.currentPhase) {
        speakThai(`เปลี่ยนขั้นเป็น ${c.currentPhase.label}`);
      }
    }
    lastPhaseRef.current = c.phaseIndex;
    if (c.isCompleted && !completedRef.current) {
      playPhaseChime('complete');
      if (data.data.ttsEnabled) speakThai('หมดเวลาแล้วครับ');
    }
    completedRef.current = c.isCompleted;
  }, [interactive, data, nowMs]);

  // 1. IMAGE / PDF SLIDE
  if (data.kind === 'image' || data.kind === 'pdf_slide') {
    const safeSrc = isSafeMediaImageSrc(data.url) ? data.url : null;
    const deck = slideDecks?.[item.id];
    const curIdx = data.slideIndex ?? 0;
    const totalSlides = deck?.length ?? data.slideCount ?? 1;

    return (
      <div className="flex h-full flex-col gap-2">
        <div className="relative flex-1 overflow-hidden rounded-xl bg-black">
          {safeSrc ? (
            <img src={safeSrc} alt={data.title} className="h-full w-full object-contain" />
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-slate-400">
              ไม่มีภาพ
            </div>
          )}
          {totalSlides > 1 && (
            <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-slate-950/85 px-3 py-1 text-xs font-bold text-white shadow">
              {interactive && deck && (
                <button
                  type="button"
                  disabled={curIdx <= 0}
                  onClick={() => {
                    const nextIdx = curIdx - 1;
                    onUpdateData(item.id, {
                      ...data,
                      slideIndex: nextIdx,
                      url: deck[nextIdx].dataUrl,
                      title: deck[nextIdx].title,
                    });
                  }}
                  className="rounded p-0.5 hover:bg-slate-800 disabled:opacity-35"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
              )}
              <span className="font-mono">
                {curIdx + 1} / {totalSlides}
              </span>
              {interactive && deck && (
                <button
                  type="button"
                  disabled={curIdx >= deck.length - 1}
                  onClick={() => {
                    const nextIdx = curIdx + 1;
                    onUpdateData(item.id, {
                      ...data,
                      slideIndex: nextIdx,
                      url: deck[nextIdx].dataUrl,
                      title: deck[nextIdx].title,
                    });
                  }}
                  className="rounded p-0.5 hover:bg-slate-800 disabled:opacity-35"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // 2. YOUTUBE
  if (data.kind === 'youtube') {
    if (!isValidYouTubeId(data.videoId)) {
      return <div className="p-4 text-xs text-rose-300">ลิงก์ YouTube ไม่ถูกต้อง</div>;
    }
    const embedUrl = `https://www.youtube-nocookie.com/embed/${data.videoId}?enablejsapi=1&rel=0`;
    return (
      <div className="flex h-full flex-col gap-2">
        <div className="flex-1 overflow-hidden rounded-xl bg-black">
          <iframe
            ref={ytRef}
            src={embedUrl}
            title={data.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="h-full w-full border-0"
          />
        </div>
        {interactive && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() =>
                onUpdateData(item.id, {
                  ...data,
                  ytCommand: { action: 'play', nonce: (data.ytCommand?.nonce ?? 0) + 1 },
                })
              }
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white"
            >
              <Play className="h-3 w-3" /> เล่นบนทีวี
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateData(item.id, {
                  ...data,
                  ytCommand: { action: 'pause', nonce: (data.ytCommand?.nonce ?? 0) + 1 },
                })
              }
              className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 font-bold text-white"
            >
              <Pause className="h-3 w-3" /> หยุด
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateData(item.id, {
                  ...data,
                  ytCommand: { action: 'seek', seconds: 0, nonce: (data.ytCommand?.nonce ?? 0) + 1 },
                })
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 font-semibold text-slate-200"
            >
              <RotateCcw className="h-3 w-3" /> เริ่มใหม่
            </button>
          </div>
        )}
      </div>
    );
  }

  // 3. EMBED (Canva / Google Slides / PowerPoint Online / PhET / GeoGebra)
  if (data.kind === 'embed') {
    const parsed = parseMediaUrl(data.url);
    if (!parsed.ok || parsed.mediaType !== 'embed') {
      return <div className="p-4 text-xs text-rose-300">ลิงก์ไม่ผ่านการตรวจสอบ</div>;
    }
    return (
      <div className="h-full overflow-hidden rounded-xl bg-white">
        <iframe
          src={parsed.embedUrl}
          title={data.title}
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="h-full w-full border-0"
        />
      </div>
    );
  }

  // 4. NOTE / PROMPT CARD
  if (data.kind === 'note') {
    const n = data.data;
    const toneMap = {
      amber: 'border-amber-400/40 bg-amber-950/40',
      cyan: 'border-cyan-400/40 bg-cyan-950/40',
      emerald: 'border-emerald-400/40 bg-emerald-950/40',
      rose: 'border-rose-400/40 bg-rose-950/40',
      slate: 'border-slate-700 bg-slate-950/80',
    };
    return (
      <div className={`flex h-full flex-col justify-between gap-2 rounded-xl border p-3 ${toneMap[n.color]}`}>
        {interactive ? (
          <>
            <input
              type="text"
              value={n.title}
              onChange={(e) =>
                onUpdateData(item.id, { kind: 'note', data: { ...n, title: e.target.value } })
              }
              className="w-full rounded-lg bg-slate-950/70 px-2.5 py-1.5 text-sm font-bold text-white outline-none focus:ring-1 focus:ring-cyan-400"
            />
            <textarea
              value={n.text}
              onChange={(e) =>
                onUpdateData(item.id, { kind: 'note', data: { ...n, text: e.target.value } })
              }
              className="flex-1 resize-none rounded-lg bg-slate-950/60 p-2.5 text-xs text-slate-100 outline-none focus:ring-1 focus:ring-cyan-400"
            />
            <div className="flex items-center justify-between gap-1.5">
              <input
                type="text"
                value={n.answerPreview ?? ''}
                onChange={(e) =>
                  onUpdateData(item.id, {
                    kind: 'note',
                    data: { ...n, answerPreview: e.target.value },
                  })
                }
                placeholder="เฉลย (ซ่อนไว้จนกว่าจะกดเปิด)..."
                className="flex-1 rounded-lg bg-slate-950/70 px-2 py-1 text-[11px] text-emerald-200 outline-none"
              />
              <button
                type="button"
                onClick={() =>
                  onUpdateData(item.id, {
                    kind: 'note',
                    data: { ...n, isRevealed: !n.isRevealed },
                  })
                }
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ${
                  n.isRevealed ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                {n.isRevealed ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                เฉลย
              </button>
            </div>
          </>
        ) : (
          <div className="flex h-full flex-col justify-center p-2">
            <div className="text-xs font-bold uppercase tracking-wider text-cyan-300">{n.title}</div>
            <div className="font-display mt-2 whitespace-pre-wrap text-xl font-bold leading-snug text-white md:text-2xl">
              {n.text}
            </div>
            {n.isRevealed && n.answerPreview && (
              <div className="animate-spotlight mt-3 rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-3 py-2 text-base font-bold text-emerald-100">
                เฉลย: {n.answerPreview}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // 5. MULTI-PHASE TIMER
  if (data.kind === 'timer') {
    const t = data.data;
    const computed = computeTimerDisplay(t, nowMs);
    return (
      <div className="flex h-full flex-col items-center justify-between gap-2 text-center">
        <div className="w-full">
          <div className="truncate text-[11px] font-bold uppercase tracking-wider text-cyan-300">
            {computed.isCompleted ? 'หมดเวลา!' : computed.currentPhase?.label ?? 'จับเวลา'}
          </div>
          <div className="font-mono mt-1 text-4xl font-extrabold text-white md:text-5xl">
            {formatMmSs(computed.remainingSec)}
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-950">
            <div
              className={`h-full transition-all duration-300 ${
                computed.isCompleted ? 'bg-emerald-500' : 'bg-cyan-400'
              }`}
              style={{ width: `${Math.round(computed.progressRatio * 100)}%` }}
            />
          </div>
        </div>

        {interactive && (
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onUpdateData(item.id, {
                  kind: 'timer',
                  data: computed.isRunning ? pauseTimerPayload(t) : startTimerPayload(t),
                })
              }
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold text-white ${
                computed.isRunning ? 'bg-amber-600' : 'bg-emerald-600'
              }`}
            >
              {computed.isRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {computed.isRunning ? 'พัก' : 'เริ่ม'}
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateData(item.id, { kind: 'timer', data: skipTimerPhasePayload(t) })
              }
              className="rounded-xl border border-slate-700 bg-slate-950 p-1.5 text-slate-200 hover:bg-slate-800"
              title="ข้ามขั้น"
            >
              <SkipForward className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateData(item.id, { kind: 'timer', data: resetTimerPayload(t) })
              }
              className="rounded-xl border border-slate-700 bg-slate-950 p-1.5 text-slate-200 hover:bg-slate-800"
              title="รีเซ็ต"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <select
              value=""
              onChange={(e) => {
                const preset = TIMER_PRESETS.find((p) => p.id === e.target.value);
                if (preset) {
                  onUpdateData(item.id, {
                    kind: 'timer',
                    data: createInitialTimerPayload(preset, t.ttsEnabled),
                  });
                }
              }}
              className="rounded-xl border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200"
            >
              <option value="" disabled>
                Preset...
              </option>
              {TIMER_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    );
  }

  // 6. SOUND LEVEL METER
  if (data.kind === 'sound') {
    const s = data.data;
    const isOver = Boolean(stageSoundMeter?.isListening && stageSoundMeter.db >= s.thresholdDb);
    return (
      <div className="flex h-full flex-col items-center justify-between gap-2 text-center">
        <div className="text-[11px] font-bold text-cyan-300">
          วัดระดับเสียง (เกณฑ์ {s.thresholdDb} dB)
        </div>
        {interactive ? (
          <div className="w-full space-y-2 px-1">
            <div className="font-mono text-2xl font-extrabold text-white">{s.thresholdDb} dB</div>
            <input
              type="range"
              min={55}
              max={95}
              value={s.thresholdDb}
              onChange={(e) =>
                onUpdateData(item.id, {
                  kind: 'sound',
                  data: { ...s, thresholdDb: Number.parseInt(e.target.value, 10) },
                })
              }
              className="w-full accent-cyan-400"
            />
            <p className="text-[10px] text-slate-400">ไมโครโฟนวัดเสียงเปิดที่ปุ่มบนจอทีวี (Stage)</p>
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2">
            {isOver && (
              <div className="inline-flex items-center gap-1 rounded-full bg-rose-500/25 px-3 py-1 text-xs font-bold text-rose-200">
                <AlertTriangle className="h-3.5 w-3.5" /> เสียงดังเกิน {s.thresholdDb} dB!
              </div>
            )}
            <div
              className={`font-mono text-4xl font-extrabold ${
                !stageSoundMeter?.isListening
                  ? 'text-slate-300'
                  : isOver
                    ? 'text-rose-400'
                    : 'text-emerald-300'
              }`}
            >
              {stageSoundMeter?.isListening ? `${stageSoundMeter.db} dB` : '-- dB'}
            </div>
            {stageSoundMeter && (
              <button
                type="button"
                onClick={() =>
                  stageSoundMeter.isListening
                    ? stageSoundMeter.stopListening()
                    : void stageSoundMeter.startListening()
                }
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ${
                  stageSoundMeter.isListening
                    ? 'bg-rose-500/25 text-rose-200'
                    : 'bg-cyan-500 text-slate-950'
                }`}
              >
                {stageSoundMeter.isListening ? (
                  <>
                    <MicOff className="h-3.5 w-3.5" /> ปิดไมค์
                  </>
                ) : (
                  <>
                    <Mic className="h-3.5 w-3.5" /> เปิดไมค์ Stage
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  // 7. UNIVERSAL RANDOMIZER (Students / Custom Options / Group Roles)
  if (data.kind === 'randomizer') {
    const r = data.data;
    const remainingStudents = Math.max(0, roster.length - pickedStudentIds.length);
    return (
      <UniversalRandomizerWidget
        r={r}
        interactive={interactive}
        remainingStudents={remainingStudents}
        totalStudents={roster.length}
        onChangeMode={(mode) =>
          onUpdateData(item.id, { kind: 'randomizer', data: { ...r, mode, selectedText: null } })
        }
        onChangeOptions={(customOptions) =>
          onUpdateData(item.id, { kind: 'randomizer', data: { ...r, customOptions } })
        }
        onSpin={() => {
          if (r.mode === 'students') {
            onSpinStudent?.(item.id);
            return;
          }
          const pool = r.mode === 'roles' ? GROUP_ROLES : r.customOptions.filter(Boolean);
          if (pool.length === 0) return;
          const pick = pool[Math.floor(Math.random() * pool.length)];
          onUpdateData(item.id, {
            kind: 'randomizer',
            data: {
              ...r,
              selectedText: pick,
              selectedSubtext: r.mode === 'roles' ? 'บทบาทประจำกลุ่ม' : 'สุ่มตัวเลือก',
              spinNonce: r.spinNonce + 1,
            },
          });
        }}
        onReset={() => onResetStudentPool?.(item.id)}
      />
    );
  }

  // 8. LIVE POLL
  if (data.kind === 'poll') {
    const p = data.data;
    const actId = `poll:${item.id}`;
    const pollRows = activityResponses.filter(
      (r) => r.actId === actId && (r.resetNonce ?? 0) === p.resetNonce,
    );
    const counts: Record<string, number> = {};
    for (const opt of p.options) counts[opt.id] = 0;
    for (const r of pollRows) {
      if (counts[r.answer] !== undefined) counts[r.answer] += 1;
    }
    const totalVotes = pollRows.length;

    return (
      <div className="flex h-full flex-col justify-between gap-2">
        <div className="space-y-1.5">
          {interactive ? (
            <input
              type="text"
              value={p.question}
              onChange={(e) =>
                onUpdateData(item.id, { kind: 'poll', data: { ...p, question: e.target.value } })
              }
              className="w-full rounded-lg bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-white outline-none focus:ring-1 focus:ring-cyan-400"
            />
          ) : (
            <div className="font-display text-base font-extrabold text-white md:text-lg">
              {p.question}
            </div>
          )}
          <div className="text-[11px] text-cyan-300">ผู้ตอบโหวตทั้งหมด {totalVotes} คน</div>
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
          {p.options.map((opt) => {
            const c = counts[opt.id] ?? 0;
            const pct = totalVotes > 0 ? Math.round((c / totalVotes) * 100) : 0;
            const isCorrect = p.correctOptionId === opt.id;
            return (
              <div key={opt.id} className="space-y-1">
                <div className="flex items-center justify-between gap-1 text-xs">
                  {interactive ? (
                    <div className="flex flex-1 items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateData(item.id, {
                            kind: 'poll',
                            data: { ...p, correctOptionId: isCorrect ? null : opt.id },
                          })
                        }
                        title="ตั้งเป็นข้อที่ถูกต้อง"
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          isCorrect ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {opt.id}
                      </button>
                      <input
                        type="text"
                        value={opt.label}
                        onChange={(e) =>
                          onUpdateData(item.id, {
                            kind: 'poll',
                            data: {
                              ...p,
                              options: p.options.map((o) =>
                                o.id === opt.id ? { ...o, label: e.target.value } : o,
                              ),
                            },
                          })
                        }
                        className="flex-1 rounded bg-slate-950 px-2 py-0.5 text-[11px] text-white outline-none"
                      />
                    </div>
                  ) : (
                    <span
                      className={`font-semibold ${
                        p.showResults && isCorrect ? 'text-emerald-300' : 'text-slate-100'
                      }`}
                    >
                      {opt.id}. {opt.label} {p.showResults && isCorrect ? '✓' : ''}
                    </span>
                  )}
                  {(p.showResults || interactive) && (
                    <span className="font-mono text-[11px] font-bold text-cyan-200">
                      {c} ({pct}%)
                    </span>
                  )}
                </div>
                {(p.showResults || interactive) && (
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-950">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        (interactive || p.showResults) && isCorrect ? 'bg-emerald-400' : 'bg-cyan-400'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {interactive && (
          <div className="flex flex-wrap items-center justify-between gap-1 border-t border-slate-800 pt-2 text-[11px]">
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() =>
                  onUpdateData(item.id, {
                    kind: 'poll',
                    data: { ...p, showResults: !p.showResults },
                  })
                }
                className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-semibold text-slate-200"
              >
                {p.showResults ? 'ซ่อนผล/เฉลย' : 'แสดงผล/เฉลย'}
              </button>
              {p.options.length < 5 && (
                <button
                  type="button"
                  onClick={() => {
                    const nextChar = String.fromCharCode(65 + p.options.length);
                    onUpdateData(item.id, {
                      kind: 'poll',
                      data: {
                        ...p,
                        options: [...p.options, { id: nextChar, label: `ตัวเลือก ${nextChar}` }],
                      },
                    });
                  }}
                  className="inline-flex items-center gap-0.5 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-semibold text-cyan-300"
                >
                  <Plus className="h-3 w-3" /> ตัวเลือก
                </button>
              )}
            </div>
            <div className="flex gap-1">
              {p.correctOptionId && onAwardPoint && (
                <button
                  type="button"
                  onClick={() => {
                    pollRows
                      .filter((r) => r.answer === p.correctOptionId)
                      .forEach((r) => onAwardPoint(r.sid, 1));
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 font-bold text-white"
                >
                  <Award className="h-3 w-3" /> +1 คนตอบถูก
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onClearActivityResponses?.(actId);
                  onUpdateData(item.id, {
                    kind: 'poll',
                    data: { ...p, resetNonce: p.resetNonce + 1 },
                  });
                }}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-slate-300"
              >
                รีเซ็ต
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 9. LIVE COMMENT WALL (with Moderation + Pin + +1 Point)
  if (data.kind === 'comment_wall') {
    const cw = data.data;
    const actId = `comment:${item.id}`;
    const attMap = new Map(attendance.map((a) => [a.sid, a]));
    const liveRows = activityResponses.filter(
      (r) => r.actId === actId && (r.resetNonce ?? 0) === cw.resetNonce,
    );
    const approvedIds = new Set(cw.comments.map((c) => c.id));

    const pendingRows = interactive
      ? liveRows.filter((r) => {
          if (cw.autoApprove) return false;
          const stu = attMap.get(r.sid);
          const pubId = makePublicCommentId(r.ts, stu?.no ?? '-', r.answer);
          return !approvedIds.has(pubId);
        })
      : [];

    const displayedComments =
      interactive && cw.autoApprove
        ? liveRows.map((r) => {
            const stu = attMap.get(r.sid);
            const no = stu?.no ?? '-';
            const pubId = makePublicCommentId(r.ts, no, r.answer);
            const existing = cw.comments.find((c) => c.id === pubId);
            return {
              id: pubId,
              no,
              nickname: stu?.nickname ?? 'นักเรียน',
              text: r.answer,
              ts: r.ts,
              pinned: existing?.pinned ?? false,
            };
          })
        : cw.comments;

    const sortedDisplay = [...displayedComments].sort((a, b) => {
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;
      return b.ts - a.ts;
    });

    return (
      <div className="flex h-full flex-col justify-between gap-2">
        <div className="flex flex-wrap items-center justify-between gap-1">
          {interactive ? (
            <input
              type="text"
              value={cw.prompt}
              onChange={(e) =>
                onUpdateData(item.id, {
                  kind: 'comment_wall',
                  data: { ...cw, prompt: e.target.value },
                })
              }
              className="flex-1 rounded-lg bg-slate-950 px-2.5 py-1 text-xs font-bold text-white outline-none"
            />
          ) : (
            <div className="font-display text-sm font-extrabold text-cyan-200 md:text-base">
              💬 {cw.prompt}
            </div>
          )}
          {interactive && (
            <button
              type="button"
              onClick={() =>
                onUpdateData(item.id, {
                  kind: 'comment_wall',
                  data: { ...cw, autoApprove: !cw.autoApprove },
                })
              }
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold ${
                cw.autoApprove
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : 'bg-amber-500/20 text-amber-200'
              }`}
            >
              <ShieldCheck className="h-3 w-3" />
              {cw.autoApprove ? 'ขึ้นจออัตโนมัติ' : `กรองก่อนขึ้นจอ (${pendingRows.length})`}
            </button>
          )}
        </div>

        {/* Pending queue on Controller when Moderation is enabled */}
        {interactive && pendingRows.length > 0 && (
          <div className="max-h-24 space-y-1 overflow-y-auto rounded-xl border border-amber-500/30 bg-amber-950/25 p-2">
            <div className="text-[10px] font-bold text-amber-300">
              รออนุมัติ ({pendingRows.length}):
            </div>
            {pendingRows.map((row) => {
              const stu = attMap.get(row.sid);
              const pubId = makePublicCommentId(row.ts, stu?.no ?? '-', row.answer);
              return (
                <div
                  key={`${pubId}-${row.sid}`}
                  className="flex items-center justify-between gap-2 text-[11px] text-slate-200"
                >
                  <span className="truncate">
                    #{stu?.no ?? '-'} {stu?.nickname ?? 'นักเรียน'}: {row.answer}
                  </span>
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateData(item.id, {
                          kind: 'comment_wall',
                          data: {
                            ...cw,
                            comments: [
                              {
                                id: pubId,
                                no: stu?.no ?? '-',
                                nickname: stu?.nickname ?? 'นักเรียน',
                                text: row.answer,
                                ts: row.ts,
                              },
                              ...cw.comments,
                            ],
                          },
                        })
                      }
                      className="rounded bg-emerald-600 p-1 text-white"
                      title="อนุมัติขึ้นจอ"
                    >
                      <Check className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onClearActivityResponses?.(actId, row.sid)}
                      className="rounded bg-rose-600/80 p-1 text-white"
                      title="ลบ"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
          {sortedDisplay.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-slate-500">
              รอความคิดเห็นจากมือถือนักเรียน...
            </div>
          ) : (
            sortedDisplay.map((c) => (
              <div
                key={c.id}
                className={`rounded-xl border p-2.5 text-xs ${
                  c.pinned
                    ? 'border-amber-400/50 bg-amber-500/15'
                    : 'border-slate-800 bg-slate-950/80'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-cyan-300">
                    #{c.no} {c.nickname}
                  </span>
                  {interactive && (
                    <div className="flex items-center gap-1">
                      {onAwardPoint && (
                        <button
                          type="button"
                          onClick={() => {
                            const targetRow = liveRows.find((r) => {
                              const stu = attMap.get(r.sid);
                              return makePublicCommentId(r.ts, stu?.no ?? '-', r.answer) === c.id;
                            });
                            if (targetRow) onAwardPoint(targetRow.sid, 1);
                          }}
                          className="rounded bg-emerald-600/80 px-1.5 py-0.5 text-[10px] font-bold text-white"
                        >
                          +1
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const exists = cw.comments.some((x) => x.id === c.id);
                          const nextList = exists
                            ? cw.comments.map((x) =>
                                x.id === c.id ? { ...x, pinned: !x.pinned } : x,
                              )
                            : [{ ...c, pinned: true }, ...cw.comments];
                          onUpdateData(item.id, {
                            kind: 'comment_wall',
                            data: { ...cw, comments: nextList },
                          });
                        }}
                        className={`rounded p-1 ${
                          c.pinned ? 'text-amber-300' : 'text-slate-400 hover:text-white'
                        }`}
                        title="ปักหมุด"
                      >
                        <Pin className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
                <p className="mt-1 whitespace-pre-wrap text-slate-100">{c.text}</p>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // 10. GAME SHOW BUZZER
  if (data.kind === 'buzzer') {
    const b = data.data;
    const actId = `buzzer:${item.id}`;
    const attMap = new Map(attendance.map((a) => [a.sid, a]));
    const liveBuzzes = activityResponses
      .filter((r) => r.actId === actId && (r.resetNonce ?? 0) === b.resetNonce)
      .sort((a, bRow) => a.ts - bRow.ts);

    const liveWinners = interactive
      ? liveBuzzes.map((r) => {
          const stu = attMap.get(r.sid);
          return {
            sid: r.sid as string | undefined,
            no: stu?.no ?? '-',
            nickname: stu?.nickname ?? 'นักเรียน',
            ts: r.ts,
          };
        })
      : b.winners.map((w) => ({
          sid: undefined as string | undefined,
          no: w.no,
          nickname: w.nickname,
          ts: w.ts,
        }));

    return (
      <div className="flex h-full flex-col justify-between gap-2 text-center">
        <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-amber-300">
          <Zap className="h-4 w-4" />
          {b.prompt}
        </div>
        <div className="flex-1 space-y-1.5 overflow-y-auto">
          {liveWinners.length === 0 ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-400">
              {b.isOpen ? 'รอคนกดไฟคนแรก...' : 'ปิดรับกดไฟชั่วคราว'}
            </div>
          ) : (
            liveWinners.slice(0, 5).map((w, idx) => (
              <div
                key={`${w.ts}-${w.no}-${idx}`}
                className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold ${
                  idx === 0
                    ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                    : 'border-slate-800 bg-slate-950 text-slate-200'
                }`}
              >
                <span>
                  {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}.`} #{w.no}{' '}
                  {w.nickname}
                </span>
                {interactive && onAwardPoint && w.sid && (
                  <button
                    type="button"
                    onClick={() => onAwardPoint(w.sid!, 1)}
                    className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] text-white"
                  >
                    +1 คะแนน
                  </button>
                )}
              </div>
            ))
          )}
        </div>
        {interactive && (
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={() =>
                onUpdateData(item.id, {
                  kind: 'buzzer',
                  data: { ...b, isOpen: !b.isOpen },
                })
              }
              className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                b.isOpen ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'
              }`}
            >
              {b.isOpen ? 'กำลังเปิดรับกดไฟ' : 'เปิดรับกดไฟ'}
            </button>
            <button
              type="button"
              onClick={() => {
                onClearActivityResponses?.(actId);
                onUpdateData(item.id, {
                  kind: 'buzzer',
                  data: { ...b, isOpen: true, winners: [], resetNonce: b.resetNonce + 1 },
                });
              }}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-200"
            >
              ล้างรอบใหม่
            </button>
          </div>
        )}
      </div>
    );
  }

  // 11. DICE
  if (data.kind === 'dice') {
    const d = data.data;
    const sum = d.values.reduce((acc, v) => acc + v, 0);
    return (
      <div className="flex h-full flex-col items-center justify-between gap-2 text-center">
        <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-300">
          <Dices className="h-4 w-4" />
          ทอยลูกเต๋า (รวม {sum})
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {d.values.map((val, i) => (
            <div
              key={`${d.rollNonce}-${i}`}
              className="animate-spotlight flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-cyan-400/50 bg-slate-950 font-mono text-3xl font-extrabold text-white shadow-lg"
            >
              {val}
            </div>
          ))}
        </div>
        {interactive && (
          <div className="flex items-center gap-1.5">
            {([1, 2, 3] as const).map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() =>
                  onUpdateData(item.id, {
                    kind: 'dice',
                    data: {
                      count: cnt,
                      values: Array.from({ length: cnt }, () => Math.floor(Math.random() * 6) + 1),
                      rollNonce: d.rollNonce + 1,
                    },
                  })
                }
                className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                  d.count === cnt ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                {cnt} ลูก
              </button>
            ))}
            <button
              type="button"
              onClick={() =>
                onUpdateData(item.id, {
                  kind: 'dice',
                  data: {
                    ...d,
                    values: Array.from({ length: d.count }, () => Math.floor(Math.random() * 6) + 1),
                    rollNonce: d.rollNonce + 1,
                  },
                })
              }
              className="rounded-xl bg-cyan-500 px-3 py-1 text-xs font-bold text-slate-950"
            >
              ทอย!
            </button>
          </div>
        )}
      </div>
    );
  }

  // 12. MINI QR WIDGET
  if (data.kind === 'qr') {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
        <div className="rounded-xl bg-white p-2.5">
          <QRCodeSVG value={joinUrl} size={116} level="M" />
        </div>
        <div className="font-mono text-lg font-extrabold tracking-widest text-cyan-300">
          PIN {pin}
        </div>
        <div className="text-[11px] text-slate-400">{data.data.title}</div>
      </div>
    );
  }

  return null;
}

function UniversalRandomizerWidget({
  r,
  interactive,
  remainingStudents,
  totalStudents,
  onChangeMode,
  onChangeOptions,
  onSpin,
  onReset,
}: {
  r: Extract<CanvasItemData, { kind: 'randomizer' }>['data'];
  interactive: boolean;
  remainingStudents: number;
  totalStudents: number;
  onChangeMode: (mode: 'students' | 'options' | 'roles') => void;
  onChangeOptions: (opts: string[]) => void;
  onSpin: () => void;
  onReset: () => void;
}) {
  const [optionsDraft, setOptionsDraft] = useState(() => r.customOptions.join(', '));
  const [spinning, setSpinning] = useState(false);
  const lastNonce = useRef(r.spinNonce);

  useEffect(() => {
    if (r.spinNonce > 0 && r.spinNonce !== lastNonce.current) {
      lastNonce.current = r.spinNonce;
      setSpinning(true);
      const t = window.setTimeout(() => {
        setSpinning(false);
        if (!interactive) {
          playPhaseChime('pick');
          if (r.ttsEnabled && r.selectedText) speakThai(r.selectedText);
        }
      }, 650);
      return () => window.clearTimeout(t);
    }
  }, [r.spinNonce, r.ttsEnabled, r.selectedText, interactive]);

  const badge = useMemo(() => {
    if (r.mode === 'students') return `สุ่มชื่อไม่ซ้ำ (เหลือ ${remainingStudents}/${totalStudents})`;
    if (r.mode === 'roles') return 'สุ่มบทบาทในกลุ่ม';
    return 'สุ่มตัวเลือกอื่นๆ';
  }, [r.mode, remainingStudents, totalStudents]);

  return (
    <div className="flex h-full flex-col justify-between gap-2 text-center">
      <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-indigo-300">
        <Sparkles className="h-3.5 w-3.5" />
        {badge}
      </div>

      {interactive && (
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              { id: 'students', label: 'ชื่อเด็ก' },
              { id: 'options', label: 'ตัวเลือก' },
              { id: 'roles', label: 'บทบาท' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onChangeMode(m.id)}
              className={`rounded-lg py-1 text-[11px] font-bold ${
                r.mode === m.id ? 'bg-indigo-600 text-white' : 'bg-slate-950 text-slate-400'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-slate-800 bg-slate-950/75 p-3">
        {spinning ? (
          <div className="animate-spin-slot font-display text-2xl font-extrabold text-cyan-300">
            กำลังสุ่ม...
          </div>
        ) : r.selectedText ? (
          <div key={r.spinNonce} className="animate-spotlight">
            {r.selectedSubtext && (
              <div className="font-mono text-xs font-bold text-cyan-300">{r.selectedSubtext}</div>
            )}
            <div className="font-display mt-0.5 text-2xl font-extrabold text-white md:text-3xl">
              {r.selectedText}
            </div>
          </div>
        ) : (
          <div className="text-xs text-slate-400">กดปุ่มสุ่มเพื่อเลือก</div>
        )}
      </div>

      {interactive && r.mode === 'options' && (
        <input
          type="text"
          value={optionsDraft}
          onChange={(e) => {
            setOptionsDraft(e.target.value);
            onChangeOptions(
              e.target.value
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            );
          }}
          placeholder="คั่นด้วยจุลภาค เช่น กลุ่ม 1, กลุ่ม 2, ข้อ A"
          className="w-full rounded-lg bg-slate-950 px-2 py-1 text-[11px] text-white outline-none"
        />
      )}

      {interactive && (
        <div className="flex justify-center gap-1.5">
          <button
            type="button"
            disabled={r.mode === 'students' && remainingStudents === 0}
            onClick={onSpin}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
          >
            <Shuffle className="h-3.5 w-3.5" /> สุ่มเลย!
          </button>
          {r.mode === 'students' && (
            <button
              type="button"
              onClick={onReset}
              className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-300"
              title="รีเซ็ตรอบ"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
