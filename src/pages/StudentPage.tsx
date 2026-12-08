import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  EyeOff,
  Hand,
  Heart,
  HelpCircle,
  Lock,
  LogOut,
  MessageSquare,
  PenTool,
  Send,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Timer,
  Vote,
  Zap,
} from 'lucide-react';
import { BrandFooter } from '../components/BrandFooter';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { StudentCoBoardPad } from '../components/StudentCoBoardPad';
import { StudentMiniBoardPad } from '../components/StudentMiniBoardPad';
import { StudentPresenterDeck } from '../components/StudentPresenterDeck';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { extractActiveStudentActivities, hashStudentPresenter, STICKY_NOTE_COLORS } from '../lib/canvasHelpers';
import { createTimeoutRegistry, shouldTickStudentClock } from '../lib/clockGate';
import { isSafeExternalResourceUrl } from '../lib/mediaParser';
import { computeTimerDisplay, formatMmSs } from '../lib/timerEngine';
import { exportBoardPageToPng } from '../lib/whiteboardEngine';
import { createStudentSync } from '../services/sync';
import type { SessionDoc, StickyNoteColor, TrafficLightVote } from '../types';

const STUDENT_IDENTITY_KEY = 'gorclass_student_identity_v1';

interface StoredStudentSession {
  pin: string;
  sid: string;
  no: string;
  nickname: string;
}

function getOrCreateStudentId(): string {
  const existing = window.sessionStorage.getItem('gorclass_student_sid_v1');
  if (existing) return existing;
  const generated = `stu-${Math.random().toString(36).slice(2, 10)}`;
  window.sessionStorage.setItem('gorclass_student_sid_v1', generated);
  return generated;
}

function loadStoredStudent(): StoredStudentSession | null {
  try {
    const raw = window.sessionStorage.getItem(STUDENT_IDENTITY_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredStudentSession;
  } catch {
    return null;
  }
}

export function StudentPage() {
  const { pin: routePin } = useParams<{ pin: string }>();
  const [searchParams] = useSearchParams();
  const queryPin = searchParams.get('pin') ?? routePin ?? '';

  const sync = useMemo(() => createStudentSync(), []);
  const stored = useMemo(() => loadStoredStudent(), []);

  const [pinInput, setPinInput] = useState(() =>
    (queryPin || stored?.pin || '').replace(/\D/g, '').slice(0, 4),
  );
  const [noInput, setNoInput] = useState(() => stored?.no ?? '');
  const [nicknameInput, setNicknameInput] = useState(() => stored?.nickname ?? '');

  const [joined, setJoined] = useState<StoredStudentSession | null>(() => {
    if (stored && (!queryPin || stored.pin === queryPin)) return stored;
    return null;
  });
  const [session, setSession] = useState<SessionDoc | null>(null);
  const [selectedVote, setSelectedVote] = useState<TrafficLightVote | null>(null);
  const [handRaised, setHandRaised] = useState(false);
  const [pollChoices, setPollChoices] = useState<Record<string, string>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentSent, setCommentSent] = useState<Record<string, boolean>>({});
  const [buzzedNonces, setBuzzedNonces] = useState<Record<string, number>>({});
  const [stickyTextDraft, setStickyTextDraft] = useState('');
  const [stickyColor, setStickyColor] = useState<StickyNoteColor>('yellow');
  const [stickyAnon, setStickyAnon] = useState(true);
  const [stickySentMsg, setStickySentMsg] = useState(false);
  const [stickyCooldownUntil, setStickyCooldownUntil] = useState(0);
  const [dotVotesByKey, setDotVotesByKey] = useState<Record<string, string[]>>({});
  const [activityFeedback, setActivityFeedback] = useState<string | null>(null);
  const [showMiniBoard, setShowMiniBoard] = useState(false);
  const [miniBoardSent, setMiniBoardSent] = useState(false);
  const [privateQuestion, setPrivateQuestion] = useState('');
  const [privateQuestionSending, setPrivateQuestionSending] = useState(false);
  const [privateQuestionSent, setPrivateQuestionSent] = useState(false);
  const [exitTicketDraft, setExitTicketDraft] = useState('');
  const [exitTicketSentChoice, setExitTicketSentChoice] = useState<Record<number, string>>({});
  const [joinError, setJoinError] = useState<string | null>(null);
  const [isJoining, setIsJoining] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const lastNonceRef = useRef<number>(0);
  const timedFlagsRef = useRef(createTimeoutRegistry());

  useEffect(() => () => timedFlagsRef.current.clearAll(), []);

  useEffect(() => {
    if (!joined) {
      setDotVotesByKey({});
      return;
    }
    try {
      const raw = window.sessionStorage.getItem(`gorclass_dotvotes_v1_${joined.pin}_${joined.sid}`);
      if (!raw) {
        setDotVotesByKey({});
        return;
      }
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        setDotVotesByKey(parsed as Record<string, string[]>);
      }
    } catch {
      setDotVotesByKey({});
    }
  }, [joined?.pin, joined?.sid]);

  const sendBeat = useCallback(async () => {
    if (!joined) return;
    await sync.sendStudentHeartbeat(joined.pin, joined.sid);
  }, [sync, joined]);

  const { isOnline, syncState, syncMode } = useNetworkStatus(
    sendBeat,
    joined ? `${joined.pin}:${joined.sid}` : null,
  );

  // Re-sync attendance silently if resuming from sessionStorage
  useEffect(() => {
    if (!joined) return;
    const unsub = sync.subscribeSession(joined.pin, (next) => {
      setSession(next);
      if (next && next.stage.trafficResetNonce !== lastNonceRef.current) {
        lastNonceRef.current = next.stage.trafficResetNonce;
        setSelectedVote(null);
      }
    });
    return () => unsub();
  }, [sync, joined]);

  const isPresenterOrCoBoardVisible = useMemo(() => {
    if (!joined || session?.stage.payload.kind !== 'canvas') return false;
    const board = session.stage.payload.data;
    const myHash = hashStudentPresenter(joined.pin, joined.sid);
    if (board.presenter?.presenterHash === myHash) return true;
    const co = board.coBoard;
    if (!co || co.mode === 'view_only') return false;
    return co.mode === 'all' || (co.mode === 'selected' && co.allowedHashes.includes(myHash));
  }, [joined, session]);

  const needsClockTick = shouldTickStudentClock({
    joined: Boolean(joined),
    session,
    isPresenterOrCoBoardVisible,
    stickyCooldownUntil,
    nowMs,
  });

  useEffect(() => {
    if (!needsClockTick) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [needsClockTick]);

  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    const cleanPin = pinInput.replace(/\D/g, '').slice(0, 4);
    const cleanNo = noInput.trim();
    const cleanNickname = nicknameInput.trim();

    if (cleanPin.length !== 4) {
      setJoinError('กรุณากรอกรหัส PIN 4 หลักให้ครบ');
      return;
    }
    if (!cleanNo || !cleanNickname) {
      setJoinError('กรุณากรอกเลขที่และชื่อเล่น');
      return;
    }

    setIsJoining(true);
    try {
      const sid = getOrCreateStudentId();
      const { session: joinedSession, attendance } = await sync.joinSession(cleanPin, {
        sid,
        no: cleanNo,
        nickname: cleanNickname,
      });
      const saved: StoredStudentSession = {
        pin: cleanPin,
        sid: attendance.sid,
        no: attendance.no,
        nickname: attendance.nickname,
      };
      window.sessionStorage.setItem(STUDENT_IDENTITY_KEY, JSON.stringify(saved));
      lastNonceRef.current = joinedSession.stage.trafficResetNonce;
      setSession(joinedSession);
      setJoined(saved);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('ไม่พบ') || msg.includes('ปิด') || msg.includes('กรุณา')) {
        setJoinError(msg);
      } else {
        setJoinError('ไม่สามารถเข้าห้องได้ กรุณาตรวจสอบรหัส PIN 4 หลักแล้วลองใหม่');
      }
    } finally {
      setIsJoining(false);
    }
  };

  const handleLeave = () => {
    window.sessionStorage.removeItem(STUDENT_IDENTITY_KEY);
    setJoined(null);
    setSession(null);
    setSelectedVote(null);
  };

  const handleVoteTrafficLight = async (vote: TrafficLightVote) => {
    if (!joined || !session || session.isLocked) return;
    setSelectedVote(vote);
    try {
      await sync.submitTrafficLight(
        joined.pin,
        joined.sid,
        vote,
        session.stage.trafficResetNonce,
      );
    } catch {
      setJoinError('ไม่สามารถส่งสัญญาณได้ (ครูล็อกคำตอบหรือหมดเวลาแล้ว)');
    }
  };

  const handleToggleHandRaise = async () => {
    if (!joined || !session) return;
    const next = !handRaised;
    setHandRaised(next);
    try {
      if (next) {
        await sync.submitActivityResponse(joined.pin, 'hand_raise', joined.sid, 'raised');
      } else {
        await sync.clearActivityResponse(joined.pin, 'hand_raise', joined.sid);
      }
    } catch {
      setHandRaised(!next);
      setActivityFeedback('ไม่สามารถส่งสัญญาณยกมือได้ในขณะนี้');
      timedFlagsRef.current.schedule('activityFeedback', () => setActivityFeedback(null), 2200);
    }
  };

  const handleSubmitMiniBoard = async (dataUrl: string) => {
    if (!joined || !session) return;
    await sync.submitActivityResponse(joined.pin, 'mini_board', joined.sid, dataUrl);
    setMiniBoardSent(true);
    timedFlagsRef.current.schedule('miniBoardSent', () => setMiniBoardSent(false), 2600);
  };

  const handleSubmitPrivateQuestion = async (e: FormEvent) => {
    e.preventDefault();
    if (!joined || !session) return;
    const trimmed = privateQuestion.trim();
    if (!trimmed) return;
    setPrivateQuestionSending(true);
    try {
      await sync.submitActivityResponse(joined.pin, 'private_qa', joined.sid, trimmed);
      setPrivateQuestion('');
      setPrivateQuestionSent(true);
      timedFlagsRef.current.schedule('privateQuestionSent', () => setPrivateQuestionSent(false), 2600);
    } catch {
      setActivityFeedback('ไม่สามารถส่งคำถามถึงครูได้ในขณะนี้');
      timedFlagsRef.current.schedule('activityFeedback', () => setActivityFeedback(null), 2200);
    } finally {
      setPrivateQuestionSending(false);
    }
  };

  const handleSubmitPoll = async (itemId: string, optionId: string, resetNonce: number) => {
    if (!joined || !session || session.isLocked) return;
    setPollChoices((prev) => ({ ...prev, [itemId]: optionId }));
    try {
      await sync.submitActivityResponse(joined.pin, `poll:${itemId}`, joined.sid, optionId, resetNonce);
    } catch {
      setActivityFeedback('ส่งคำตอบโหวตไม่สำเร็จ (ครูล็อกคำตอบแล้ว)');
      timedFlagsRef.current.schedule('activityFeedback', () => setActivityFeedback(null), 2200);
    }
  };

  const handleSubmitComment = async (itemId: string, resetNonce: number) => {
    if (!joined || !session || session.isLocked) return;
    const text = (commentDrafts[itemId] ?? '').trim().slice(0, 200);
    if (!text) return;
    try {
      await sync.submitActivityResponse(joined.pin, `comment:${itemId}`, joined.sid, text, resetNonce);
      setCommentDrafts((prev) => ({ ...prev, [itemId]: '' }));
      setCommentSent((prev) => ({ ...prev, [itemId]: true }));
      timedFlagsRef.current.schedule(
        `commentSent:${itemId}`,
        () => setCommentSent((prev) => ({ ...prev, [itemId]: false })),
        2500,
      );
    } catch {
      setActivityFeedback('ส่งความคิดเห็นไม่สำเร็จ (ครูล็อกคำตอบแล้ว)');
      timedFlagsRef.current.schedule('activityFeedback', () => setActivityFeedback(null), 2200);
    }
  };

  const handleBuzz = async (itemId: string, resetNonce: number) => {
    if (!joined || !session || session.isLocked) return;
    setBuzzedNonces((prev) => ({ ...prev, [itemId]: resetNonce }));
    try {
      await sync.submitActivityResponse(joined.pin, `buzzer:${itemId}`, joined.sid, 'buzz', resetNonce);
    } catch {
      setActivityFeedback('กดไฟไม่สำเร็จ (ครูปิดรับคำตอบแล้ว)');
      timedFlagsRef.current.schedule('activityFeedback', () => setActivityFeedback(null), 2200);
    }
  };

  const handleSubmitSticky = async (pageId: string, submitResetNonce: number) => {
    if (!joined || !session || session.isLocked) return;
    if (Date.now() < stickyCooldownUntil) return;
    const text = stickyTextDraft.trim().slice(0, 160);
    if (!text) return;
    const now = Date.now();
    setNowMs(now);
    setStickyCooldownUntil(now + 2500);
    try {
      await sync.submitActivityResponse(
        joined.pin,
        `sticky:${pageId.slice(0, 48)}`,
        joined.sid,
        JSON.stringify({
          n: Date.now(),
          c: stickyColor,
          t: text,
          anon: stickyAnon,
        }),
        submitResetNonce,
      );
      setStickyTextDraft('');
      setStickySentMsg(true);
      timedFlagsRef.current.schedule('stickySentMsg', () => setStickySentMsg(false), 2200);
    } catch {
      setStickyCooldownUntil(0);
      setActivityFeedback('ส่งโพสต์อิทไม่สำเร็จ (ครูยังไม่เปิดรับโน้ตหรือล็อกกระดานแล้ว)');
      timedFlagsRef.current.schedule('activityFeedback', () => setActivityFeedback(null), 2200);
    }
  };

  const persistDotVotes = (pinVal: string, sidVal: string, map: Record<string, string[]>) => {
    try {
      window.sessionStorage.setItem(`gorclass_dotvotes_v1_${pinVal}_${sidVal}`, JSON.stringify(map));
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleToggleDotVote = async (
    pageId: string,
    voteResetNonce: number,
    stickyId: string,
    maxVotes: number,
    validStickyIds: Set<string>,
  ) => {
    if (!joined || !session || session.isLocked) return;
    const voteKey = `${pageId}:${voteResetNonce}`;
    const prev = (dotVotesByKey[voteKey] ?? []).filter((id) => validStickyIds.has(id));
    let next: string[];
    if (prev.includes(stickyId)) {
      next = prev.filter((id) => id !== stickyId);
    } else {
      if (prev.length >= maxVotes) {
        setActivityFeedback(`ใช้สิทธิ์โหวตครบ ${maxVotes} เสียงแล้ว (กดใบเดิมซ้ำเพื่อยกเลิก)`);
        timedFlagsRef.current.schedule('activityFeedback', () => setActivityFeedback(null), 2200);
        return;
      }
      next = [...prev, stickyId];
    }
    setDotVotesByKey((old) => {
      const updated = { ...old, [voteKey]: next };
      persistDotVotes(joined.pin, joined.sid, updated);
      return updated;
    });
    try {
      await sync.submitActivityResponse(
        joined.pin,
        `dotvote:${pageId.slice(0, 48)}`,
        joined.sid,
        JSON.stringify(next),
        voteResetNonce,
      );
    } catch {
      setDotVotesByKey((old) => {
        const reverted = { ...old, [voteKey]: prev };
        persistDotVotes(joined.pin, joined.sid, reverted);
        return reverted;
      });
      setActivityFeedback('โหวตไม่สำเร็จ (ครูปิดโหวตหรือล็อกกระดานแล้ว)');
      timedFlagsRef.current.schedule('activityFeedback', () => setActivityFeedback(null), 2200);
    }
  };

  // Step 1: Zero-Friction Join Card
  if (!joined) {
    return (
      <div className="min-h-screen bg-paper text-ink flex flex-col justify-between p-5">
        <header className="mx-auto flex w-full max-w-md items-center justify-between py-2">
          <Link to="/" className="flex items-center gap-2 text-sm font-bold text-ink">
            <Sparkles className="h-4 w-4 text-coral" />
            GorClass AI
          </Link>
          <ConnectionBadge syncState={syncState} syncMode={syncMode} isOnline={isOnline} />
        </header>

        <main className="mx-auto my-auto w-full max-w-md">
          <div className="rounded-3xl border border-line bg-white p-7 shadow-sm">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-mint/50 bg-mint-soft px-3 py-1 text-xs font-bold text-ink">
              <ShieldCheck className="h-3.5 w-3.5 text-ink" />
              PDPA Safe • ไม่ต้องล็อกอิน
            </div>

            <h1 className="font-display mt-4 text-2xl font-extrabold text-ink">
              เช็กชื่อเข้าห้องเรียน
            </h1>
            <p className="mt-1 text-sm text-muted">
              กรอกรหัส PIN 4 หลัก เลขที่ และชื่อเล่น ระบบเช็กชื่อให้อัตโนมัติทันที
            </p>

            {joinError && (
              <div className="mt-4 rounded-xl border border-coral/60 bg-coral-soft p-3 text-xs font-semibold text-ink">
                {joinError}
              </div>
            )}

            <form onSubmit={(e) => void handleJoin(e)} className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-ink">
                  รหัสห้อง (PIN 4 หลัก)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="เช่น 4829"
                  className="min-h-[56px] w-full rounded-2xl border border-line bg-paper py-3.5 text-center font-mono text-3xl font-extrabold tracking-[0.35em] text-ink outline-none focus:border-ink"
                />
              </div>

              <div className="grid grid-cols-[0.8fr_1.4fr] gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-ink">
                    เลขที่
                  </label>
                  <input
                    type="text"
                    maxLength={10}
                    value={noInput}
                    onChange={(e) => setNoInput(e.target.value)}
                    placeholder="เช่น 7"
                    className="min-h-[48px] w-full rounded-xl border border-line bg-paper px-3.5 py-3 text-sm font-bold text-ink outline-none focus:border-ink"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-ink">
                    ชื่อเล่น
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={nicknameInput}
                    onChange={(e) => setNicknameInput(e.target.value)}
                    placeholder="เช่น น้องต้น"
                    className="min-h-[48px] w-full rounded-xl border border-line bg-paper px-3.5 py-3 text-sm font-bold text-ink outline-none focus:border-ink"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isJoining}
                className="min-h-[56px] w-full rounded-2xl bg-ink py-3.5 text-base font-extrabold text-paper shadow-sm transition hover:bg-ink/90 disabled:opacity-50"
              >
                {isJoining ? 'กำลังเช็กชื่อเข้าห้อง...' : 'เข้าห้องเรียน & เช็กชื่ออัตโนมัติ'}
              </button>
            </form>

            <p className="mt-4 text-center text-[11px] text-muted">
              ข้อมูลชื่อเล่นและเลขที่จะถูกลบอัตโนมัติเมื่อจบคาบเรียนตามมาตรฐาน PDPA
            </p>
          </div>
        </main>

        <BrandFooter compact />
      </div>
    );
  }

  const isBlackout = session?.stage.isBlackout ?? false;
  const isLocked = session?.isLocked ?? false;
  const computedTimer =
    session?.stage.payload.kind === 'timer'
      ? computeTimerDisplay(session.stage.payload.data, nowMs)
      : null;

  // Step 2: Student Classroom Companion
  return (
    <div className="relative min-h-screen bg-paper text-ink flex flex-col justify-between">
      {/* Blackout Overlay */}
      {isBlackout && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-ink p-6 text-center text-paper">
          <div className="rounded-full border border-paper/25 bg-paper/10 px-4 py-1 text-xs text-paper/80">
            ครูกำลังพักหน้าจอ
          </div>
          <h1 className="font-display mt-5 text-4xl font-extrabold text-paper">
            {session?.stage.blackoutMessage || 'วางปากกา มองครู'}
          </h1>
          <p className="mt-3 text-sm text-paper/75">ฟังคำอธิบายจากคุณครูสักครู่นะครับ</p>
        </div>
      )}

      {/* Header */}
      <header className="border-b border-line bg-white/95 px-4 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-xl flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-ink px-2.5 py-0.5 font-mono text-xs font-bold text-paper">
                PIN {joined.pin}
              </span>
              <span className="font-display text-sm font-bold text-ink">
                เลขที่ {joined.no} • {joined.nickname}
              </span>
            </div>
            <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-ink">
              <CheckCircle2 className="h-3.5 w-3.5 text-mint" />
              เช็กชื่ออัตโนมัติแล้ว
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ConnectionBadge syncState={syncState} syncMode={syncMode} isOnline={isOnline} />
            <button
              type="button"
              onClick={handleLeave}
              aria-label="ออกจากห้องเรียน"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-paper p-2 text-ink hover:bg-line/50"
              title="ออกจากห้องเรียน"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 p-4 py-5">
        {/* Lock Banner */}
        {isLocked && (
          <div className="flex items-center gap-3 rounded-2xl border border-sun bg-sun-soft px-4 py-3.5 text-sm font-bold text-ink">
            <Lock className="h-5 w-5 shrink-0 text-ink" />
            ครูล็อกคำตอบชั่วคราวแล้ว — รอครูปลดล็อกเพื่อส่งสัญญาณรอบถัดไป
          </div>
        )}

        {activityFeedback && (
          <div className="rounded-2xl border border-coral bg-coral-soft px-4 py-2.5 text-xs font-bold text-ink">
            {activityFeedback}
          </div>
        )}

        {/* Active Exit Ticket / Quiz Card */}
        {session?.stage.payload.kind === 'canvas' &&
          session.stage.payload.data.exitTicket?.active && (() => {
            const et = session.stage.payload.data.exitTicket!;
            const submitted = exitTicketSentChoice[et.nonce];
            return (
              <section className="rounded-3xl border-2 border-coral bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-coral-soft px-3 py-1 text-[11px] font-extrabold text-ink">
                    {et.title}
                  </span>
                  {submitted !== undefined && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-mint-soft px-2.5 py-0.5 text-[11px] font-bold text-ink">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      ส่งคำตอบแล้ว
                    </span>
                  )}
                </div>
                <h2 className="font-display mt-3 text-base font-extrabold text-ink">
                  {et.question}
                </h2>
                {et.options.length > 0 ? (
                  <div className="mt-3 grid gap-2">
                    {et.options.map((opt, idx) => {
                      const isPicked = submitted === String(idx);
                      const isCorrect = et.isRevealed && et.correctIndex === idx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={isLocked}
                          onClick={async () => {
                            if (!joined || isLocked) return;
                            try {
                              await sync.submitActivityResponse(
                                joined.pin,
                                'exit_ticket',
                                joined.sid,
                                String(idx),
                                et.nonce,
                              );
                              setExitTicketSentChoice((prev) => ({
                                ...prev,
                                [et.nonce]: String(idx),
                              }));
                            } catch {
                              setActivityFeedback('ส่งคำตอบ Exit Ticket ไม่สำเร็จ');
                              timedFlagsRef.current.schedule(
                                'activityFeedback',
                                () => setActivityFeedback(null),
                                2200,
                              );
                            }
                          }}
                          className={`flex min-h-[56px] items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-left text-sm font-bold transition disabled:opacity-45 ${
                            isCorrect
                              ? 'border-mint bg-mint text-ink ring-2 ring-mint/50'
                              : isPicked
                                ? 'border-ink bg-ink text-paper'
                                : 'border-line bg-paper text-ink hover:bg-sun-soft/60'
                          }`}
                        >
                          <span>{opt}</span>
                          {isCorrect && <CheckCircle2 className="h-5 w-5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!joined || isLocked || !exitTicketDraft.trim()) return;
                      try {
                        await sync.submitActivityResponse(
                          joined.pin,
                          'exit_ticket',
                          joined.sid,
                          exitTicketDraft.trim(),
                          et.nonce,
                        );
                        setExitTicketSentChoice((prev) => ({
                          ...prev,
                          [et.nonce]: exitTicketDraft.trim(),
                        }));
                        setExitTicketDraft('');
                      } catch {
                        setActivityFeedback('ส่งคำตอบ Exit Ticket ไม่สำเร็จ');
                        timedFlagsRef.current.schedule(
                          'activityFeedback',
                          () => setActivityFeedback(null),
                          2200,
                        );
                      }
                    }}
                    className="mt-3 flex gap-2"
                  >
                    <input
                      type="text"
                      value={exitTicketDraft}
                      onChange={(e) => setExitTicketDraft(e.target.value)}
                      maxLength={300}
                      placeholder="พิมพ์คำตอบสั้นๆ ของคุณ..."
                      className="min-h-[48px] min-w-0 flex-1 rounded-xl border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-ink"
                    />
                    <button
                      type="submit"
                      disabled={isLocked || !exitTicketDraft.trim()}
                      className="min-h-[48px] shrink-0 rounded-xl bg-ink px-4 text-sm font-bold text-paper disabled:opacity-40"
                    >
                      ส่ง
                    </button>
                  </form>
                )}
              </section>
            );
          })()}

        {/* Delegated Student Presenter Control Deck (when Teacher grants control) */}
        {session?.stage.payload.kind === 'canvas' &&
          session.stage.payload.data.presenter &&
          session.stage.payload.data.presenter.presenterHash ===
            hashStudentPresenter(joined.pin, joined.sid) && (
            <StudentPresenterDeck
              pin={joined.pin}
              board={session.stage.payload.data}
              nowMs={nowMs}
              disabled={isLocked}
              onSendCommand={async (encoded) => {
                try {
                  await sync.submitActivityResponse(
                    joined.pin,
                    'presenter_cmd',
                    joined.sid,
                    encoded,
                    0,
                  );
                } catch (err) {
                  setActivityFeedback(err instanceof Error ? err.message : 'ส่งคำสั่งคุมจอไม่สำเร็จ');
                }
              }}
            />
          )}

        {/* Phase 4 Co-Board Student Multi-Write Pad */}
        {session?.stage.payload.kind === 'canvas' &&
          session.stage.payload.data.coBoard &&
          (() => {
            const co = session.stage.payload.data.coBoard!;
            const myHash = hashStudentPresenter(joined.pin, joined.sid);
            const isFullPresenter =
              session.stage.payload.data.presenter?.presenterHash === myHash;
            if (isFullPresenter || co.mode === 'view_only') return null;
            const isAllowed =
              co.mode === 'all' || (co.mode === 'selected' && co.allowedHashes.includes(myHash));
            if (!isAllowed) return null;
            return (
              <StudentCoBoardPad
                pin={joined.pin}
                board={session.stage.payload.data}
                nowMs={nowMs}
                frozen={Boolean(co.frozen || isLocked)}
                onSendCoStroke={async (encoded) => {
                  try {
                    await sync.submitActivityResponse(
                      joined.pin,
                      'coboard_stroke',
                      joined.sid,
                      encoded,
                      0,
                    );
                  } catch (err) {
                    setActivityFeedback(
                      err instanceof Error ? err.message : 'ไม่สามารถส่งลายเส้นร่วมเขียนได้',
                    );
                  }
                }}
              />
            );
          })()}

        {/* Quick Hand Raise + Mini-Board + Private Q&A */}
        <div className="flex flex-col gap-2.5 rounded-3xl border border-line bg-white p-4 shadow-sm">
          <button
            type="button"
            onClick={() => void handleToggleHandRaise()}
            className={`flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-bold transition active:scale-[0.98] ${
              handRaised
                ? 'border-sun bg-sun text-ink ring-2 ring-sun/40'
                : 'border-line bg-paper text-ink hover:bg-sun-soft/50'
            }`}
          >
            <Hand className="h-4 w-4 text-ink" />
            {handRaised ? 'กำลังยกมือถามครู (กดซ้ำเพื่อเอาลง)' : 'ยกมือดิจิทัล (ขอถาม/ให้ครูมาดู)'}
          </button>

          <button
            type="button"
            onClick={() => setShowMiniBoard((v) => !v)}
            className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border px-3 py-2 text-xs font-bold transition ${
              showMiniBoard
                ? 'border-ink bg-ink text-paper'
                : 'border-line bg-paper text-ink hover:bg-line/40'
            }`}
          >
            <PenTool className="h-4 w-4" />
            {showMiniBoard ? 'ซ่อนกระดานมินิวาดส่งครู' : 'กระดานมินิ (วาดวิธีทำส่งครู)'}
            {miniBoardSent && <span className="text-mint font-extrabold">· ส่งแล้ว!</span>}
          </button>

          {showMiniBoard && (
            <div className="mt-1">
              <StudentMiniBoardPad onSubmitDrawing={handleSubmitMiniBoard} />
            </div>
          )}

          <form onSubmit={(e) => void handleSubmitPrivateQuestion(e)} className="flex gap-2">
            <input
              type="text"
              value={privateQuestion}
              onChange={(e) => setPrivateQuestion(e.target.value)}
              maxLength={400}
              placeholder="ถามครูแบบส่วนตัว (เพื่อนไม่เห็น)..."
              className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-line bg-paper px-3 py-2 text-xs font-medium text-ink placeholder:text-muted focus:border-ink focus:outline-none"
            />
            <button
              type="submit"
              disabled={privateQuestionSending || !privateQuestion.trim()}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-xs font-bold text-paper transition hover:bg-ink/90 disabled:opacity-40"
              title="ส่งคำถามแบบส่วนตัวถึงครู"
            >
              <Send className="h-3.5 w-3.5" />
              {privateQuestionSent ? 'ส่งแล้ว' : 'ถามครู'}
            </button>
          </form>
        </div>

        {session?.stage.payload.kind === 'canvas' &&
          session.stage.payload.data.allowStudentTakeaway && (() => {
            const b = session.stage.payload.data;
            const page = b.pages[b.activePageIndex] ?? b.pages[0];
            if (!page) return null;
            return (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-mint/60 bg-mint-soft px-4 py-3 text-sm font-bold text-ink">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-ink/80">
                    Lesson Takeaway • สรุปบทเรียน
                  </div>
                  <div>ดาวน์โหลดภาพกระดานหน้านี้เก็บไว้ทบทวน</div>
                </div>
                <button
                  type="button"
                  onClick={() => void exportBoardPageToPng(page)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-ink px-3 py-2 text-xs font-bold text-paper hover:bg-ink/90"
                >
                  <Download className="h-4 w-4" />
                  <span>บันทึก PNG</span>
                </button>
              </div>
            );
          })()}

        {session?.stage.payload.kind === 'canvas' &&
          session.stage.payload.data.sharedResource &&
          isSafeExternalResourceUrl(session.stage.payload.data.sharedResource.url) && (
            <a
              href={session.stage.payload.data.sharedResource.url}
              target="_blank"
              rel="noreferrer"
              className="animate-spotlight flex items-center justify-between gap-3 rounded-2xl border border-sky-300 bg-sky-50 px-4 py-3.5 text-sm font-bold text-ink"
            >
              <div>
                <div className="text-[11px] uppercase tracking-wider text-sky-800">
                  ลิงก์ / ใบงานจากคุณครู
                </div>
                <div>{session.stage.payload.data.sharedResource.title}</div>
              </div>
              <ExternalLink className="h-5 w-5 shrink-0 text-sky-700" />
            </a>
          )}

        {/* Dynamic Interactive Activities from Freeform Canvas */}
        {session?.stage.payload.kind === 'canvas' && (() => {
          const acts = extractActiveStudentActivities(session.stage.payload.data);
          return (
            <>
              {acts.buzzers.map((b) => {
                const buzzedThisRound = buzzedNonces[b.itemId] === b.data.resetNonce;
                return (
                  <section
                    key={b.itemId}
                    className="rounded-3xl border border-amber-500/40 bg-gradient-to-b from-amber-950/35 to-slate-900 p-5 text-center shadow-xl"
                  >
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
                      <Zap className="h-4 w-4" />
                      {b.data.prompt}
                    </div>
                    <button
                      type="button"
                      disabled={isLocked || !b.data.isOpen || buzzedThisRound}
                      onClick={() => void handleBuzz(b.itemId, b.data.resetNonce)}
                      className={`mt-4 w-full rounded-2xl py-5 font-display text-xl font-extrabold transition active:scale-[0.97] disabled:opacity-50 ${
                        buzzedThisRound
                          ? 'bg-emerald-600 text-white'
                          : 'bg-gradient-to-r from-amber-400 to-rose-500 text-slate-950 shadow-lg shadow-amber-500/25'
                      }`}
                    >
                      {buzzedThisRound
                        ? '⚡ กดไฟแล้ว! รอดูอันดับบนจอทีวี'
                        : !b.data.isOpen
                          ? 'ครูยังไม่เปิดให้กดไฟ'
                          : 'กดไฟแย่งตอบ!'}
                    </button>
                  </section>
                );
              })}

              {acts.polls.map((poll) => {
                const chosen = pollChoices[poll.itemId];
                return (
                  <section
                    key={poll.itemId}
                    className="rounded-3xl border border-cyan-500/30 bg-slate-900/80 p-5 shadow-xl"
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-cyan-300">
                      <Vote className="h-4 w-4" /> โหวตสด
                    </div>
                    <h3 className="font-display mt-1 text-base font-bold text-white">
                      {poll.data.question}
                    </h3>
                    <div className="mt-3 grid gap-2">
                      {poll.data.options.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={isLocked}
                          onClick={() =>
                            void handleSubmitPoll(poll.itemId, opt.id, poll.data.resetNonce)
                          }
                          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-left text-sm font-bold transition disabled:opacity-45 ${
                            chosen === opt.id
                              ? 'border-cyan-400 bg-cyan-500/25 text-white'
                              : 'border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          <span>
                            {opt.id}. {opt.label}
                          </span>
                          {chosen === opt.id && <CheckCircle2 className="h-4 w-4 text-cyan-300" />}
                        </button>
                      ))}
                    </div>
                  </section>
                );
              })}

              {acts.commentWalls.map((cw) => (
                <section
                  key={cw.itemId}
                  className="rounded-3xl border border-indigo-500/30 bg-slate-900/80 p-5 shadow-xl"
                >
                  <div className="flex items-center gap-2 text-xs font-bold text-indigo-300">
                    <MessageSquare className="h-4 w-4" /> {cw.data.prompt}
                  </div>
                  <div className="mt-3 flex gap-2">
                    <input
                      type="text"
                      maxLength={200}
                      disabled={isLocked}
                      value={commentDrafts[cw.itemId] ?? ''}
                      onChange={(e) =>
                        setCommentDrafts((prev) => ({ ...prev, [cw.itemId]: e.target.value }))
                      }
                      placeholder="พิมพ์คำตอบหรือความคิดเห็น..."
                      className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-cyan-400 disabled:opacity-45"
                    />
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => void handleSubmitComment(cw.itemId, cw.data.resetNonce)}
                      className="inline-flex items-center gap-1 rounded-xl bg-cyan-500 px-4 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-45"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </div>
                  {commentSent[cw.itemId] && (
                    <div className="mt-2 text-xs font-semibold text-emerald-300">
                      ✓ ส่งความคิดเห็นถึงคุณครูแล้ว
                    </div>
                  )}
                </section>
              ))}

              {acts.brainstorm?.config.allowStudentStickies && (
                <section className="rounded-3xl border border-amber-400/35 bg-slate-900/85 p-5 shadow-xl">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                      <StickyNote className="h-4 w-4" /> ส่งโพสต์อิทขึ้นกระดานระดมสมอง
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    {STICKY_NOTE_COLORS.map((colorKey) => {
                      const hexMap: Record<StickyNoteColor, string> = {
                        yellow: '#fde047',
                        pink: '#f9a8d4',
                        mint: '#86efac',
                        sky: '#7dd3fc',
                        lavender: '#c4b5fd',
                      };
                      return (
                        <button
                          key={colorKey}
                          type="button"
                          onClick={() => setStickyColor(colorKey)}
                          style={{ backgroundColor: hexMap[colorKey] }}
                          aria-label={`เลือกสี ${colorKey}`}
                          className={`h-6 w-6 rounded-full border-2 transition-transform ${
                            stickyColor === colorKey
                              ? 'scale-110 border-white ring-2 ring-amber-400'
                              : 'border-slate-950/60 opacity-80 hover:opacity-100'
                          }`}
                        />
                      );
                    })}
                  </div>
                  <textarea
                    rows={2}
                    maxLength={160}
                    disabled={isLocked}
                    value={stickyTextDraft}
                    onChange={(e) => setStickyTextDraft(e.target.value)}
                    placeholder="พิมพ์ไอเดียสั้นๆ ที่อยากแชร์กับห้อง..."
                    className="mt-3 w-full resize-none rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-400 disabled:opacity-45"
                  />
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={stickyAnon}
                        onChange={(e) => setStickyAnon(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-600 bg-slate-950 accent-amber-400"
                      />
                      ส่งแบบไม่ระบุชื่อ
                    </label>
                    <button
                      type="button"
                      disabled={isLocked || !stickyTextDraft.trim() || nowMs < stickyCooldownUntil}
                      onClick={() =>
                        void handleSubmitSticky(
                          acts.brainstorm!.pageId,
                          acts.brainstorm!.config.submitResetNonce,
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-45"
                    >
                      <Send className="h-3.5 w-3.5" />
                      แปะขึ้นกระดาน
                    </button>
                  </div>
                  {stickySentMsg && (
                    <div className="mt-2 text-xs font-semibold text-emerald-300">
                      ✓ แปะโพสต์อิทขึ้นกระดานแล้ว!
                    </div>
                  )}
                </section>
              )}

              {acts.brainstorm?.config.votingOpen && acts.brainstorm.stickies.length > 0 && (() => {
                const bs = acts.brainstorm!;
                const voteKey = `${bs.pageId}:${bs.config.voteResetNonce}`;
                const validIds = new Set(bs.stickies.map((s) => s.itemId));
                const chosenIds = (dotVotesByKey[voteKey] ?? []).filter((id) => validIds.has(id));
                const remaining = Math.max(0, bs.config.maxVotesPerStudent - chosenIds.length);
                const cardClsMap: Record<StickyNoteColor, string> = {
                  yellow: 'bg-amber-200 text-slate-900 border-amber-300',
                  pink: 'bg-pink-200 text-slate-900 border-pink-300',
                  mint: 'bg-emerald-200 text-slate-900 border-emerald-300',
                  sky: 'bg-sky-200 text-slate-900 border-sky-300',
                  lavender: 'bg-violet-200 text-slate-900 border-violet-300',
                };
                return (
                  <section className="rounded-3xl border border-rose-400/35 bg-slate-900/85 p-5 shadow-xl">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-rose-300">
                        <Heart className="h-4 w-4 fill-rose-400 text-rose-400" />
                        โหวตไอเดีย (ไม่ระบุตัวตน)
                      </div>
                      <span className="rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[11px] font-bold text-rose-200">
                        เหลือ {remaining}/{bs.config.maxVotesPerStudent} เสียง
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      แตะการ์ดที่ชอบเพื่อลงคะแนน (แตะซ้ำเพื่อยกเลิกเสียงได้)
                    </p>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {bs.stickies.map((s) => {
                        const selected = chosenIds.includes(s.itemId);
                        return (
                          <button
                            key={s.itemId}
                            type="button"
                            disabled={isLocked}
                            onClick={() =>
                              void handleToggleDotVote(
                                bs.pageId,
                                bs.config.voteResetNonce,
                                s.itemId,
                                bs.config.maxVotesPerStudent,
                                validIds,
                              )
                            }
                            className={`flex items-start justify-between gap-2 rounded-2xl border p-3 text-left transition active:scale-[0.98] disabled:opacity-45 ${
                              cardClsMap[s.data.color]
                            } ${selected ? 'ring-3 ring-rose-500 shadow-lg' : 'opacity-90 hover:opacity-100'}`}
                          >
                            <span className="line-clamp-3 text-xs font-bold leading-snug">
                              {s.data.text || '(ยังไม่มีข้อความ)'}
                            </span>
                            <span
                              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
                                selected
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-slate-900/15 text-slate-800'
                              }`}
                            >
                              <Heart className={`h-3 w-3 ${selected ? 'fill-white' : ''}`} />
                              {s.data.votes}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                );
              })()}
            </>
          );
        })()}

        {/* Traffic Light Understanding Selector */}
        <section className="rounded-3xl border border-line bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-ink">
              สัญญาณไฟความเข้าใจ
            </h2>
            {selectedVote && (
              <span className="rounded-full border border-line bg-paper px-2.5 py-1 text-[11px] font-bold text-ink">
                ส่งสถานะแล้ว
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-muted">
            กดบอกครูได้ตลอดเวลาว่าตอนนี้เข้าใจเนื้อหาแค่ไหน เพื่อนในห้องและจอใหญ่จะไม่เห็นชื่อของคุณ (เห็นเฉพาะคุณครู)
          </p>

          <div className="mt-4 grid gap-3">
            {(
              [
                {
                  vote: 'green',
                  icon: CheckCircle2,
                  title: 'เข้าใจดีมาก (Green)',
                  desc: 'ไปต่อได้เลย ทำความเข้าใจทัน',
                  activeCls: 'border-mint bg-mint text-ink ring-2 ring-mint/40 shadow-sm',
                  idleCls: 'border-mint/50 bg-mint-soft/75 text-ink hover:bg-mint-soft',
                },
                {
                  vote: 'yellow',
                  icon: HelpCircle,
                  title: 'เริ่มงง (Yellow)',
                  desc: 'ขอให้ครูอธิบายช้าลงหรือทบทวนอีกนิด',
                  activeCls: 'border-sun bg-sun text-ink ring-2 ring-sun/40 shadow-sm',
                  idleCls: 'border-sun/60 bg-sun-soft/75 text-ink hover:bg-sun-soft',
                },
                {
                  vote: 'red',
                  icon: AlertCircle,
                  title: 'ไม่เข้าใจ (Red)',
                  desc: 'ยังไม่เข้าใจจุดนี้ ขอความช่วยเหลือด่วน',
                  activeCls: 'border-coral bg-coral text-ink ring-2 ring-coral/40 shadow-sm',
                  idleCls: 'border-coral/50 bg-coral-soft/75 text-ink hover:bg-coral-soft',
                },
              ] as const
            ).map((btn) => {
              const selected = selectedVote === btn.vote;
              const Icon = btn.icon;
              return (
                <button
                  key={btn.vote}
                  type="button"
                  disabled={isLocked}
                  onClick={() => void handleVoteTrafficLight(btn.vote)}
                  className={`flex min-h-[56px] items-center gap-4 rounded-2xl border p-4 text-left transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 ${
                    selected ? btn.activeCls : btn.idleCls
                  }`}
                >
                  <Icon className="h-7 w-7 shrink-0 text-ink" />
                  <div className="flex-1">
                    <div className="font-display text-base font-bold text-ink">{btn.title}</div>
                    <div className="text-xs text-ink/80">{btn.desc}</div>
                  </div>
                  {selected && <CheckCircle2 className="h-5 w-5 shrink-0 text-ink" />}
                </button>
              );
            })}
          </div>
        </section>

        {/* Live Stage Activity Companion Card */}
        <section className="rounded-3xl border border-line bg-white p-5 shadow-sm">
          <div className="text-xs font-bold uppercase tracking-wider text-muted">
            กิจกรรมบนกระดานหน้าห้องตอนนี้
          </div>

          {!session && (
            <p className="mt-2 text-sm text-muted">กำลังเชื่อมต่อข้อมูลห้องเรียน...</p>
          )}

          {session?.stage.payload.kind === 'welcome' && (
            <div className="mt-2">
              <div className="font-display text-base font-bold text-ink">
                {session.stage.payload.data.title}
              </div>
              <p className="mt-1 text-xs text-muted">ดูจอใหญ่หน้าห้องและรอสัญญาณจากคุณครู</p>
            </div>
          )}

          {session?.stage.payload.kind === 'timer' && computedTimer && (
            <div className="mt-3 flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-950 p-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
                  <Timer className="h-3.5 w-3.5" />
                  {computedTimer.isCompleted
                    ? 'หมดเวลาแล้ว'
                    : computedTimer.currentPhase?.label ?? 'จับเวลา'}
                </div>
                <div className="text-xs text-slate-400">เวลาที่เหลืออยู่</div>
              </div>
              <div className="font-mono text-3xl font-extrabold text-white">
                {formatMmSs(computedTimer.remainingSec)}
              </div>
            </div>
          )}

          {session?.stage.payload.kind === 'picker' && (
            <div className="mt-3 rounded-2xl border border-slate-800 bg-slate-950 p-4 text-sm text-slate-200">
              {session.stage.payload.data.selectedStudent ? (
                <span>
                  กำลังสุ่มชื่อผู้โชคดี:{' '}
                  <strong className="text-cyan-300">
                    เลขที่ {session.stage.payload.data.selectedStudent.no}{' '}
                    {session.stage.payload.data.selectedStudent.nickname}
                  </strong>
                </span>
              ) : (
                'คุณครูกำลังเตรียมสุ่มชื่อนักเรียน...'
              )}
            </div>
          )}

          {session?.stage.payload.kind === 'sound' && (
            <div className="mt-3 rounded-2xl border border-slate-800 bg-slate-950 p-4 text-sm text-slate-300">
              ระบบกำลังวัดระดับเสียงในห้องเรียน (เกณฑ์ไม่เกิน{' '}
              <strong className="text-cyan-300">{session.stage.payload.data.thresholdDb} dB</strong>)
            </div>
          )}

          {session?.stage.payload.kind === 'prompt' && (
            <div className="mt-3 space-y-3">
              <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
                <div className="text-xs font-bold text-cyan-300">
                  {session.stage.payload.data.title}
                </div>
                <div className="mt-1 text-base font-bold text-white">
                  {session.stage.payload.data.question}
                </div>
              </div>
              {session.stage.isRevealed && session.stage.payload.data.answerPreview ? (
                <div className="rounded-2xl border border-mint bg-mint-soft p-4 text-ink">
                  <div className="text-xs font-bold text-emerald-900">เฉลยจากคุณครู</div>
                  <div className="mt-1 text-sm font-semibold text-ink">
                    {session.stage.payload.data.answerPreview}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-muted">
                  <EyeOff className="h-4 w-4" />
                  รอคุณครูเปิดเฉลย
                </div>
              )}
            </div>
          )}

          {session?.stage.payload.kind === 'media' && (
            <div className="mt-3 rounded-2xl border border-slate-800 bg-slate-950 p-4 text-sm text-slate-300">
              คุณครูกำลังฉายสื่อบนจอใหญ่:{' '}
              <strong className="text-cyan-300">{session.stage.payload.data.title}</strong>
            </div>
          )}

          {session?.stage.payload.kind === 'whiteboard' && (
            <div className="mt-3 rounded-2xl border border-slate-800 bg-slate-950 p-4 text-sm text-slate-300">
              คุณครูกำลังเขียนอธิบายบน <strong className="text-cyan-300">กระดานเขียนสด</strong>{' '}
              ดูที่จอใหญ่หน้าห้องได้เลย
            </div>
          )}

          {session?.stage.payload.kind === 'canvas' && (
            <div className="mt-3 rounded-2xl border border-slate-800 bg-slate-950 p-4 text-sm text-slate-300">
              กระดานสอนเปิดอยู่หน้า{' '}
              <strong className="text-cyan-300">
                {(session.stage.payload.data.activePageIndex ?? 0) + 1}/
                {session.stage.payload.data.pages.length}
              </strong>{' '}
              ดูสื่อและคำอธิบายบนจอใหญ่หน้าห้องได้เลย
            </div>
          )}
        </section>
      </main>

      <BrandFooter compact />
    </div>
  );
}
