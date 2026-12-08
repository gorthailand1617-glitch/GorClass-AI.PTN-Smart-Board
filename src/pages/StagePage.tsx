import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  EyeOff,
  Lock,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  Sparkles,
  Timer,
  Users,
  WifiOff,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { BrandFooter } from '../components/BrandFooter';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { SmartBoardCanvas } from '../components/SmartBoardCanvas';
import { StageMediaView } from '../components/StageMediaView';
import { StageSyncSelector } from '../components/StageSyncSelector';
import { WhiteboardCanvas } from '../components/WhiteboardCanvas';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { useStageSoundMeter } from '../hooks/useStageSoundMeter';
import { shouldTickStageClock } from '../lib/clockGate';
import { loadTeacherRoster, pickNextStudent } from '../lib/namePicker';
import {
  TIMER_PRESETS,
  computeTimerDisplay,
  createInitialTimerPayload,
  formatMmSs,
  pauseTimerPayload,
  playPhaseChime,
  resetTimerPayload,
  speakThai,
  startTimerPayload,
} from '../lib/timerEngine';
import { buildStudentJoinUrl, createStageSync, setSyncModeOverride } from '../services/sync';
import type { SyncMode } from '../services/sync/types';
import type { PickedStudentRef, PublicAttendanceSummary, SessionDoc, TimerPayload } from '../types';

const STAGE_DEVICE_KEY = 'gorclass_stage_device_id_v1';

function getStageDeviceId(): string {
  const existing = window.localStorage.getItem(STAGE_DEVICE_KEY);
  if (existing) return existing;
  const id = `stage-${Math.random().toString(36).slice(2, 10)}`;
  window.localStorage.setItem(STAGE_DEVICE_KEY, id);
  return id;
}

/**
 * Stage Display Screen — STRICTLY READ-ONLY on classroom session.
 * Hosts Web Audio API Microphone Sound Level Meter & Offline Standby Fallback.
 */
export function StagePage() {
  const { pin: paramPin } = useParams<{ pin: string }>();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryPinRaw = searchParams.get('pin')?.replace(/\D/g, '').slice(0, 4) ?? '';
  const initialPin =
    paramPin && /^\d{4}$/.test(paramPin)
      ? paramPin
      : /^\d{4}$/.test(queryPinRaw)
        ? queryPinRaw
        : null;

  const [syncRevision, setSyncRevision] = useState(0);
  const sync = useMemo(() => createStageSync(), [syncRevision, location.search]);
  const deviceId = useMemo(() => getStageDeviceId(), []);

  const [pinInput, setPinInput] = useState(initialPin ?? '');
  const [activePin, setActivePin] = useState<string | null>(initialPin);
  const [offlineStandby, setOfflineStandby] = useState(false);
  const [offlineTool, setOfflineTool] = useState<'timer' | 'picker' | 'sound' | 'blackout'>('timer');

  const [session, setSession] = useState<SessionDoc | null>(null);
  const [attendanceSummary, setAttendanceSummary] = useState<PublicAttendanceSummary>({
    count: 0,
    recentNicknames: [],
  });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Picker slot spin state
  const [spinningName, setSpinningName] = useState<string | null>(null);
  const lastSpinNonceRef = useRef<number>(0);

  // Timer transition sound/TTS tracking
  const lastPhaseIndexRef = useRef<number>(-1);
  const wasCompletedRef = useRef<boolean>(false);

  // Offline Standby Local Engines
  const [localTimer, setLocalTimer] = useState<TimerPayload>(() =>
    createInitialTimerPayload(TIMER_PRESETS[0], true),
  );
  const localRoster = useMemo(() => loadTeacherRoster(), []);
  const [localPickedIds, setLocalPickedIds] = useState<string[]>([]);
  const [localPickedStudent, setLocalPickedStudent] = useState<PickedStudentRef | null>(null);

  const soundMeter = useStageSoundMeter();

  const sendBeat = useCallback(async () => {
    if (!activePin || offlineStandby) return;
    await sync.sendStageHeartbeat(activePin, deviceId);
  }, [sync, activePin, deviceId, offlineStandby]);

  const { isOnline, syncState, syncMode } = useNetworkStatus(
    sendBeat,
    activePin && !offlineStandby ? activePin : null,
  );

  useEffect(() => {
    const candidate =
      paramPin && /^\d{4}$/.test(paramPin)
        ? paramPin
        : /^\d{4}$/.test(queryPinRaw)
          ? queryPinRaw
          : null;
    if (candidate) {
      setActivePin(candidate);
      setPinInput(candidate);
      setOfflineStandby(false);
    }
  }, [paramPin, queryPinRaw]);

  useEffect(() => {
    if (!activePin || offlineStandby) return;

    const unsubSession = sync.subscribeSession(activePin, setSession);
    const unsubAtt = sync.subscribeAttendanceSummary(activePin, setAttendanceSummary);

    return () => {
      unsubSession();
      unsubAtt();
    };
  }, [sync, activePin, offlineStandby]);

  // Declared AFTER subscription effect so unsubscribes run before closing the socket
  useEffect(() => {
    return () => {
      sync.closeConnection?.();
    };
  }, [sync]);

  // Active Timer calculation (synced or offline standby)
  const activeTimerPayload: TimerPayload | null = offlineStandby
    ? localTimer
    : session?.stage.payload.kind === 'timer'
      ? session.stage.payload.data
      : null;

  const activeCanvasPage =
    !offlineStandby && session?.stage.payload.kind === 'canvas'
      ? (session.stage.payload.data.pages[session.stage.payload.data.activePageIndex] ??
        session.stage.payload.data.pages[0])
      : undefined;

  const needsClockTick = shouldTickStageClock({
    activeTimerPayload,
    activeCanvasPage,
    offlineStandby,
    nowMs,
  });

  useEffect(() => {
    if (!needsClockTick) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [needsClockTick]);

  const computedTimer = useMemo(
    () => (activeTimerPayload ? computeTimerDisplay(activeTimerPayload, nowMs) : null),
    [activeTimerPayload, nowMs],
  );

  // Trigger audio chime + Thai TTS on phase transition / timer completion
  useEffect(() => {
    if (!computedTimer || !activeTimerPayload) return;

    if (lastPhaseIndexRef.current !== -1 && computedTimer.phaseIndex !== lastPhaseIndexRef.current) {
      playPhaseChime('phase');
      if (activeTimerPayload.ttsEnabled && computedTimer.currentPhase) {
        speakThai(`เปลี่ยนขั้นตอนเป็น ${computedTimer.currentPhase.label}`);
      }
    }
    lastPhaseIndexRef.current = computedTimer.phaseIndex;

    if (computedTimer.isCompleted && !wasCompletedRef.current) {
      playPhaseChime('complete');
      if (activeTimerPayload.ttsEnabled) {
        speakThai('หมดเวลาแล้วครับ');
      }
    }
    wasCompletedRef.current = computedTimer.isCompleted;
  }, [computedTimer, activeTimerPayload]);

  // Trigger dramatic slot-machine reveal when Controller spins Name Picker
  useEffect(() => {
    if (!session || session.stage.payload.kind !== 'picker') return;
    const picker = session.stage.payload.data;
    if (picker.spinNonce > 0 && picker.spinNonce !== lastSpinNonceRef.current) {
      lastSpinNonceRef.current = picker.spinNonce;
      const sampleNames = localRoster.map((r) => r.nickname);
      let step = 0;
      const interval = window.setInterval(() => {
        setSpinningName(sampleNames[step % sampleNames.length] ?? '...');
        step += 1;
      }, 95);

      const stopTimer = window.setTimeout(() => {
        window.clearInterval(interval);
        setSpinningName(null);
        playPhaseChime('pick');
        if (picker.ttsEnabled && picker.selectedStudent) {
          speakThai(`ขอเชิญ เลขที่ ${picker.selectedStudent.no} ${picker.selectedStudent.nickname}`);
        }
      }, 1150);

      return () => {
        window.clearInterval(interval);
        window.clearTimeout(stopTimer);
      };
    }
  }, [session, localRoster]);

  // Stop stage mic automatically if leaving sound widget or no sound widget on current canvas page
  const activeWidget = session?.stage.widget;
  const hasCanvasSoundWidget = Boolean(
    session?.stage.payload.kind === 'canvas' &&
      session.stage.payload.data.pages[session.stage.payload.data.activePageIndex]?.items.some(
        (it) => it.type === 'sound',
      ),
  );
  const { isListening: soundMeterListening, stopListening: stopSoundMeter } = soundMeter;
  useEffect(() => {
    const isSoundActive =
      (offlineStandby && offlineTool === 'sound') ||
      (!offlineStandby && (activeWidget === 'sound' || hasCanvasSoundWidget));
    if (!isSoundActive && soundMeterListening) {
      stopSoundMeter();
    }
  }, [
    offlineStandby,
    offlineTool,
    activeWidget,
    hasCanvasSoundWidget,
    soundMeterListening,
    stopSoundMeter,
  ]);

  useEffect(() => {
    const syncFullscreen = () => setIsFullscreen(Boolean(document.fullscreenElement));
    syncFullscreen();
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const goToStagePinSelection = useCallback(() => {
    setActivePin(null);
    const nextParams = new URLSearchParams(location.search);
    nextParams.delete('pin');
    const searchStr = nextParams.toString();
    navigate(
      {
        pathname: '/stage',
        search: searchStr ? `?${searchStr}` : '',
      },
      { replace: true },
    );
  }, [location.search, navigate]);

  const handleSyncConfigChanged = useCallback(
    (nextMode: SyncMode | 'auto') => {
      setSyncModeOverride(nextMode);
      setSession(null);
      const nextParams = new URLSearchParams(location.search);
      if (nextParams.has('sync') || nextParams.has('ws') || nextParams.has('pin')) {
        nextParams.delete('sync');
        nextParams.delete('ws');
        nextParams.delete('pin');
        const searchStr = nextParams.toString();
        navigate(
          {
            pathname: activePin ? `/stage/${activePin}` : '/stage',
            search: searchStr ? `?${searchStr}` : '',
          },
          { replace: true },
        );
      }
      setSyncRevision((r) => r + 1);
    },
    [activePin, location.search, navigate],
  );

  const handlePairSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = pinInput.replace(/\D/g, '').slice(0, 4);
    if (cleaned.length === 4) {
      setOfflineStandby(false);
      setActivePin(cleaned);
      const nextParams = new URLSearchParams(location.search);
      nextParams.delete('pin');
      const searchStr = nextParams.toString();
      navigate(
        {
          pathname: `/stage/${cleaned}`,
          search: searchStr ? `?${searchStr}` : '',
        },
        { replace: true },
      );
    }
  };

  // Pairing Gate when no PIN and not in Offline Standby
  if (!activePin && !offlineStandby) {
    return (
      <div className="min-h-screen bg-paper text-ink flex flex-col justify-between p-6">
        <header className="mx-auto flex w-full max-w-5xl items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 text-ink hover:opacity-80">
            <Sparkles className="h-5 w-5 text-coral" />
            <span className="font-display font-bold">GorClass AI • Stage Display</span>
          </Link>
          <ConnectionBadge syncState={syncState} syncMode={syncMode} isOnline={isOnline} />
        </header>

        <main className="mx-auto my-auto w-full max-w-md">
          <div className="rounded-3xl border border-line bg-white p-8 shadow-sm">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-mint-soft text-ink">
              <Monitor className="h-7 w-7" />
            </div>
            <h1 className="font-display mt-5 text-center text-2xl font-bold text-ink">
              เชื่อมต่อจอใหญ่หน้าห้อง (Stage)
            </h1>
            <p className="mt-2 text-center text-sm text-muted">
              กรอกรหัส PIN 4 หลักจากหน้าจอครู (โหมด Read-Only ปลอดภัย 100%)
            </p>

            <form onSubmit={handlePairSubmit} className="mt-6 space-y-4">
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="0000"
                className="min-h-[56px] w-full rounded-2xl border border-line bg-paper py-4 text-center font-mono text-4xl font-extrabold tracking-[0.35em] text-ink outline-none focus:border-ink"
              />
              <button
                type="submit"
                disabled={pinInput.length !== 4}
                className="min-h-[52px] w-full rounded-2xl bg-ink py-3.5 font-bold text-paper shadow-sm transition hover:bg-ink/90 disabled:opacity-40"
              >
                เชื่อมต่อจอ Stage
              </button>
            </form>

            <StageSyncSelector
              pin={pinInput}
              onSyncConfigChanged={handleSyncConfigChanged}
            />

            <div className="my-5 flex items-center gap-3 text-xs text-muted">
              <span className="h-px flex-1 bg-line" />
              หรือกรณีเน็ตโรงเรียนล่ม
              <span className="h-px flex-1 bg-line" />
            </div>

            <button
              type="button"
              onClick={() => setOfflineStandby(true)}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-sun bg-sun-soft py-3 text-sm font-bold text-ink transition hover:bg-sun"
            >
              <WifiOff className="h-4 w-4" />
              โหมดสำรองออฟไลน์ (Offline Standby)
            </button>
          </div>
        </main>

        <BrandFooter compact />
      </div>
    );
  }

  // Offline Standby Self-Contained Mode
  if (offlineStandby) {
    const remainingOffline = Math.max(0, localRoster.length - localPickedIds.length);
    return (
      <div className="min-h-screen bg-[#090D16] text-slate-100 flex flex-col justify-between">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-500/15 px-3.5 py-1 text-xs font-bold text-amber-200">
              <WifiOff className="h-3.5 w-4" />
              OFFLINE STANDBY MODE (ทำงานในเครื่อง 100%)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'timer', label: 'จับเวลา' },
                { id: 'picker', label: 'สุ่มชื่อไม่ซ้ำ' },
                { id: 'sound', label: 'วัดเสียง' },
                { id: 'blackout', label: 'พักจอ' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setOfflineTool(t.id)}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                  offlineTool === t.id
                    ? 'bg-cyan-500 text-slate-950'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                {t.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setOfflineStandby(false)}
              className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
            >
              กลับหน้าใส่ PIN
            </button>
          </div>
        </header>

        <main className="flex flex-1 items-center justify-center p-8">
          {offlineTool === 'blackout' && (
            <div className="text-center">
              <div className="font-display text-5xl font-extrabold text-white md:text-7xl">
                วางปากกา มองครู
              </div>
              <p className="mt-4 text-lg text-slate-400">โหมดพักจอชั่วคราว (Offline Standby)</p>
            </div>
          )}

          {offlineTool === 'timer' && computedTimer && (
            <div className="flex flex-col items-center text-center">
              <div className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-5 py-2 text-base font-bold text-cyan-200">
                {computedTimer.currentPhase?.label ?? 'Think-Pair-Share'}
              </div>
              <div className="font-mono mt-6 text-8xl font-extrabold tracking-tight text-white md:text-[10rem]">
                {formatMmSs(computedTimer.remainingSec)}
              </div>
              <div className="mt-8 flex gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setLocalTimer((prev) =>
                      computedTimer.isRunning ? pauseTimerPayload(prev) : startTimerPayload(prev),
                    )
                  }
                  className="inline-flex items-center gap-2 rounded-2xl bg-cyan-500 px-6 py-3.5 text-base font-bold text-slate-950 hover:bg-cyan-400"
                >
                  {computedTimer.isRunning ? (
                    <>
                      <Pause className="h-5 w-5" /> พักเวลา
                    </>
                  ) : (
                    <>
                      <Play className="h-5 w-5" /> เริ่มนับเวลา
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setLocalTimer((prev) => resetTimerPayload(prev))}
                  className="inline-flex items-center gap-2 rounded-2xl border border-slate-700 bg-slate-900 px-5 py-3.5 text-base font-semibold text-white hover:bg-slate-800"
                >
                  <RotateCcw className="h-5 w-5" /> รีเซ็ต
                </button>
              </div>
            </div>
          )}

          {offlineTool === 'picker' && (
            <div className="flex flex-col items-center text-center">
              <div className="text-sm font-semibold uppercase tracking-widest text-cyan-300">
                เหลือ {remainingOffline}/{localRoster.length} คน
              </div>
              <div className="font-display mt-6 text-6xl font-extrabold text-white md:text-8xl">
                {localPickedStudent
                  ? `#${localPickedStudent.no} ${localPickedStudent.nickname}`
                  : 'กดสุ่มชื่อนักเรียน'}
              </div>
              <div className="mt-8 flex gap-3">
                <button
                  type="button"
                  disabled={remainingOffline === 0}
                  onClick={() => {
                    const res = pickNextStudent(localRoster, localPickedIds);
                    if (res.picked) {
                      setLocalPickedIds(res.nextPickedIds);
                      setLocalPickedStudent(res.picked);
                      playPhaseChime('pick');
                    }
                  }}
                  className="inline-flex items-center gap-2 rounded-2xl bg-indigo-500 px-6 py-3.5 text-base font-bold text-white hover:bg-indigo-400 disabled:opacity-40"
                >
                  <Shuffle className="h-5 w-5" /> สุ่มชื่อไม่ซ้ำ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLocalPickedIds([]);
                    setLocalPickedStudent(null);
                  }}
                  className="inline-flex items-center gap-2 rounded-2xl border border-slate-700 bg-slate-900 px-5 py-3.5 text-base font-semibold text-white"
                >
                  <RotateCcw className="h-5 w-5" /> รีเซ็ต
                </button>
              </div>
            </div>
          )}

          {offlineTool === 'sound' && (
            <SoundMeterStageView
              thresholdDb={75}
              label="โหมดวัดเสียงออฟไลน์ (Threshold 75 dB)"
              soundMeter={soundMeter}
            />
          )}
        </main>

        <BrandFooter compact />
      </div>
    );
  }

  // Waiting for session doc if PIN not found yet
  if (!session) {
    return (
      <div className="min-h-screen bg-[#090D16] text-slate-100 flex flex-col justify-between p-6">
        <header className="flex items-center justify-between">
          <span className="font-display font-bold text-cyan-300">GorClass AI • Stage ({activePin})</span>
          <ConnectionBadge syncState={syncState} syncMode={syncMode} isOnline={isOnline} />
        </header>
        <div className="mx-auto max-w-md text-center space-y-4">
          <div className="mx-auto h-12 w-12 animate-spin rounded-full border-4 border-cyan-400/20 border-t-cyan-400" />
          <h2 className="font-display text-2xl font-bold text-white">
            กำลังรอสัญญาณจากห้อง PIN {activePin}...
          </h2>
          <p className="text-sm text-slate-400">
            ตรวจสอบว่าแท็บ Teacher Controller เปิดใช้งาน PIN นี้แล้ว หรือสลับช่องทางเชื่อมต่อ / โหมดออฟไลน์ด้านล่าง
          </p>
          <StageSyncSelector
            pin={activePin}
            compact
            onSyncConfigChanged={handleSyncConfigChanged}
          />
          <div className="flex justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={goToStagePinSelection}
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              เปลี่ยนรหัส PIN
            </button>
            <button
              type="button"
              onClick={() => setOfflineStandby(true)}
              className="rounded-xl bg-amber-500/20 px-4 py-2 text-xs font-semibold text-amber-200"
            >
              ใช้โหมดออฟไลน์
            </button>
          </div>
        </div>
        <BrandFooter compact />
      </div>
    );
  }

  const joinUrl = buildStudentJoinUrl(session.pin);
  const { stage } = session;

  return (
    <div className="relative min-h-screen bg-[#090D16] text-slate-100 flex flex-col justify-between overflow-hidden">
      {/* Blackout Full-Screen Overlay */}
      {stage.isBlackout && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-black p-8 text-center transition-opacity duration-300">
          <div className="rounded-full border border-slate-800 bg-slate-950 px-4 py-1.5 text-xs font-semibold uppercase tracking-widest text-slate-400">
            BLACKOUT MODE • PIN {session.pin}
          </div>
          <h1 className="font-display mt-6 text-5xl font-extrabold tracking-tight text-white md:text-8xl">
            {stage.blackoutMessage || 'วางปากกา มองครู'}
          </h1>
          <p className="mt-4 text-lg text-slate-500">กรุณาฟังคำอธิบายจากคุณครูหน้าชั้นเรียน</p>
        </div>
      )}

      {/* Minimal Top Bar */}
      <header className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/70 bg-slate-950/60 px-6 py-3.5 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <span className="rounded-xl border border-cyan-400/30 bg-cyan-500/15 px-3.5 py-1 font-mono text-lg font-extrabold tracking-widest text-cyan-300">
            PIN {session.pin}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-slate-300">
            <Users className="h-3.5 w-3.5 text-emerald-400" />
            เช็กชื่อแล้ว {attendanceSummary.count} คน
          </span>
          {session.isLocked && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-3 py-1 text-xs font-bold text-amber-200 ring-1 ring-amber-400/30">
              <Lock className="h-3.5 w-3.5" />
              ล็อกคำตอบแล้ว
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <ConnectionBadge syncState={syncState} syncMode={syncMode} isOnline={isOnline} />
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800"
            title="เต็มหน้าจอ"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={goToStagePinSelection}
            className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
          >
            เปลี่ยนห้อง
          </button>
        </div>
      </header>

      {/* Main Stage Display Canvas */}
      <main className="relative z-10 flex flex-1 items-center justify-center p-6 md:p-10">
        {stage.payload.kind === 'welcome' && (
          <div className="mx-auto grid w-full max-w-5xl items-center gap-10 rounded-3xl border border-slate-800 bg-slate-900/60 p-8 shadow-2xl md:grid-cols-[1.15fr_0.85fr] md:p-12">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-cyan-300">
                STAGE DISPLAY • READ-ONLY
              </div>
              <h1
                style={{ fontSize: 'clamp(2.25rem, 4.5vw, 4rem)' }}
                className="font-display mt-5 font-extrabold leading-tight text-white"
              >
                {stage.payload.data.title}
              </h1>
              <p className="mt-4 text-lg text-slate-300">{stage.payload.data.subtitle}</p>

              <div className="mt-8 inline-block rounded-3xl border border-cyan-500/40 bg-slate-950 px-8 py-5">
                <div className="text-xs font-bold uppercase tracking-widest text-cyan-300">
                  CLASSROOM PIN
                </div>
                <div className="font-mono mt-1 text-6xl font-extrabold tracking-[0.25em] text-white md:text-7xl">
                  {session.pin}
                </div>
              </div>

              {attendanceSummary.recentNicknames.length > 0 && (
                <div className="mt-7">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    เพิ่งเช็กชื่อเข้ามา:
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {attendanceSummary.recentNicknames.map((st, idx) => (
                      <span
                        key={`${st.no}-${st.nickname}-${st.joinedAt}-${idx}`}
                        className="animate-spotlight rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3.5 py-1 text-sm font-semibold text-emerald-200"
                      >
                        #{st.no} {st.nickname}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-col items-center justify-center rounded-3xl bg-white p-7 text-slate-900 shadow-2xl">
              <QRCodeSVG value={joinUrl} size={270} level="M" />
              <div className="mt-4 text-center text-sm font-bold text-slate-800">
                สแกนเพื่อเช็กชื่อเข้าห้องทันที
              </div>
              <div className="mt-1 break-all text-center font-mono text-xs text-slate-500">
                {joinUrl}
              </div>
            </div>
          </div>
        )}

        {stage.payload.kind === 'timer' && computedTimer && (
          <div className="flex w-full max-w-4xl flex-col items-center text-center">
            <div className="flex flex-wrap justify-center gap-2">
              {stage.payload.data.phases.map((phase, idx) => {
                const isCurrent = idx === computedTimer.phaseIndex;
                const isDone = idx < computedTimer.phaseIndex || computedTimer.isCompleted;
                return (
                  <span
                    key={phase.id}
                    className={`rounded-full px-4 py-1.5 text-sm font-bold transition ${
                      isCurrent && !computedTimer.isCompleted
                        ? 'bg-cyan-500 text-slate-950 shadow-lg shadow-cyan-500/30'
                        : isDone
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-slate-900 text-slate-500'
                    }`}
                  >
                    {idx + 1}. {phase.label}
                  </span>
                );
              })}
            </div>

            <div className="relative mt-8 flex h-72 w-72 items-center justify-center md:h-96 md:w-96">
              <svg className="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 120 120">
                <circle
                  cx="60"
                  cy="60"
                  r="54"
                  fill="none"
                  stroke="rgba(30,41,59,0.9)"
                  strokeWidth="6"
                />
                <circle
                  cx="60"
                  cy="60"
                  r="54"
                  fill="none"
                  stroke={computedTimer.isCompleted ? '#10b981' : '#22d3ee'}
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={339.292}
                  strokeDashoffset={339.292 * (1 - computedTimer.progressRatio)}
                  className="transition-all duration-300"
                />
              </svg>
              <div className="z-10">
                <div className="inline-flex items-center gap-1.5 text-sm font-semibold uppercase tracking-widest text-cyan-300">
                  <Timer className="h-4 w-4" />
                  {computedTimer.isCompleted
                    ? 'TIME UP!'
                    : computedTimer.currentPhase?.label ?? 'TIMER'}
                </div>
                <div className="font-mono mt-2 text-7xl font-extrabold tracking-tight text-white md:text-8xl">
                  {formatMmSs(computedTimer.remainingSec)}
                </div>
              </div>
            </div>
          </div>
        )}

        {stage.payload.kind === 'picker' && (
          <div className="flex w-full max-w-4xl flex-col items-center text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-4 py-1.5 text-sm font-bold text-indigo-200">
              <Shuffle className="h-4 w-4" />
              สุ่มผู้โชคดีแบบไม่ซ้ำ • เหลือ {stage.payload.data.remainingCount}/
              {stage.payload.data.totalCount} คน
            </div>

            <div className="mt-8 w-full rounded-3xl border border-slate-800 bg-slate-900/80 px-8 py-16 shadow-2xl">
              {spinningName ? (
                <div className="animate-spin-slot font-display text-6xl font-extrabold text-cyan-300 md:text-8xl">
                  {spinningName}
                </div>
              ) : stage.payload.data.selectedStudent ? (
                <div key={stage.payload.data.spinNonce} className="animate-spotlight">
                  <div className="font-mono text-2xl font-bold text-cyan-300">
                    เลขที่ {stage.payload.data.selectedStudent.no}
                  </div>
                  <div className="font-display mt-3 text-6xl font-extrabold text-white md:text-8xl">
                    {stage.payload.data.selectedStudent.nickname}
                  </div>
                </div>
              ) : (
                <div className="font-display text-4xl font-bold text-slate-400 md:text-5xl">
                  รอครูสุ่มชื่อนักเรียน...
                </div>
              )}
            </div>
          </div>
        )}

        {stage.payload.kind === 'sound' && (
          <SoundMeterStageView
            thresholdDb={stage.payload.data.thresholdDb}
            label={stage.payload.data.label}
            soundMeter={soundMeter}
          />
        )}

        {stage.payload.kind === 'prompt' && (
          <div className="w-full max-w-4xl space-y-6">
            <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-8 shadow-2xl md:p-12">
              <div className="text-xs font-bold uppercase tracking-widest text-cyan-300">
                {stage.payload.data.title}
              </div>
              <h2 className="font-display mt-4 text-3xl font-extrabold leading-snug text-white md:text-5xl">
                {stage.payload.data.question}
              </h2>
            </div>

            {stage.isRevealed && stage.payload.data.answerPreview ? (
              <div className="animate-spotlight rounded-3xl border border-emerald-400/40 bg-emerald-950/50 p-8 shadow-xl">
                <div className="text-xs font-bold uppercase tracking-widest text-emerald-300">
                  เฉลยคำตอบ (REVEALED)
                </div>
                <div className="font-display mt-3 text-2xl font-bold text-white md:text-4xl">
                  {stage.payload.data.answerPreview}
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-3 rounded-3xl border border-dashed border-slate-800 bg-slate-950/60 p-6 text-slate-400">
                <EyeOff className="h-5 w-5" />
                <span className="text-base font-semibold">รอคุณครูกดเปิดเฉลย...</span>
              </div>
            )}
          </div>
        )}

        {stage.payload.kind === 'media' &&
          (stage.payload.data.url ? (
            <StageMediaView media={stage.payload.data} />
          ) : (
            <div className="rounded-3xl border border-dashed border-slate-800 bg-slate-950/70 p-12 text-center text-lg font-semibold text-slate-400">
              คุณครูกำลังเลือกสื่อ / สไลด์ขึ้นจอทีวี...
            </div>
          ))}

        {stage.payload.kind === 'whiteboard' && (
          <div className="w-full max-w-6xl">
            <WhiteboardCanvas
              strokes={stage.payload.data.strokes}
              background={stage.payload.data.background}
              interactive={false}
              className="w-full"
            />
          </div>
        )}

        {stage.payload.kind === 'canvas' && (
          <div className="relative w-full max-w-[min(100%,calc((100vh-5.5rem)*16/9))]">
            <SmartBoardCanvas
              page={
                stage.payload.data.pages[stage.payload.data.activePageIndex] ??
                stage.payload.data.pages[0]
              }
              laser={stage.payload.data.laser}
              presenter={stage.payload.data.presenter}
              interactive={false}
              pin={session.pin}
              joinUrl={joinUrl}
              roster={[]}
              pickedStudentIds={[]}
              attendance={[]}
              activityResponses={[]}
              nowMs={nowMs}
              stageSoundMeter={soundMeter}
            />
            {stage.payload.data.exitTicket?.active && (() => {
              const et = stage.payload.data.exitTicket!;
              return (
                <div className="animate-spotlight absolute inset-x-4 bottom-4 z-30 rounded-3xl border border-sun/60 bg-ink/95 p-5 text-paper shadow-2xl backdrop-blur-md">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-coral px-3 py-0.5 text-xs font-extrabold text-ink">
                      {et.title}
                    </span>
                    <span className="text-xs font-semibold text-sun">
                      {et.isRevealed ? 'เฉลยแล้ว' : 'ตอบบนมือถือนักเรียนได้เลย'}
                    </span>
                  </div>
                  <h2
                    style={{ fontSize: 'clamp(1.25rem, 2.2vw, 2rem)' }}
                    className="font-display mt-2 font-extrabold text-paper"
                  >
                    {et.question}
                  </h2>
                  {et.options.length > 0 && (
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {et.options.map((opt, idx) => {
                        const isCorrect = et.isRevealed && et.correctIndex === idx;
                        return (
                          <div
                            key={idx}
                            className={`rounded-2xl border px-4 py-2.5 text-sm font-bold ${
                              isCorrect
                                ? 'border-mint bg-mint text-ink'
                                : 'border-paper/20 bg-paper/10 text-paper'
                            }`}
                          >
                            {idx + 1}. {opt}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </main>

      <BrandFooter compact />
    </div>
  );
}

function SoundMeterStageView({
  thresholdDb,
  label,
  soundMeter,
}: {
  thresholdDb: number;
  label: string;
  soundMeter: ReturnType<typeof useStageSoundMeter>;
}) {
  const isOverThreshold = soundMeter.isListening && soundMeter.db >= thresholdDb;
  const zoneColor = !soundMeter.isListening
    ? 'text-slate-300'
    : isOverThreshold
      ? 'text-rose-400'
      : soundMeter.db >= thresholdDb - 10
        ? 'text-amber-300'
        : 'text-emerald-300';

  return (
    <div className="w-full max-w-4xl rounded-3xl border border-slate-800 bg-slate-900/80 p-8 text-center shadow-2xl md:p-12">
      <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-4 py-1.5 text-sm font-bold text-cyan-200">
        <Mic className="h-4 w-4" />
        {label}
      </div>

      {isOverThreshold && (
        <div className="animate-pulse-soft mt-5 inline-flex items-center gap-2 rounded-2xl border border-rose-500/50 bg-rose-500/20 px-6 py-3 text-lg font-extrabold text-rose-200">
          <AlertTriangle className="h-6 w-6 text-rose-400" />
          เสียงดังเกินเกณฑ์ {thresholdDb} dB แล้วครับ! กรุณาลดเสียงลงหน่อยนะ
        </div>
      )}

      <div className="mt-6 flex flex-col items-center justify-center">
        <div className={`font-mono text-8xl font-extrabold tracking-tight md:text-9xl ${zoneColor}`}>
          {soundMeter.isListening ? soundMeter.db : '--'}
          <span className="ml-2 text-3xl text-slate-400">dB</span>
        </div>
        <div className="mt-2 text-sm text-slate-400">
          เกณฑ์แจ้งเตือน: <strong className="text-white">{thresholdDb} dB</strong> • สูงสุด:{' '}
          <strong className="text-white">{soundMeter.peakDb} dB</strong>
        </div>
      </div>

      {/* Equalizer Bars */}
      <div className="mx-auto mt-8 flex h-32 max-w-2xl items-end justify-center gap-2">
        {soundMeter.bars.map((val, idx) => {
          const barColor = isOverThreshold
            ? 'bg-rose-500'
            : val > 65
              ? 'bg-amber-400'
              : 'bg-cyan-400';
          return (
            <div
              key={idx}
              className={`w-4 rounded-t-lg transition-all duration-75 ${barColor}`}
              style={{ height: `${Math.max(10, val)}%` }}
            />
          );
        })}
      </div>

      {soundMeter.error && (
        <div className="mt-6 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
          {soundMeter.error}
        </div>
      )}

      <div className="mt-8 flex justify-center">
        {soundMeter.isListening ? (
          <button
            type="button"
            onClick={soundMeter.stopListening}
            className="inline-flex items-center gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/15 px-6 py-3.5 text-base font-bold text-rose-200 hover:bg-rose-500/25"
          >
            <MicOff className="h-5 w-5" />
            ปิดไมโครโฟนฝั่งจอ Stage
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void soundMeter.startListening()}
            className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-7 py-4 text-base font-bold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110"
          >
            <Mic className="h-5 w-5" />
            เปิดไมโครโฟนวัดเสียงฝั่งจอ Stage
          </button>
        )}
      </div>
    </div>
  );
}
