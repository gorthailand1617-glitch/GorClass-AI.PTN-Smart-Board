import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  ExternalLink,
  EyeOff,
  Hand,
  Lock,
  LogOut,
  MessageSquare,
  Send,
  ShieldCheck,
  Sparkles,
  Timer,
  Vote,
  Zap,
} from 'lucide-react';
import { BrandFooter } from '../components/BrandFooter';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { StudentPresenterDeck } from '../components/StudentPresenterDeck';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { extractActiveStudentActivities, hashStudentPresenter } from '../lib/canvasHelpers';
import { isSafeExternalResourceUrl } from '../lib/mediaParser';
import { computeTimerDisplay, formatMmSs } from '../lib/timerEngine';
import { createStudentSync } from '../services/sync';
import type { SessionDoc, TrafficLightVote } from '../types';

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
  const [activityFeedback, setActivityFeedback] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [isJoining, setIsJoining] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const lastNonceRef = useRef<number>(0);

  const sendBeat = useCallback(async () => {
    if (!joined) return;
    await sync.sendStudentHeartbeat(joined.pin, joined.sid);
  }, [sync, joined]);

  const { isOnline, syncState, syncMode } = useNetworkStatus(sendBeat);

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

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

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
      window.setTimeout(() => setActivityFeedback(null), 2200);
    }
  };

  const handleSubmitPoll = async (itemId: string, optionId: string, resetNonce: number) => {
    if (!joined || !session || session.isLocked) return;
    setPollChoices((prev) => ({ ...prev, [itemId]: optionId }));
    try {
      await sync.submitActivityResponse(joined.pin, `poll:${itemId}`, joined.sid, optionId, resetNonce);
    } catch {
      setActivityFeedback('ส่งคำตอบโหวตไม่สำเร็จ (ครูล็อกคำตอบแล้ว)');
      window.setTimeout(() => setActivityFeedback(null), 2200);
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
      window.setTimeout(() => setCommentSent((prev) => ({ ...prev, [itemId]: false })), 2500);
    } catch {
      setActivityFeedback('ส่งความคิดเห็นไม่สำเร็จ (ครูล็อกคำตอบแล้ว)');
      window.setTimeout(() => setActivityFeedback(null), 2200);
    }
  };

  const handleBuzz = async (itemId: string, resetNonce: number) => {
    if (!joined || !session || session.isLocked) return;
    setBuzzedNonces((prev) => ({ ...prev, [itemId]: resetNonce }));
    try {
      await sync.submitActivityResponse(joined.pin, `buzzer:${itemId}`, joined.sid, 'buzz', resetNonce);
    } catch {
      setActivityFeedback('กดไฟไม่สำเร็จ (ครูปิดรับคำตอบแล้ว)');
      window.setTimeout(() => setActivityFeedback(null), 2200);
    }
  };

  // Step 1: Zero-Friction Join Card
  if (!joined) {
    return (
      <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-emerald-950/50 via-slate-950 to-slate-950 text-slate-100 flex flex-col justify-between p-5">
        <header className="mx-auto flex w-full max-w-md items-center justify-between py-2">
          <Link to="/" className="flex items-center gap-2 text-sm font-bold text-slate-200">
            <Sparkles className="h-4 w-4 text-cyan-400" />
            GorClass AI
          </Link>
          <ConnectionBadge syncState={syncState} syncMode={syncMode} isOnline={isOnline} />
        </header>

        <main className="mx-auto my-auto w-full max-w-md">
          <div className="rounded-3xl border border-slate-800 bg-slate-900/85 p-7 shadow-2xl backdrop-blur-xl">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-200">
              <ShieldCheck className="h-3.5 w-3.5" />
              PDPA Safe • ไม่ต้องล็อกอิน
            </div>

            <h1 className="font-display mt-4 text-2xl font-extrabold text-white">
              เช็กชื่อเข้าห้องเรียน
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              กรอกรหัส PIN 4 หลัก เลขที่ และชื่อเล่น ระบบเช็กชื่อให้อัตโนมัติทันที
            </p>

            {joinError && (
              <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs font-medium text-rose-200">
                {joinError}
              </div>
            )}

            <form onSubmit={(e) => void handleJoin(e)} className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  รหัสห้อง (PIN 4 หลัก)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="เช่น 4829"
                  className="w-full rounded-2xl border border-slate-700 bg-slate-950 py-3.5 text-center font-mono text-3xl font-extrabold tracking-[0.35em] text-cyan-300 outline-none focus:border-cyan-400"
                />
              </div>

              <div className="grid grid-cols-[0.8fr_1.4fr] gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    เลขที่
                  </label>
                  <input
                    type="text"
                    maxLength={10}
                    value={noInput}
                    onChange={(e) => setNoInput(e.target.value)}
                    placeholder="เช่น 7"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-3 text-sm font-bold text-white outline-none focus:border-emerald-400"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    ชื่อเล่น
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={nicknameInput}
                    onChange={(e) => setNicknameInput(e.target.value)}
                    placeholder="เช่น น้องต้น"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-3 text-sm font-bold text-white outline-none focus:border-emerald-400"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isJoining}
                className="w-full rounded-2xl bg-gradient-to-r from-emerald-500 to-cyan-500 py-3.5 text-base font-extrabold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:brightness-110 disabled:opacity-50"
              >
                {isJoining ? 'กำลังเช็กชื่อเข้าห้อง...' : 'เข้าห้องเรียน & เช็กชื่ออัตโนมัติ'}
              </button>
            </form>

            <p className="mt-4 text-center text-[11px] text-slate-500">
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
    <div className="relative min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between">
      {/* Blackout Overlay */}
      {isBlackout && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-black p-6 text-center">
          <div className="rounded-full border border-slate-800 bg-slate-950 px-4 py-1 text-xs text-slate-400">
            ครูกำลังพักหน้าจอ
          </div>
          <h1 className="font-display mt-5 text-4xl font-extrabold text-white">
            {session?.stage.blackoutMessage || 'วางปากกา มองครู'}
          </h1>
          <p className="mt-3 text-sm text-slate-500">ฟังคำอธิบายจากคุณครูสักครู่นะครับ</p>
        </div>
      )}

      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/80 px-4 py-3.5 backdrop-blur-md">
        <div className="mx-auto flex max-w-xl flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-cyan-500/20 px-2.5 py-0.5 font-mono text-xs font-bold text-cyan-300">
                PIN {joined.pin}
              </span>
              <span className="font-display text-sm font-bold text-white">
                เลขที่ {joined.no} • {joined.nickname}
              </span>
            </div>
            <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              เช็กชื่ออัตโนมัติแล้ว
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ConnectionBadge syncState={syncState} syncMode={syncMode} isOnline={isOnline} />
            <button
              type="button"
              onClick={handleLeave}
              className="rounded-xl border border-slate-700 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800"
              title="ออกจากห้องเรียน"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 p-4 py-6">
        {/* Lock Banner */}
        {isLocked && (
          <div className="flex items-center gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/15 px-4 py-3.5 text-sm font-bold text-amber-200">
            <Lock className="h-5 w-5 shrink-0 text-amber-300" />
            ครูล็อกคำตอบชั่วคราวแล้ว — รอครูปลดล็อกเพื่อส่งสัญญาณรอบถัดไป
          </div>
        )}

        {activityFeedback && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-xs font-bold text-rose-200">
            {activityFeedback}
          </div>
        )}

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

        {/* Quick Hand Raise + Shared Resource Link */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleToggleHandRaise()}
            className={`flex flex-1 items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-bold transition active:scale-[0.98] ${
              handRaised
                ? 'border-amber-400 bg-amber-500/25 text-amber-100 ring-2 ring-amber-400/30'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Hand className="h-4 w-4 text-amber-300" />
            {handRaised ? 'กำลังยกมือถามครู (กดซ้ำเพื่อเอาลง)' : 'ยกมือดิจิทัล (ขอถาม/ให้ครูมาดู)'}
          </button>
        </div>

        {session?.stage.payload.kind === 'canvas' &&
          session.stage.payload.data.sharedResource &&
          isSafeExternalResourceUrl(session.stage.payload.data.sharedResource.url) && (
            <a
              href={session.stage.payload.data.sharedResource.url}
              target="_blank"
              rel="noreferrer"
              className="animate-spotlight flex items-center justify-between gap-3 rounded-2xl border border-cyan-400/40 bg-cyan-500/15 px-4 py-3.5 text-sm font-bold text-cyan-100"
            >
              <div>
                <div className="text-[11px] uppercase tracking-wider text-cyan-300">
                  ลิงก์ / ใบงานจากคุณครู
                </div>
                <div>{session.stage.payload.data.sharedResource.title}</div>
              </div>
              <ExternalLink className="h-5 w-5 shrink-0 text-cyan-300" />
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
            </>
          );
        })()}

        {/* Traffic Light Understanding Selector */}
        <section className="rounded-3xl border border-slate-800 bg-slate-900/75 p-5 shadow-xl">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-white">
              สัญญาณไฟความเข้าใจ
            </h2>
            {selectedVote && (
              <span className="rounded-full bg-slate-800 px-2.5 py-1 text-[11px] text-slate-300">
                ส่งสถานะแล้ว
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            กดบอกครูได้ตลอดเวลาว่าตอนนี้เข้าใจเนื้อหาแค่ไหน เพื่อนในห้องและจอใหญ่จะไม่เห็นชื่อของคุณ (เห็นเฉพาะคุณครู)
          </p>

          <div className="mt-4 grid gap-3">
            {(
              [
                {
                  vote: 'green',
                  emoji: '🟢',
                  title: 'เข้าใจดีมาก (Green)',
                  desc: 'ไปต่อได้เลย ทำความเข้าใจทัน',
                  activeCls: 'border-emerald-400 bg-emerald-500/25 text-emerald-100 ring-2 ring-emerald-400/40',
                  idleCls: 'border-emerald-500/30 bg-emerald-950/30 text-emerald-200 hover:bg-emerald-900/40',
                },
                {
                  vote: 'yellow',
                  emoji: '🟡',
                  title: 'เริ่มงง (Yellow)',
                  desc: 'ขอให้ครูอธิบายช้าลงหรือทบทวนอีกนิด',
                  activeCls: 'border-amber-400 bg-amber-500/25 text-amber-100 ring-2 ring-amber-400/40',
                  idleCls: 'border-amber-500/30 bg-amber-950/30 text-amber-200 hover:bg-amber-900/40',
                },
                {
                  vote: 'red',
                  emoji: '🔴',
                  title: 'ไม่เข้าใจ (Red)',
                  desc: 'ยังไม่เข้าใจจุดนี้ ขอความช่วยเหลือด่วน',
                  activeCls: 'border-rose-400 bg-rose-500/25 text-rose-100 ring-2 ring-rose-400/40',
                  idleCls: 'border-rose-500/30 bg-rose-950/30 text-rose-200 hover:bg-rose-900/40',
                },
              ] as const
            ).map((btn) => {
              const selected = selectedVote === btn.vote;
              return (
                <button
                  key={btn.vote}
                  type="button"
                  disabled={isLocked}
                  onClick={() => void handleVoteTrafficLight(btn.vote)}
                  className={`flex items-center gap-4 rounded-2xl border p-4 text-left transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 ${
                    selected ? btn.activeCls : btn.idleCls
                  }`}
                >
                  <span className="text-3xl">{btn.emoji}</span>
                  <div className="flex-1">
                    <div className="font-display text-base font-bold">{btn.title}</div>
                    <div className="text-xs opacity-80">{btn.desc}</div>
                  </div>
                  {selected && <CheckCircle2 className="h-5 w-5 shrink-0" />}
                </button>
              );
            })}
          </div>
        </section>

        {/* Live Stage Activity Companion Card */}
        <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
            กิจกรรมบนกระดานหน้าห้องตอนนี้
          </div>

          {!session && (
            <p className="mt-2 text-sm text-slate-400">กำลังเชื่อมต่อข้อมูลห้องเรียน...</p>
          )}

          {session?.stage.payload.kind === 'welcome' && (
            <div className="mt-2">
              <div className="font-display text-base font-bold text-white">
                {session.stage.payload.data.title}
              </div>
              <p className="mt-1 text-xs text-slate-400">ดูจอใหญ่หน้าห้องและรอสัญญาณจากคุณครู</p>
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
                <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/40 p-4">
                  <div className="text-xs font-bold text-emerald-300">เฉลยจากคุณครู</div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    {session.stage.payload.data.answerPreview}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-slate-400">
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
