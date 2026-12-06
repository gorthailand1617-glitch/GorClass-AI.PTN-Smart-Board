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
  MessageSquare,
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
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { StickyNoteWidget } from './StickyNoteWidget';
import { WebBrowserWidget } from './WebBrowserWidget';
import type { useStageSoundMeter } from '../hooks/useStageSoundMeter';
import { makePublicCommentId } from '../lib/canvasHelpers';
import { isSafeMediaImageSrc, isValidYouTubeId, parseMediaUrl } from '../lib/mediaParser';
import {
  TIMER_PRESETS,
  computeTimerDisplay,
  createCustomTimerPayload,
  createInitialTimerPayload,
  formatMmSs,
  pauseTimerPayload,
  playPhaseChime,
  playSoundAlertBeep,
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
  PollData,
  ResponseDoc,
  SoundMeterPayload,
  SoundSensitivity,
  TimerPayload,
} from '../types';
import { CalculatorWidget } from './CalculatorWidget';
import { Dice3DCube } from './Dice3DCube';
import { DrawingWidget } from './DrawingWidget';
import { FaceCamWidget } from './FaceCamWidget';
import { FormulaWidget } from './FormulaWidget';
import { GeometryToolWidget } from './GeometryToolWidget';
import { StemElementWidget } from './StemElementWidget';
import { TableWidget } from './TableWidget';
import { TextBoxWidget } from './TextBoxWidget';

const DEFAULT_GROUP_ROLES = [
  'หัวหน้ากลุ่ม',
  'เลขานุการ',
  'ผู้ควบคุมเวลา',
  'ผู้นำเสนอ',
  'ผู้ตรวจสอบความถูกต้อง',
];

interface CanvasWidgetContentProps {
  item: CanvasItem;
  interactive: boolean;
  isLightBoard?: boolean;
  pin: string;
  joinUrl: string;
  roster: PickedStudentRef[];
  pickedStudentIds: string[];
  attendance: AttendanceDoc[];
  activityResponses: ResponseDoc[];
  nowMs: number;
  stageSoundMeter?: ReturnType<typeof useStageSoundMeter>;
  slideDecks?: Record<string, Array<{ title: string; dataUrl: string }>>;
  autoFocusTextItemId?: string | null;
  maxStickyVotes?: number;
  brainstormVotingOpen?: boolean;
  onUpdateData: (itemId: string, nextData: CanvasItemData) => void;
  onSpinStudent?: (itemId: string) => void;
  onResetStudentPool?: (itemId: string) => void;
  onClearActivityResponses?: (actId: string, sid?: string) => void;
  onAwardPoint?: (sid: string, delta: number) => void;
  onStampCompassCircle?: (item: CanvasItem, radiusNorm: number) => void;
}

export function CanvasWidgetContent({
  item,
  interactive,
  isLightBoard = false,
  pin,
  joinUrl,
  roster,
  pickedStudentIds,
  attendance,
  activityResponses,
  nowMs,
  stageSoundMeter,
  slideDecks,
  autoFocusTextItemId,
  maxStickyVotes = 0,
  brainstormVotingOpen = false,
  onUpdateData,
  onSpinStudent,
  onResetStudentPool,
  onClearActivityResponses,
  onAwardPoint,
  onStampCompassCircle,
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
            <img
              src={safeSrc}
              alt={data.title}
              draggable={false}
              className="h-full w-full select-none object-contain"
            />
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

  // 3b. WEB BROWSER (In-Board Live Website Viewer)
  if (data.kind === 'browser') {
    return (
      <WebBrowserWidget
        data={data.data}
        interactive={interactive}
        onUpdate={
          interactive
            ? (next) => onUpdateData(item.id, { kind: 'browser', data: next })
            : undefined
        }
      />
    );
  }

  // 4. NOTE / PROMPT CARD
  if (data.kind === 'note') {
    const n = data.data;
    const toneMap = isLightBoard
      ? {
          amber: 'border-amber-600/45 bg-amber-100/40',
          cyan: 'border-cyan-600/45 bg-cyan-100/40',
          emerald: 'border-emerald-600/45 bg-emerald-100/40',
          rose: 'border-rose-600/45 bg-rose-100/40',
          slate: 'border-slate-900/25 bg-transparent',
        }
      : {
          amber: 'border-amber-400/45 bg-amber-950/20',
          cyan: 'border-cyan-400/45 bg-cyan-950/20',
          emerald: 'border-emerald-400/45 bg-emerald-950/20',
          rose: 'border-rose-400/45 bg-rose-950/20',
          slate: 'border-white/20 bg-transparent',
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
              className="w-full rounded-lg bg-slate-950/45 px-2.5 py-1.5 text-sm font-bold text-white outline-none focus:ring-1 focus:ring-cyan-400"
            />
            <textarea
              value={n.text}
              onChange={(e) =>
                onUpdateData(item.id, { kind: 'note', data: { ...n, text: e.target.value } })
              }
              className="flex-1 resize-none rounded-lg bg-slate-950/30 p-2.5 text-xs text-slate-100 outline-none focus:ring-1 focus:ring-cyan-400"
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
            <div
              className={`text-xs font-bold uppercase tracking-wider ${
                isLightBoard ? 'text-sky-700' : 'text-cyan-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]'
              }`}
            >
              {n.title}
            </div>
            <div
              className={`font-display mt-2 whitespace-pre-wrap text-xl font-bold leading-snug md:text-2xl ${
                isLightBoard
                  ? 'text-slate-900 drop-shadow-[0_1px_2px_rgba(255,255,255,0.85)]'
                  : 'text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]'
              }`}
            >
              {n.text}
            </div>
            {n.isRevealed && n.answerPreview && (
              <div
                className={`animate-spotlight mt-3 rounded-xl border px-3 py-2 text-base font-bold ${
                  isLightBoard
                    ? 'border-emerald-600/45 bg-emerald-100/80 text-emerald-950'
                    : 'border-emerald-400/40 bg-emerald-500/20 text-emerald-100'
                }`}
              >
                เฉลย: {n.answerPreview}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // 4.5 FREEFORM TEXT BOX
  if (data.kind === 'text') {
    return (
      <TextBoxWidget
        data={data.data}
        interactive={interactive}
        autoFocus={interactive && autoFocusTextItemId === item.id}
        onChange={(nextText) => onUpdateData(item.id, { kind: 'text', data: nextText })}
      />
    );
  }

  // 4.6 STICKY NOTE (POST-IT + DOT VOTING)
  if (data.kind === 'sticky') {
    return (
      <StickyNoteWidget
        data={data.data}
        interactive={interactive}
        isTopVoted={maxStickyVotes > 0 && data.data.votes === maxStickyVotes}
        votingOpen={brainstormVotingOpen}
        onChange={
          interactive
            ? (nextSticky) => onUpdateData(item.id, { kind: 'sticky', data: nextSticky })
            : undefined
        }
      />
    );
  }

  // 4.7 STEM & CLASSROOM ELEMENTS PACK
  if (data.kind === 'element') {
    return (
      <StemElementWidget
        data={data.data}
        interactive={interactive}
        isLightBoard={isLightBoard}
        onChange={
          interactive
            ? (nextEl) => onUpdateData(item.id, { kind: 'element', data: nextEl })
            : undefined
        }
      />
    );
  }

  // 4.8 SMART TABLE WIDGET (Phase 6)
  if (data.kind === 'table') {
    return (
      <TableWidget
        data={data.data}
        interactive={interactive}
        isLightBoard={isLightBoard}
        onChange={
          interactive
            ? (nextTable) => onUpdateData(item.id, { kind: 'table', data: nextTable })
            : undefined
        }
      />
    );
  }

  // 4.9 INTERACTIVE GEOMETRY TOOLS: RULER / PROTRACTOR / COMPASS (Phase 7)
  if (data.kind === 'geometry') {
    return (
      <GeometryToolWidget
        data={data.data}
        interactive={interactive}
        isLightBoard={isLightBoard}
        onChange={
          interactive
            ? (nextGeo) => onUpdateData(item.id, { kind: 'geometry', data: nextGeo })
            : undefined
        }
        onStampCompassCircle={
          interactive && onStampCompassCircle
            ? (radiusNorm) => onStampCompassCircle(item, radiusNorm)
            : undefined
        }
      />
    );
  }

  // 4.10 FLOATING CALCULATOR (Phase 7)
  if (data.kind === 'calculator') {
    return (
      <CalculatorWidget
        data={data.data}
        interactive={interactive}
        onChange={
          interactive
            ? (nextCalc) => onUpdateData(item.id, { kind: 'calculator', data: nextCalc })
            : undefined
        }
      />
    );
  }

  // 4.11 MATH FORMULA WIDGET
  if (data.kind === 'formula') {
    return (
      <FormulaWidget
        data={data.data}
        interactive={interactive}
        isLightBoard={isLightBoard}
        onChange={
          interactive
            ? (nextFormula) => onUpdateData(item.id, { kind: 'formula', data: nextFormula })
            : undefined
        }
      />
    );
  }

  // 4.12 TEACHER FACE-CAM BUBBLE
  if (data.kind === 'facecam') {
    return (
      <FaceCamWidget
        data={data.data}
        interactive={interactive}
        onChange={
          interactive
            ? (nextCam) => onUpdateData(item.id, { kind: 'facecam', data: nextCam })
            : undefined
        }
      />
    );
  }

  // 4.13 VECTOR DRAWING OBJECT (auto-converted from finished strokes)
  if (data.kind === 'drawing') {
    return <DrawingWidget data={data.data} />;
  }

  // 5. MULTI-PHASE & CUSTOM COUNTDOWN / STOPWATCH TIMER
  if (data.kind === 'timer') {
    return (
      <TimerWidget
        t={data.data}
        nowMs={nowMs}
        interactive={interactive}
        isLightBoard={isLightBoard}
        onChange={(nextTimer) => onUpdateData(item.id, { kind: 'timer', data: nextTimer })}
      />
    );
  }

  // 6. SOUND LEVEL METER (Flashing VU Equalizer Bars + Over-Threshold Alarm)
  if (data.kind === 'sound') {
    return (
      <SoundMeterWidget
        s={data.data}
        nowMs={nowMs}
        interactive={interactive}
        isLightBoard={isLightBoard}
        soundMeter={stageSoundMeter}
        onChange={(nextSound) => onUpdateData(item.id, { kind: 'sound', data: nextSound })}
      />
    );
  }

  // 7. UNIVERSAL RANDOMIZER (Students / Custom Options / Editable Group Roles)
  if (data.kind === 'randomizer') {
    const r = data.data;
    const remainingStudents = Math.max(0, roster.length - pickedStudentIds.length);
    const activeRoles =
      r.customRoles && r.customRoles.length > 0 ? r.customRoles : DEFAULT_GROUP_ROLES;
    return (
      <UniversalRandomizerWidget
        r={r}
        interactive={interactive}
        isLightBoard={isLightBoard}
        remainingStudents={remainingStudents}
        totalStudents={roster.length}
        onChangeMode={(mode) =>
          onUpdateData(item.id, { kind: 'randomizer', data: { ...r, mode, selectedText: null } })
        }
        onChangeOptions={(customOptions) =>
          onUpdateData(item.id, { kind: 'randomizer', data: { ...r, customOptions } })
        }
        onChangeRoles={(customRoles) =>
          onUpdateData(item.id, { kind: 'randomizer', data: { ...r, customRoles } })
        }
        onSpin={() => {
          if (r.mode === 'students') {
            onSpinStudent?.(item.id);
            return;
          }
          const pool = r.mode === 'roles' ? activeRoles : r.customOptions.filter(Boolean);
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

  // 8. LIVE POLL (Add/Delete options up to 8 + Teacher-only per-option voter drilldown)
  if (data.kind === 'poll') {
    const p = data.data;
    const actId = `poll:${item.id}`;
    const pollRows = activityResponses.filter(
      (r) => r.actId === actId && (r.resetNonce ?? 0) === p.resetNonce,
    );
    return (
      <PollWidget
        p={p}
        pollRows={pollRows}
        attendance={attendance}
        interactive={interactive}
        isLightBoard={isLightBoard}
        onChange={(nextPoll) => onUpdateData(item.id, { kind: 'poll', data: nextPoll })}
        onClear={() => onClearActivityResponses?.(actId)}
        onAwardPoint={onAwardPoint}
      />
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
            <div
              className={`font-display text-sm font-extrabold md:text-base ${
                isLightBoard ? 'text-sky-800' : 'text-cyan-200 drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]'
              }`}
            >
              💬 {cw.prompt}
            </div>
          )}
          {interactive && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  onUpdateData(item.id, {
                    kind: 'comment_wall',
                    data: {
                      ...cw,
                      displayMode: cw.displayMode === 'popup' ? 'wall' : 'popup',
                    },
                  })
                }
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold ${
                  cw.displayMode === 'popup'
                    ? 'bg-indigo-500/30 text-indigo-100 ring-1 ring-indigo-400/50'
                    : 'bg-slate-800 text-slate-300'
                }`}
                title="สลับการแสดงผลเป็นป้อปอัพเด้งบนจอใหญ่"
              >
                <MessageSquare className="h-3 w-3" />
                {cw.displayMode === 'popup' ? 'ป้อปอัพเด้ง' : 'การ์ดปกติ'}
              </button>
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
                {cw.autoApprove ? 'ขึ้นจออัตโนมัติ' : `กรองก่อน (${pendingRows.length})`}
              </button>
            </div>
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
            <div
              className={`flex h-full items-center justify-center text-xs ${
                isLightBoard ? 'text-slate-600' : 'text-slate-400 drop-shadow-[0_1px_3px_rgba(0,0,0,0.65)]'
              }`}
            >
              รอความคิดเห็นจากมือถือนักเรียน...
            </div>
          ) : (
            sortedDisplay.map((c) => (
              <div
                key={c.id}
                className={`rounded-xl border p-2.5 text-xs ${
                  c.pinned
                    ? isLightBoard
                      ? 'border-amber-600/50 bg-amber-100/75 text-slate-900'
                      : 'border-amber-400/50 bg-amber-500/15'
                    : isLightBoard
                      ? 'border-slate-900/15 bg-white/55 text-slate-900'
                      : 'border-white/15 bg-slate-950/35'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`font-bold ${isLightBoard ? 'text-sky-700' : 'text-cyan-300'}`}>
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
                <p
                  className={`mt-1 whitespace-pre-wrap ${
                    isLightBoard ? 'text-slate-900' : 'text-slate-100'
                  }`}
                >
                  {c.text}
                </p>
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
        <div
          className={`flex items-center justify-center gap-1.5 text-xs font-bold ${
            isLightBoard ? 'text-amber-700' : 'text-amber-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]'
          }`}
        >
          <Zap className="h-4 w-4" />
          {b.prompt}
        </div>
        <div className="flex-1 space-y-1.5 overflow-y-auto">
          {liveWinners.length === 0 ? (
            <div
              className={`flex h-full items-center justify-center text-sm ${
                isLightBoard ? 'text-slate-600' : 'text-slate-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]'
              }`}
            >
              {b.isOpen ? 'รอคนกดไฟคนแรก...' : 'ปิดรับกดไฟชั่วคราว'}
            </div>
          ) : (
            liveWinners.slice(0, 5).map((w, idx) => (
              <div
                key={`${w.ts}-${w.no}-${idx}`}
                className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold ${
                  idx === 0
                    ? isLightBoard
                      ? 'border-amber-600/60 bg-amber-100/80 text-amber-950'
                      : 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                    : isLightBoard
                      ? 'border-slate-900/15 bg-white/55 text-slate-900'
                      : 'border-white/15 bg-slate-950/35 text-slate-100'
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

  // 11. 3D ANIMATED DICE
  if (data.kind === 'dice') {
    const d = data.data;
    const sum = d.values.reduce((acc, v) => acc + v, 0);
    const rollDice = (count = d.count) => {
      playPhaseChime('pick');
      onUpdateData(item.id, {
        kind: 'dice',
        data: {
          count,
          values: Array.from({ length: count }, () => Math.floor(Math.random() * 6) + 1),
          rollNonce: d.rollNonce + 1,
        },
      });
    };
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 overflow-hidden text-center">
        <div
          className={`flex shrink-0 items-center gap-1.5 text-xs font-bold ${
            isLightBoard ? 'text-sky-700' : 'text-cyan-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]'
          }`}
        >
          <Dices className="h-4 w-4" />
          ทอยลูกเต๋า 3D (รวม {sum})
        </div>
        <div
          className="flex min-h-0 shrink items-center justify-center overflow-visible"
          style={{
            paddingBlock: 'calc(max(0px, (var(--item-zoom, 1) - 1) * 32px) + 4px)',
          }}
        >
          <div
            className="flex flex-wrap items-center justify-center gap-5"
            style={{
              transform:
                'translate(var(--item-pan-x, 0%), var(--item-pan-y, 0%)) scale(var(--item-zoom, 1))',
              transformOrigin: 'center center',
            }}
          >
            {d.values.map((val, i) => (
              <Dice3DCube
                key={i}
                value={val}
                rollNonce={d.rollNonce}
                index={i}
                onClick={interactive ? () => rollDice() : undefined}
              />
            ))}
          </div>
        </div>
        {interactive && (
          <div className="relative z-20 flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-950/55 px-2 py-1 backdrop-blur-sm">
            {([1, 2, 3] as const).map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() => rollDice(cnt)}
                className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                  d.count === cnt ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                {cnt} ลูก
              </button>
            ))}
            <button
              type="button"
              onClick={() => rollDice()}
              className="rounded-xl bg-cyan-500 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-cyan-400"
            >
              ทอยลูกเต๋า!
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
        <div className="rounded-xl bg-white p-2.5 shadow-md">
          <QRCodeSVG value={joinUrl} size={116} level="M" />
        </div>
        <div
          className={`font-mono text-lg font-extrabold tracking-widest ${
            isLightBoard ? 'text-sky-700' : 'text-cyan-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]'
          }`}
        >
          PIN {pin}
        </div>
        <div className={`text-[11px] ${isLightBoard ? 'text-slate-700' : 'text-slate-300'}`}>
          {data.data.title}
        </div>
      </div>
    );
  }

  return null;
}

function SoundMeterWidget({
  s,
  nowMs,
  interactive,
  isLightBoard = false,
  soundMeter,
  onChange,
}: {
  s: SoundMeterPayload;
  nowMs: number;
  interactive: boolean;
  isLightBoard?: boolean;
  soundMeter?: ReturnType<typeof useStageSoundMeter>;
  onChange: (next: SoundMeterPayload) => void;
}) {
  const localActive = Boolean(soundMeter?.isListening);
  const remoteFresh = Boolean(s.liveMeter && nowMs - s.liveMeter.ts < 3000);
  const isActive = localActive || (!interactive && remoteFresh);

  const db = localActive
    ? soundMeter!.db
    : remoteFresh
      ? s.liveMeter!.db
      : 32;
  const peakDb = localActive
    ? soundMeter!.peakDb
    : remoteFresh
      ? s.liveMeter!.peakDb
      : 32;
  const bars = localActive
    ? soundMeter!.bars
    : remoteFresh
      ? s.liveMeter!.bars
      : Array.from({ length: 16 }, () => 8);

  const isOver = isActive && db >= s.thresholdDb;
  const lastAlertBeepRef = useRef<number>(0);

  useEffect(() => {
    if (!isOver || s.alertSound === false) return;
    // Play audio alert ONLY from Stage TV (or Controller when its local mic is active); skip Student phone preview
    if (!soundMeter || (interactive && !localActive)) return;
    const now = Date.now();
    if (now - lastAlertBeepRef.current >= 3500) {
      lastAlertBeepRef.current = now;
      playSoundAlertBeep();
    }
  }, [isOver, s.alertSound, soundMeter, interactive, localActive, db]);

  return (
    <div
      className={`flex h-full flex-col items-center justify-between gap-2 rounded-xl p-1 text-center transition-colors ${
        isOver ? 'animate-pulse bg-rose-950/60 ring-2 ring-rose-500' : ''
      }`}
    >
      <div
        className={`flex w-full items-center justify-between gap-1 text-[11px] font-bold ${
          isLightBoard ? 'text-sky-700' : 'text-cyan-300'
        }`}
      >
        <span className="truncate">{s.label || 'วัดระดับเสียง'}</span>
        <span className={`shrink-0 font-mono ${isLightBoard ? 'text-slate-700' : 'text-slate-300'}`}>
          เกณฑ์ {s.thresholdDb} dB
        </span>
      </div>

      {/* Real-time 16-Bar VU Equalizer Visualizer + Flashing Over-Threshold Alarm */}
      <div
        className={`relative flex w-full flex-1 flex-col justify-end overflow-hidden rounded-xl border p-2 ${
          isOver
            ? 'border-rose-400/80 bg-rose-950/40'
            : isLightBoard
              ? 'border-slate-900/20 bg-transparent'
              : 'border-white/15 bg-transparent'
        }`}
      >
        {isOver && (
          <div className="mb-1 flex items-center justify-center gap-1 rounded-full bg-rose-500 px-2.5 py-0.5 text-[11px] font-extrabold text-white shadow-lg">
            <AlertTriangle className="h-3.5 w-3.5 animate-bounce" />
            เสียงดังเกิน {s.thresholdDb} dB! กรุณาเบาเสียง
          </div>
        )}

        <div className="flex flex-1 items-end justify-center gap-1 pt-1">
          {bars.map((barPct, idx) => {
            const barDbEstimate = 30 + Math.round((barPct / 100) * 68);
            const barHot = isActive && (isOver || barDbEstimate >= s.thresholdDb);
            const barMid = isActive && !barHot && barDbEstimate >= s.thresholdDb - 10;
            return (
              <div
                key={idx}
                style={{ height: `${isActive ? Math.max(10, barPct) : 10}%` }}
                className={`flex-1 rounded-t-sm transition-all duration-75 ${
                  !isActive
                    ? 'bg-slate-800'
                    : barHot
                      ? 'bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.85)]'
                      : barMid
                        ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.5)]'
                        : 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.45)]'
                }`}
              />
            );
          })}
        </div>

        <div className="mt-1.5 flex items-baseline justify-between text-xs">
          <span
            className={`font-mono text-2xl font-extrabold ${
              !isActive
                ? isLightBoard
                  ? 'text-slate-600'
                  : 'text-slate-400'
                : isOver
                  ? isLightBoard
                    ? 'text-rose-600'
                    : 'text-rose-300'
                  : isLightBoard
                    ? 'text-emerald-700'
                    : 'text-emerald-300'
            }`}
          >
            {isActive ? `${db} dB` : '-- dB'}
          </span>
          <span className={`font-mono text-[10px] ${isLightBoard ? 'text-slate-600' : 'text-slate-400'}`}>
            สูงสุด {isActive ? `${peakDb} dB` : '--'}
          </span>
        </div>
      </div>

      {/* Controls: Mic Button on BOTH Stage & Controller + Teacher Threshold Controls */}
      <div className="w-full space-y-1.5">
        <div className="flex items-center justify-center gap-1.5">
          {soundMeter && (
            <button
              type="button"
              onClick={() =>
                soundMeter.isListening ? soundMeter.stopListening() : void soundMeter.startListening()
              }
              className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                soundMeter.isListening
                  ? 'bg-rose-500/25 text-rose-200 ring-1 ring-rose-400/40'
                  : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
              }`}
            >
              {soundMeter.isListening ? (
                <>
                  <MicOff className="h-3.5 w-3.5" /> ปิดไมค์วัดเสียง
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5" /> เปิดไมค์วัดเสียง
                </>
              )}
            </button>
          )}
          {interactive && (
            <button
              type="button"
              onClick={() => onChange({ ...s, alertSound: s.alertSound === false })}
              title={s.alertSound === false ? 'เปิดเสียงเตือนเมื่อดังเกิน' : 'ปิดเสียงเตือน'}
              className={`rounded-lg border px-2 py-1 text-[11px] font-bold ${
                s.alertSound === false
                  ? 'border-slate-700 bg-slate-950 text-slate-400'
                  : 'border-amber-400/50 bg-amber-500/20 text-amber-200'
              }`}
            >
              {s.alertSound === false ? (
                <VolumeX className="h-3.5 w-3.5" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>

        {soundMeter?.error && (
          <div className="text-[10px] font-semibold text-rose-300">{soundMeter.error}</div>
        )}

        {interactive && (
          <>
            <div className="flex items-center gap-1.5 px-0.5">
              <button
                type="button"
                onClick={() => onChange({ ...s, thresholdDb: Math.max(55, s.thresholdDb - 5) })}
                className="inline-flex items-center rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] font-bold text-slate-200"
              >
                -5
              </button>
              <input
                type="range"
                min={55}
                max={95}
                value={s.thresholdDb}
                onChange={(e) =>
                  onChange({ ...s, thresholdDb: Number.parseInt(e.target.value, 10) })
                }
                className="flex-1 accent-cyan-400"
              />
              <button
                type="button"
                onClick={() => onChange({ ...s, thresholdDb: Math.min(95, s.thresholdDb + 5) })}
                className="inline-flex items-center rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] font-bold text-slate-200"
              >
                +5
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1 text-[10px]">
              {(
                [
                  { id: 'quiet', label: 'เงียบ (62)', db: 62 },
                  { id: 'normal', label: 'ปกติ (75)', db: 75 },
                  { id: 'lively', label: 'คึกคัก (86)', db: 86 },
                ] as Array<{ id: SoundSensitivity; label: string; db: number }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChange({ ...s, sensitivity: opt.id, thresholdDb: opt.db })}
                  className={`rounded-lg py-0.5 font-bold ${
                    s.sensitivity === opt.id
                      ? 'bg-cyan-500 text-slate-950'
                      : 'bg-slate-950 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function TimerWidget({
  t,
  nowMs,
  interactive,
  isLightBoard = false,
  onChange,
}: {
  t: TimerPayload;
  nowMs: number;
  interactive: boolean;
  isLightBoard?: boolean;
  onChange: (next: TimerPayload) => void;
}) {
  const computed = computeTimerDisplay(t, nowMs);
  const mode = t.mode === 'stopwatch' ? 'stopwatch' : 'countdown';
  const defaultSec = t.phases[0]?.durationSec ?? 180;
  const [minsInput, setMinsInput] = useState(() => Math.floor(defaultSec / 60));
  const [secsInput, setSecsInput] = useState(() => defaultSec % 60);
  const [tapShowControls, setTapShowControls] = useState(false);

  useEffect(() => {
    setMinsInput(Math.floor(defaultSec / 60));
    setSecsInput(defaultSec % 60);
  }, [defaultSec, mode]);

  const applyCustomDuration = (nextMode: 'countdown' | 'stopwatch', m: number, s: number) => {
    const safeM = Math.max(0, Math.min(180, Math.trunc(Number.isFinite(m) ? m : 0)));
    const safeS = Math.max(0, Math.min(59, Math.trunc(Number.isFinite(s) ? s : 0)));
    setMinsInput(safeM);
    setSecsInput(safeS);
    const total = safeM * 60 + safeS;
    onChange(
      createCustomTimerPayload(
        nextMode,
        nextMode === 'countdown' ? Math.max(5, total) : total,
        nextMode === 'stopwatch' ? 'จับเวลาเดินหน้า' : 'จับเวลาถอยหลัง',
        t.ttsEnabled,
      ),
    );
  };

  // Requirement 5: When running, ONLY digits + progress bar appear until hover (or tap on tablet)
  if (computed.isRunning) {
    return (
      <div
        data-no-pan="true"
        onClick={() => {
          if (interactive) setTapShowControls((v) => !v);
        }}
        className="group relative flex h-full flex-col items-center justify-center gap-2 text-center"
      >
        <div
          className={`text-[10px] font-bold uppercase tracking-wider transition-opacity duration-150 ${
            isLightBoard ? 'text-sky-700' : 'text-cyan-300'
          } ${tapShowControls ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
        >
          {mode === 'stopwatch' ? 'จับเวลาเดินหน้า' : computed.currentPhase?.label ?? 'จับเวลา'}
        </div>

        <div
          className={`font-mono tabular-nums text-4xl font-extrabold md:text-6xl ${
            isLightBoard
              ? 'text-slate-900 drop-shadow-[0_1px_2px_rgba(255,255,255,0.85)]'
              : 'text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]'
          }`}
        >
          {formatMmSs(computed.remainingSec)}
        </div>

        <div
          className={`h-2.5 w-full overflow-hidden rounded-full border ${
            isLightBoard ? 'border-slate-900/20 bg-slate-900/10' : 'border-white/15 bg-slate-950/35'
          }`}
        >
          <div
            className={`h-full transition-all duration-300 ${
              mode === 'stopwatch' ? 'bg-indigo-400' : 'bg-cyan-400'
            }`}
            style={{ width: `${Math.round(computed.progressRatio * 100)}%` }}
          />
        </div>

        {interactive && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`flex items-center justify-center gap-1.5 transition-opacity duration-150 ${
              tapShowControls
                ? 'opacity-100 pointer-events-auto'
                : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto'
            }`}
          >
            <button
              type="button"
              onClick={() => onChange(pauseTimerPayload(t))}
              className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-3 py-1 text-xs font-bold text-white"
            >
              <Pause className="h-3.5 w-3.5" /> พัก
            </button>
            {mode === 'countdown' && t.phases.length > 1 && (
              <button
                type="button"
                onClick={() => onChange(skipTimerPhasePayload(t))}
                className="rounded-xl border border-slate-700 bg-slate-950 p-1.5 text-slate-200 hover:bg-slate-800"
                title="ข้ามขั้น"
              >
                <SkipForward className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onChange(resetTimerPayload(t))}
              className="rounded-xl border border-slate-700 bg-slate-950 p-1.5 text-slate-200 hover:bg-slate-800"
              title="รีเซ็ต"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col items-center justify-between gap-2 text-center">
      <div className="w-full">
        <div
          className={`truncate text-[11px] font-bold uppercase tracking-wider ${
            isLightBoard ? 'text-sky-700' : 'text-cyan-300'
          }`}
        >
          {computed.isCompleted
            ? 'หมดเวลา!'
            : mode === 'stopwatch'
              ? 'จับเวลาเดินหน้า'
              : computed.currentPhase?.label ?? 'จับเวลาถอยหลัง'}
        </div>
        <div
          className={`font-mono tabular-nums mt-0.5 text-4xl font-extrabold md:text-5xl ${
            isLightBoard
              ? 'text-slate-900 drop-shadow-[0_1px_2px_rgba(255,255,255,0.85)]'
              : 'text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]'
          }`}
        >
          {formatMmSs(computed.remainingSec)}
        </div>
        <div
          className={`mt-1.5 h-2 w-full overflow-hidden rounded-full border ${
            isLightBoard ? 'border-slate-900/20 bg-slate-900/10' : 'border-white/15 bg-slate-950/35'
          }`}
        >
          <div
            className={`h-full transition-all duration-300 ${
              computed.isCompleted
                ? 'bg-emerald-500'
                : mode === 'stopwatch'
                  ? 'bg-indigo-400'
                  : 'bg-cyan-400'
            }`}
            style={{ width: `${Math.round(computed.progressRatio * 100)}%` }}
          />
        </div>
      </div>

      {interactive && (
        <div className="w-full space-y-1.5">
          {/* Countdown vs Stopwatch Mode + Custom Minute/Second Inputs */}
          <div className="grid grid-cols-2 gap-1 text-[10px]">
            <button
              type="button"
              onClick={() => applyCustomDuration('countdown', minsInput, secsInput)}
              className={`rounded-lg py-1 font-bold ${
                mode === 'countdown' ? 'bg-cyan-500 text-slate-950' : 'bg-slate-950 text-slate-300'
              }`}
            >
              นับถอยหลัง
            </button>
            <button
              type="button"
              onClick={() => applyCustomDuration('stopwatch', minsInput, secsInput)}
              className={`rounded-lg py-1 font-bold ${
                mode === 'stopwatch' ? 'bg-indigo-500 text-white' : 'bg-slate-950 text-slate-300'
              }`}
            >
              นับเดินหน้า
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-1 text-[11px]">
            <input
              type="number"
              min={0}
              max={180}
              value={minsInput}
              onChange={(e) =>
                applyCustomDuration(mode, Number.parseInt(e.target.value || '0', 10), secsInput)
              }
              className="w-12 rounded-lg bg-slate-950 px-1.5 py-0.5 text-center font-mono text-white outline-none"
              title="นาที"
            />
            <span className="text-slate-400">น.</span>
            <input
              type="number"
              min={0}
              max={59}
              value={secsInput}
              onChange={(e) =>
                applyCustomDuration(mode, minsInput, Number.parseInt(e.target.value || '0', 10))
              }
              className="w-12 rounded-lg bg-slate-950 px-1.5 py-0.5 text-center font-mono text-white outline-none"
              title="วินาที"
            />
            <span className="text-slate-400">วิ</span>
            {[1, 3, 5, 10].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => applyCustomDuration('countdown', m, 0)}
                className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-cyan-200 hover:bg-slate-700"
              >
                {m}น
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() => onChange(startTimerPayload(t))}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-500"
            >
              <Play className="h-3.5 w-3.5" /> เริ่ม
            </button>
            <button
              type="button"
              onClick={() => onChange(resetTimerPayload(t))}
              className="rounded-xl border border-slate-700 bg-slate-950 p-1.5 text-slate-200 hover:bg-slate-800"
              title="รีเซ็ต"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <select
              value=""
              onChange={(e) => {
                const preset = TIMER_PRESETS.find((pr) => pr.id === e.target.value);
                if (preset) {
                  onChange(createInitialTimerPayload(preset, t.ttsEnabled));
                }
              }}
              className="rounded-xl border border-slate-700 bg-slate-950 px-2 py-1 text-[10px] text-slate-200"
            >
              <option value="" disabled>
                Preset...
              </option>
              {TIMER_PRESETS.map((pr) => (
                <option key={pr.id} value={pr.id}>
                  {pr.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
    </div>
  );
}

function PollWidget({
  p,
  pollRows,
  attendance,
  interactive,
  isLightBoard = false,
  onChange,
  onClear,
  onAwardPoint,
}: {
  p: PollData;
  pollRows: ResponseDoc[];
  attendance: AttendanceDoc[];
  interactive: boolean;
  isLightBoard?: boolean;
  onChange: (next: PollData) => void;
  onClear: () => void;
  onAwardPoint?: (sid: string, delta: number) => void;
}) {
  const [expandedOptId, setExpandedOptId] = useState<string | null>(null);
  const attMap = useMemo(() => new Map(attendance.map((a) => [a.sid, a])), [attendance]);

  const liveCounts: Record<string, number> = {};
  const votersByOpt: Record<string, AttendanceDoc[]> = {};
  for (const opt of p.options) {
    liveCounts[opt.id] = 0;
    votersByOpt[opt.id] = [];
  }
  for (const r of pollRows) {
    if (liveCounts[r.answer] !== undefined) {
      liveCounts[r.answer] += 1;
      const stu = attMap.get(r.sid);
      if (stu) votersByOpt[r.answer].push(stu);
    }
  }
  // Stage (`interactive === false`) receives `activityResponses = []`, so read synced aggregate counts/total
  const counts: Record<string, number> = interactive ? liveCounts : p.counts ?? {};
  const totalVotes = interactive ? pollRows.length : p.total ?? 0;

  return (
    <div className="flex h-full flex-col justify-between gap-2">
      <div className="space-y-1">
        {interactive ? (
          <input
            type="text"
            value={p.question}
            onChange={(e) => onChange({ ...p, question: e.target.value })}
            className="w-full rounded-lg bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-white outline-none focus:ring-1 focus:ring-cyan-400"
          />
        ) : (
          <div
            className={`font-display text-base font-extrabold md:text-lg ${
              isLightBoard
                ? 'text-slate-900 drop-shadow-[0_1px_2px_rgba(255,255,255,0.85)]'
                : 'text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]'
            }`}
          >
            {p.question}
          </div>
        )}
        <div
          className={`flex items-center justify-between text-[11px] font-semibold ${
            isLightBoard ? 'text-sky-700' : 'text-cyan-300'
          }`}
        >
          <span>ผู้ตอบโหวตทั้งหมด {totalVotes} คน</span>
          {interactive && (
            <span className={`text-[10px] ${isLightBoard ? 'text-slate-600' : 'text-slate-400'}`}>
              คลิกตัวเลขผลเพื่อดูรายชื่อ
            </span>
          )}
        </div>
      </div>

      <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
        {p.options.map((opt) => {
          const c = counts[opt.id] ?? 0;
          const pct = totalVotes > 0 ? Math.round((c / totalVotes) * 100) : 0;
          const isCorrect = p.correctOptionId === opt.id;
          const voters = votersByOpt[opt.id] ?? [];
          const isExpanded = interactive && expandedOptId === opt.id;
          return (
            <div key={opt.id} className="space-y-1">
              <div className="flex items-center justify-between gap-1 text-xs">
                {interactive ? (
                  <div className="flex flex-1 items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onChange({ ...p, correctOptionId: isCorrect ? null : opt.id })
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
                        onChange({
                          ...p,
                          options: p.options.map((o) =>
                            o.id === opt.id ? { ...o, label: e.target.value } : o,
                          ),
                        })
                      }
                      className="min-w-0 flex-1 rounded bg-slate-950 px-2 py-0.5 text-[11px] text-white outline-none"
                    />
                    {p.options.length > 2 && (
                      <button
                        type="button"
                        onClick={() =>
                          onChange({
                            ...p,
                            options: p.options.filter((o) => o.id !== opt.id),
                            correctOptionId: p.correctOptionId === opt.id ? null : p.correctOptionId,
                          })
                        }
                        title="ลบตัวเลือกนี้"
                        className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ) : (
                  <span
                    className={`font-semibold ${
                      p.showResults && isCorrect
                        ? isLightBoard
                          ? 'text-emerald-700 font-bold'
                          : 'text-emerald-300'
                        : isLightBoard
                          ? 'text-slate-900'
                          : 'text-slate-100'
                    }`}
                  >
                    {opt.id}. {opt.label} {p.showResults && isCorrect ? '✓' : ''}
                  </span>
                )}
                {(p.showResults || interactive) &&
                  (interactive ? (
                    <button
                      type="button"
                      onClick={() => setExpandedOptId(isExpanded ? null : opt.id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded bg-slate-950 px-1.5 py-0.5 font-mono text-[11px] font-bold text-cyan-200 hover:bg-slate-800"
                      title="คลิกเพื่อดูรายชื่อนักเรียนที่เลือกข้อนี้"
                    >
                      <Users className="h-3 w-3" />
                      {c} ({pct}%)
                    </button>
                  ) : (
                    <span
                      className={`font-mono text-[11px] font-bold ${
                        isLightBoard ? 'text-sky-700' : 'text-cyan-200'
                      }`}
                    >
                      {c} ({pct}%)
                    </span>
                  ))}
              </div>
              {(p.showResults || interactive) && (
                <div
                  className={`h-2 w-full overflow-hidden rounded-full border ${
                    isLightBoard
                      ? 'border-slate-900/20 bg-slate-900/10'
                      : 'border-white/15 bg-slate-950/30'
                  }`}
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      (interactive || p.showResults) && isCorrect ? 'bg-emerald-400' : 'bg-cyan-400'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )}
              {isExpanded && (
                <div className="rounded-lg border border-slate-800 bg-slate-950/90 p-1.5 text-[10px] text-slate-200">
                  {voters.length === 0 ? (
                    <span className="text-slate-500">ยังไม่มีนักเรียนเลือกตัวเลือกนี้</span>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {voters.map((v) => (
                        <span
                          key={v.sid}
                          className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-semibold text-cyan-200"
                        >
                          #{v.no} {v.nickname}
                        </span>
                      ))}
                    </div>
                  )}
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
              onClick={() => onChange({ ...p, showResults: !p.showResults })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-semibold text-slate-200"
            >
              {p.showResults ? 'ซ่อนผล/เฉลย' : 'แสดงผล/เฉลย'}
            </button>
            {p.options.length < 8 && (
              <button
                type="button"
                onClick={() => {
                  const usedIds = new Set(p.options.map((o) => o.id));
                  const nextChar =
                    ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].find((ch) => !usedIds.has(ch)) ??
                    String(p.options.length + 1);
                  onChange({
                    ...p,
                    options: [...p.options, { id: nextChar, label: `ตัวเลือก ${nextChar}` }],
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
                onClear();
                onChange({ ...p, resetNonce: p.resetNonce + 1 });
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

function UniversalRandomizerWidget({
  r,
  interactive,
  isLightBoard = false,
  remainingStudents,
  totalStudents,
  onChangeMode,
  onChangeOptions,
  onChangeRoles,
  onSpin,
  onReset,
}: {
  r: Extract<CanvasItemData, { kind: 'randomizer' }>['data'];
  interactive: boolean;
  isLightBoard?: boolean;
  remainingStudents: number;
  totalStudents: number;
  onChangeMode: (mode: 'students' | 'options' | 'roles') => void;
  onChangeOptions: (opts: string[]) => void;
  onChangeRoles: (roles: string[]) => void;
  onSpin: () => void;
  onReset: () => void;
}) {
  const [optionsDraft, setOptionsDraft] = useState(() => r.customOptions.join(', '));
  const [newRoleText, setNewRoleText] = useState('');
  const [spinning, setSpinning] = useState(false);
  const lastNonce = useRef(r.spinNonce);
  const activeRoles =
    r.customRoles && r.customRoles.length > 0 ? r.customRoles : DEFAULT_GROUP_ROLES;

  const syncedOptionsText = r.customOptions.join(', ');
  useEffect(() => {
    setOptionsDraft(syncedOptionsText);
  }, [syncedOptionsText]);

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
      <div
        className={`flex items-center justify-center gap-1.5 text-[11px] font-bold ${
          isLightBoard ? 'text-indigo-700' : 'text-indigo-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]'
        }`}
      >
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

      <div
        className={`flex flex-1 flex-col items-center justify-center rounded-xl border bg-transparent p-3 ${
          isLightBoard ? 'border-slate-900/20' : 'border-white/15'
        }`}
      >
        {spinning ? (
          <div
            className={`animate-spin-slot font-display text-2xl font-extrabold ${
              isLightBoard
                ? 'text-sky-700 drop-shadow-[0_1px_2px_rgba(255,255,255,0.85)]'
                : 'text-cyan-300 drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]'
            }`}
          >
            กำลังสุ่ม...
          </div>
        ) : r.selectedText ? (
          <div key={r.spinNonce} className="animate-spotlight">
            {r.selectedSubtext && (
              <div
                className={`font-mono text-xs font-bold ${
                  isLightBoard ? 'text-sky-700' : 'text-cyan-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]'
                }`}
              >
                {r.selectedSubtext}
              </div>
            )}
            <div
              className={`font-display mt-0.5 text-2xl font-extrabold md:text-3xl ${
                isLightBoard
                  ? 'text-slate-900 drop-shadow-[0_1px_2px_rgba(255,255,255,0.85)]'
                  : 'text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]'
              }`}
            >
              {r.selectedText}
            </div>
          </div>
        ) : (
          <div
            className={`text-xs ${
              isLightBoard ? 'text-slate-600' : 'text-slate-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]'
            }`}
          >
            กดปุ่มสุ่มเพื่อเลือก
          </div>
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

      {interactive && r.mode === 'roles' && (
        <div className="space-y-1.5 text-left">
          <div className="flex max-h-20 flex-wrap gap-1 overflow-y-auto">
            {activeRoles.map((role, idx) => (
              <span
                key={`${role}-${idx}`}
                className="inline-flex items-center gap-1 rounded-md border border-indigo-400/30 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-100"
              >
                {role}
                {activeRoles.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onChangeRoles(activeRoles.filter((_, i) => i !== idx))}
                    className="text-indigo-300 hover:text-rose-300"
                    title="ลบบทบาท"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}
              </span>
            ))}
          </div>
          <div className="flex gap-1">
            <input
              type="text"
              value={newRoleText}
              onChange={(e) => setNewRoleText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newRoleText.trim() && activeRoles.length < 50) {
                  e.preventDefault();
                  onChangeRoles([...activeRoles, newRoleText.trim().slice(0, 60)]);
                  setNewRoleText('');
                }
              }}
              placeholder="เพิ่มบทบาทใหม่..."
              className="min-w-0 flex-1 rounded-lg bg-slate-950 px-2 py-1 text-[11px] text-white outline-none"
            />
            <button
              type="button"
              disabled={activeRoles.length >= 50}
              onClick={() => {
                if (!newRoleText.trim() || activeRoles.length >= 50) return;
                onChangeRoles([...activeRoles, newRoleText.trim().slice(0, 60)]);
                setNewRoleText('');
              }}
              className="rounded-lg bg-indigo-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-indigo-500"
              title="เพิ่มบทบาท"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
        </div>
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
