import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  Mic,
  Monitor,
  MonitorOff,
  Pause,
  PenTool,
  Play,
  Plus,
  Presentation,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Shuffle,
  SkipForward,
  Sparkles,
  Timer,
  Trash2,
  Undo2,
  Unlock,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BrandFooter } from '../components/BrandFooter';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { MediaPresenterPanel } from '../components/MediaPresenterPanel';
import { PrintablePinCard } from '../components/PrintablePinCard';
import { TrafficLightPrivatePanel } from '../components/TrafficLightPrivatePanel';
import { WhiteboardCanvas } from '../components/WhiteboardCanvas';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { downloadAttendanceCsv } from '../lib/csvExport';
import {
  formatRosterText,
  loadTeacherRoster,
  parseRosterText,
  pickNextStudent,
  saveTeacherRoster,
} from '../lib/namePicker';
import {
  TIMER_PRESETS,
  computeTimerDisplay,
  createInitialTimerPayload,
  formatMmSs,
  pauseTimerPayload,
  resetTimerPayload,
  skipTimerPhasePayload,
  startTimerPayload,
} from '../lib/timerEngine';
import { popUndo, pushUndo } from '../lib/undoStack';
import { buildStudentJoinUrl, createControllerSync } from '../services/sync';
import type {
  AttendanceDoc,
  ControllerUndoSnapshot,
  MediaPayload,
  NamePickerPayload,
  PickedStudentRef,
  PresenceDoc,
  PrivateTeacherDoc,
  SessionDoc,
  SoundMeterPayload,
  SoundSensitivity,
  StageState,
  StageWidgetType,
  TimerPayload,
  TimerPhase,
  TrafficLightStats,
  WhiteboardBackground,
  WhiteboardPayload,
  WhiteboardStroke,
} from '../types';

const ACTIVE_PIN_KEY = 'gorclass_active_controller_pin_v1';
const CONTROLLER_DEVICE_KEY = 'gorclass_controller_device_id_v1';

function generatePin(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function getOrCreatePin(): string {
  const existing = window.localStorage.getItem(ACTIVE_PIN_KEY);
  if (existing && /^\d{4}$/.test(existing)) return existing;
  const created = generatePin();
  window.localStorage.setItem(ACTIVE_PIN_KEY, created);
  return created;
}

function getControllerDeviceId(): string {
  const existing = window.localStorage.getItem(CONTROLLER_DEVICE_KEY);
  if (existing) return existing;
  const id = `ctrl-${Math.random().toString(36).slice(2, 10)}`;
  window.localStorage.setItem(CONTROLLER_DEVICE_KEY, id);
  return id;
}

export function ControllerPage() {
  const sync = useMemo(() => createControllerSync(), []);
  const deviceId = useMemo(() => getControllerDeviceId(), []);

  const [pin, setPin] = useState<string>(() => getOrCreatePin());
  const [tid, setTid] = useState<string>('');
  const [session, setSession] = useState<SessionDoc | null>(null);
  const [privDoc, setPrivDoc] = useState<PrivateTeacherDoc | null>(null);
  const [attendance, setAttendance] = useState<AttendanceDoc[]>([]);
  const [presence, setPresence] = useState<PresenceDoc[]>([]);
  const [trafficStats, setTrafficStats] = useState<TrafficLightStats>({
    green: 0,
    yellow: 0,
    red: 0,
    total: 0,
    resetNonce: 0,
  });

  const [undoStack, setUndoStack] = useState<ControllerUndoSnapshot[]>([]);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);
  const [attendanceQuery, setAttendanceQuery] = useState('');

  // Local editable states synced to Stage/Private
  const [notesDraft, setNotesDraft] = useState('');
  const [answerKeyDraft, setAnswerKeyDraft] = useState('');
  const [notesSavedAt, setNotesSavedAt] = useState<number | null>(null);
  const [promptTitle, setPromptTitle] = useState('คำถามชวนคิดประจำคาบ');
  const [promptQuestion, setPromptQuestion] = useState('จากบทเรียนวันนี้ นักเรียนคิดว่าจุดใดสำคัญที่สุดเพราะเหตุใด?');

  // Timer local state (continues smoothly offline)
  const [timerPayload, setTimerPayload] = useState<TimerPayload>(() =>
    createInitialTimerPayload(TIMER_PRESETS[0], true),
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Name Picker local pool
  const [roster, setRoster] = useState<PickedStudentRef[]>(() => loadTeacherRoster());
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [pickerHistory, setPickerHistory] = useState<PickedStudentRef[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<PickedStudentRef | null>(null);
  const [pickerTts, setPickerTts] = useState(true);
  const [showRosterEditor, setShowRosterEditor] = useState(false);
  const [rosterTextDraft, setRosterTextDraft] = useState(() => formatRosterText(loadTeacherRoster()));

  // Sound Meter config
  const [soundPayload, setSoundPayload] = useState<SoundMeterPayload>({
    thresholdDb: 75,
    sensitivity: 'normal',
    label: 'โหมดทำงานกลุ่ม (คุมเสียงไม่เกิน 75 dB)',
  });

  // Media Presenter & Live Whiteboard states
  const [mediaPayload, setMediaPayload] = useState<MediaPayload | null>(null);
  const [whiteboardPayload, setWhiteboardPayload] = useState<WhiteboardPayload>({
    background: 'dark',
    strokes: [],
    clearNonce: 0,
  });

  const notesHydratedRef = useRef(false);

  const sendBeat = useCallback(async () => {
    if (!pin) return;
    await sync.sendHeartbeat(pin, deviceId);
  }, [sync, pin, deviceId]);

  const { isOnline, syncState, syncMode } = useNetworkStatus(sendBeat);

  // Initialize / resume session
  useEffect(() => {
    let active = true;
    notesHydratedRef.current = false;

    async function boot() {
      try {
        const teacherId = await sync.getTeacherId();
        if (!active) return;
        setTid(teacherId);

        let targetPin = pin;
        let created: SessionDoc | null = null;
        for (let attempt = 0; attempt < 5; attempt += 1) {
          try {
            created = await sync.createOrResumeSession({
              pin: targetPin,
              title: 'ห้องเรียน Smart Board (MVP)',
              durationHours: 4,
            });
            break;
          } catch {
            // Rotate PIN on collision with another teacher's active session
            targetPin = generatePin();
          }
        }

        if (!active || !created) return;
        if (targetPin !== pin) {
          window.localStorage.setItem(ACTIVE_PIN_KEY, targetPin);
          setPin(targetPin);
        }
        setSession(created);
        if (created.stage.payload.kind === 'timer') {
          setTimerPayload(created.stage.payload.data);
        } else if (created.stage.payload.kind === 'sound') {
          setSoundPayload(created.stage.payload.data);
        } else if (created.stage.payload.kind === 'prompt') {
          setPromptTitle(created.stage.payload.data.title);
          setPromptQuestion(created.stage.payload.data.question);
        } else if (created.stage.payload.kind === 'media') {
          setMediaPayload(created.stage.payload.data);
        } else if (created.stage.payload.kind === 'whiteboard') {
          setWhiteboardPayload(created.stage.payload.data);
        }
      } catch {
        // Handled safely via offline/local fallback state
      }
    }

    void boot();

    return () => {
      active = false;
    };
  }, [sync, pin]);

  // Subscribe to session, private/{tid}, attendance, presence
  useEffect(() => {
    if (!pin || !tid) return;

    const unsubSession = sync.subscribeSession(pin, (next) => {
      if (next) setSession(next);
    });
    const unsubPrivate = sync.subscribePrivateData(pin, tid, (priv) => {
      setPrivDoc(priv);
      if (priv && !notesHydratedRef.current) {
        setNotesDraft(priv.notes ?? '');
        setAnswerKeyDraft(priv.answerKey ?? '');
        notesHydratedRef.current = true;
      }
    });
    const unsubAttendance = sync.subscribeAttendance(pin, setAttendance);
    const unsubPresence = sync.subscribePresence(pin, setPresence);

    return () => {
      unsubSession();
      unsubPrivate();
      unsubAttendance();
      unsubPresence();
    };
  }, [sync, pin, tid]);

  const trafficNonce = session?.stage.trafficResetNonce ?? 0;

  useEffect(() => {
    if (!pin) return;
    return sync.subscribeTrafficLight(pin, trafficNonce, setTrafficStats);
  }, [sync, pin, trafficNonce]);

  // Local timer tick for live preview
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(id);
  }, []);

  const computedTimer = useMemo(
    () => computeTimerDisplay(timerPayload, nowMs),
    [timerPayload, nowMs],
  );

  // Debounced private notes / answerKey persistence
  useEffect(() => {
    if (!pin || !tid || !notesHydratedRef.current) return;
    const handle = window.setTimeout(() => {
      void sync
        .savePrivateData(pin, tid, {
          notes: notesDraft,
          answerKey: answerKeyDraft,
        })
        .then(() => {
          setNotesSavedAt(Date.now());
        });
    }, 400);
    return () => window.clearTimeout(handle);
  }, [notesDraft, answerKeyDraft, pin, tid, sync]);

  const pushUndoSnapshot = useCallback(
    (label: string) => {
      if (!session) return;
      setUndoStack((prev) =>
        pushUndo(prev, {
          stage: structuredClone(session.stage),
          isLocked: session.isLocked,
          label,
          timestamp: Date.now(),
        }),
      );
    },
    [session],
  );

  const handleUndo = async () => {
    const { snapshot, remaining } = popUndo(undoStack);
    if (!snapshot || !session) return;
    setUndoStack(remaining);
    await sync.updateStage(pin, snapshot.stage);
    if (snapshot.isLocked !== session.isLocked) {
      await sync.setLocked(pin, snapshot.isLocked);
    }
    if (snapshot.stage.payload.kind === 'timer') {
      setTimerPayload(snapshot.stage.payload.data);
    }
  };

  const handleRotatePin = async () => {
    if (session) {
      await sync.endSession(session.pin);
    }
    const nextPin = generatePin();
    window.localStorage.setItem(ACTIVE_PIN_KEY, nextPin);
    setUndoStack([]);
    setPickedIds([]);
    setPickerHistory([]);
    setSelectedStudent(null);
    setPin(nextPin);
  };

  const switchWidget = async (widget: StageWidgetType) => {
    if (!session) return;
    pushUndoSnapshot(`สลับโหมดเป็น ${widget}`);

    let nextStage: StageState = {
      ...session.stage,
      widget,
      isBlackout: false,
      updatedAt: Date.now(),
    };

    if (widget === 'welcome') {
      nextStage = {
        ...nextStage,
        payload: {
          kind: 'welcome',
          data: {
            title: 'ยินดีต้อนรับสู่ห้องเรียน',
            subtitle: 'สแกน QR Code หรือกรอกรหัส PIN 4 หลักเพื่อเช็กชื่อและร่วมกิจกรรม',
          },
        },
      };
    } else if (widget === 'timer') {
      nextStage = {
        ...nextStage,
        payload: { kind: 'timer', data: timerPayload },
      };
    } else if (widget === 'picker') {
      const remaining = roster.length - pickedIds.length;
      const pickerPayload: NamePickerPayload = {
        selectedStudent,
        isSpinning: false,
        spinNonce: session.stage.payload.kind === 'picker' ? session.stage.payload.data.spinNonce : 0,
        remainingCount: Math.max(0, remaining),
        totalCount: roster.length,
        pickedHistory: pickerHistory,
        ttsEnabled: pickerTts,
      };
      nextStage = {
        ...nextStage,
        payload: { kind: 'picker', data: pickerPayload },
      };
    } else if (widget === 'sound') {
      nextStage = {
        ...nextStage,
        payload: { kind: 'sound', data: soundPayload },
      };
    } else if (widget === 'prompt') {
      nextStage = {
        ...nextStage,
        payload: {
          kind: 'prompt',
          data: {
            title: promptTitle,
            question: promptQuestion,
            ...(session.stage.isRevealed && answerKeyDraft ? { answerPreview: answerKeyDraft } : {}),
          },
        },
      };
    } else if (widget === 'media') {
      nextStage = {
        ...nextStage,
        payload: {
          kind: 'media',
          data: mediaPayload ?? {
            mediaType: 'image',
            title: 'ยังไม่ได้เลือกสื่อ',
            url: '',
            annotations: [],
          },
        },
      };
    } else if (widget === 'whiteboard') {
      nextStage = {
        ...nextStage,
        payload: {
          kind: 'whiteboard',
          data: whiteboardPayload,
        },
      };
    }

    await sync.updateStage(pin, nextStage);
  };

  const handlePublishMedia = async (nextMedia: MediaPayload) => {
    setMediaPayload(nextMedia);
    if (!session) return;
    await sync.updateStage(pin, {
      ...session.stage,
      widget: 'media',
      isBlackout: false,
      payload: { kind: 'media', data: nextMedia },
      updatedAt: Date.now(),
    });
  };

  const handleWhiteboardChange = async (
    strokes: WhiteboardStroke[],
    background: WhiteboardBackground = whiteboardPayload.background,
  ) => {
    const nextWb: WhiteboardPayload = {
      ...whiteboardPayload,
      strokes,
      background,
      clearNonce: strokes.length === 0 ? whiteboardPayload.clearNonce + 1 : whiteboardPayload.clearNonce,
    };
    setWhiteboardPayload(nextWb);
    if (!session) return;
    await sync.updateStage(pin, {
      ...session.stage,
      widget: 'whiteboard',
      isBlackout: false,
      payload: { kind: 'whiteboard', data: nextWb },
      updatedAt: Date.now(),
    });
  };

  const handleToggleBlackout = async () => {
    if (!session) return;
    const nextVal = !session.stage.isBlackout;
    pushUndoSnapshot(nextVal ? 'พักจอ Blackout' : 'ยกเลิกพักจอ');
    await sync.setBlackout(pin, nextVal, 'วางปากกา มองครู');
  };

  const handleToggleLock = async () => {
    if (!session) return;
    const nextVal = !session.isLocked;
    pushUndoSnapshot(nextVal ? 'ล็อกคำตอบ' : 'ปลดล็อกคำตอบ');
    await sync.setLocked(pin, nextVal);
  };

  const handleToggleReveal = async () => {
    if (!session) return;
    const nextVal = !session.stage.isRevealed;
    pushUndoSnapshot(nextVal ? 'เปิดเฉลย' : 'ซ่อนเฉลย');
    // Only pass answerKeyDraft when revealing = true; never leak when hidden
    await sync.setReveal(pin, nextVal, nextVal ? answerKeyDraft : undefined);
  };

  // Timer Actions
  const syncTimerToStage = async (nextTimer: TimerPayload) => {
    setTimerPayload(nextTimer);
    if (!session) return;
    await sync.updateStage(pin, {
      ...session.stage,
      widget: 'timer',
      isBlackout: false,
      payload: { kind: 'timer', data: nextTimer },
      updatedAt: Date.now(),
    });
  };

  const handleTimerPreset = async (presetId: string) => {
    const preset = TIMER_PRESETS.find((p) => p.id === presetId) ?? TIMER_PRESETS[0];
    pushUndoSnapshot(`ตั้งเวลา ${preset.name}`);
    const next = createInitialTimerPayload(preset, timerPayload.ttsEnabled);
    await syncTimerToStage(next);
  };

  const handleUpdatePhase = (idx: number, patch: Partial<TimerPhase>) => {
    const nextPhases = timerPayload.phases.map((p, i) => (i === idx ? { ...p, ...patch } : p));
    const current = nextPhases[timerPayload.currentPhaseIndex];
    const next: TimerPayload = {
      ...timerPayload,
      phases: nextPhases,
      remainingSec:
        !timerPayload.isRunning && idx === timerPayload.currentPhaseIndex && current
          ? current.durationSec
          : timerPayload.remainingSec,
      updatedAtMs: Date.now(),
    };
    void syncTimerToStage(next);
  };

  const handleAddPhase = () => {
    const nextPhases: TimerPhase[] = [
      ...timerPayload.phases,
      {
        id: `phase-${Date.now()}`,
        label: `ขั้นที่ ${timerPayload.phases.length + 1}`,
        durationSec: 60,
        color: 'indigo',
      },
    ];
    void syncTimerToStage({ ...timerPayload, phases: nextPhases, updatedAtMs: Date.now() });
  };

  const handleRemovePhase = (idx: number) => {
    if (timerPayload.phases.length <= 1) return;
    const nextPhases = timerPayload.phases.filter((_, i) => i !== idx);
    const nextIdx = Math.min(timerPayload.currentPhaseIndex, nextPhases.length - 1);
    void syncTimerToStage({
      ...timerPayload,
      phases: nextPhases,
      currentPhaseIndex: nextIdx,
      remainingSec: nextPhases[nextIdx].durationSec,
      isRunning: false,
      startedAtMs: null,
      updatedAtMs: Date.now(),
    });
  };

  // Name Picker Actions
  const handlePickStudent = async () => {
    if (!session) return;
    const result = pickNextStudent(roster, pickedIds);
    if (!result.picked) return;

    pushUndoSnapshot(`สุ่มชื่อ ${result.picked.nickname}`);
    const nextHistory = [result.picked, ...pickerHistory].slice(0, 10);
    setPickedIds(result.nextPickedIds);
    setSelectedStudent(result.picked);
    setPickerHistory(nextHistory);

    const prevNonce =
      session.stage.payload.kind === 'picker' ? session.stage.payload.data.spinNonce : 0;

    await sync.updateStage(pin, {
      ...session.stage,
      widget: 'picker',
      isBlackout: false,
      payload: {
        kind: 'picker',
        data: {
          selectedStudent: result.picked,
          isSpinning: true,
          spinNonce: prevNonce + 1,
          remainingCount: result.remainingPool.length,
          totalCount: roster.length,
          pickedHistory: nextHistory,
          ttsEnabled: pickerTts,
        },
      },
      updatedAt: Date.now(),
    });
  };

  const handleResetPicker = async () => {
    if (!session) return;
    pushUndoSnapshot('รีเซ็ตรายชื่อสุ่ม');
    setPickedIds([]);
    setSelectedStudent(null);
    setPickerHistory([]);
    await sync.updateStage(pin, {
      ...session.stage,
      widget: 'picker',
      payload: {
        kind: 'picker',
        data: {
          selectedStudent: null,
          isSpinning: false,
          spinNonce: 0,
          remainingCount: roster.length,
          totalCount: roster.length,
          pickedHistory: [],
          ttsEnabled: pickerTts,
        },
      },
      updatedAt: Date.now(),
    });
  };

  const handleSaveRoster = () => {
    const parsed = parseRosterText(rosterTextDraft);
    if (parsed.length === 0) return;
    setRoster(parsed);
    saveTeacherRoster(parsed);
    setPickedIds([]);
    setSelectedStudent(null);
    setPickerHistory([]);
    setShowRosterEditor(false);
  };

  // Sound Meter Remote Config
  const updateSoundConfig = async (thresholdDb: number, sensitivity: SoundSensitivity, label: string) => {
    const next: SoundMeterPayload = { thresholdDb, sensitivity, label };
    setSoundPayload(next);
    if (!session) return;
    await sync.updateStage(pin, {
      ...session.stage,
      widget: 'sound',
      isBlackout: false,
      payload: { kind: 'sound', data: next },
      updatedAt: Date.now(),
    });
  };

  const handlePushPrompt = async () => {
    if (!session) return;
    pushUndoSnapshot('ส่งโจทย์ขึ้นจอ');
    await sync.updateStage(pin, {
      ...session.stage,
      widget: 'prompt',
      isBlackout: false,
      payload: {
        kind: 'prompt',
        data: {
          title: promptTitle.trim() || 'คำถามประจำคาบ',
          question: promptQuestion.trim(),
          ...(session.stage.isRevealed && answerKeyDraft ? { answerPreview: answerKeyDraft } : {}),
        },
      },
      updatedAt: Date.now(),
    });
  };

  const handleCopyJoinLink = async () => {
    const url = buildStudentJoinUrl(pin);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedMsg('คัดลอกลิงก์นักเรียนแล้ว');
      window.setTimeout(() => setCopiedMsg(null), 2000);
    } catch {
      setCopiedMsg(url);
    }
  };

  const joinUrl = buildStudentJoinUrl(pin);
  const stageConnected = presence.some(
    (p) => p.role === 'stage' && Date.now() - p.lastSeen < 45000,
  );
  const activeWidget = session?.stage.widget ?? 'welcome';
  const isBlackout = session?.stage.isBlackout ?? false;
  const isLocked = session?.isLocked ?? false;
  const isRevealed = session?.stage.isRevealed ?? false;

  const filteredAttendance = attendance.filter((row) => {
    const q = attendanceQuery.trim().toLowerCase();
    if (!q) return true;
    return row.nickname.toLowerCase().includes(q) || row.no.toLowerCase().includes(q);
  });

  const remainingStudentsCount = Math.max(0, roster.length - pickedIds.length);
  const lastUndo = undoStack[undoStack.length - 1];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Command Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-6">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-600 text-slate-950 shadow-md"
              title="กลับหน้าหลัก"
            >
              <Sparkles className="h-5 w-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-base font-bold text-white md:text-lg">
                  Teacher Controller
                </h1>
                <ConnectionBadge syncState={syncState} syncMode={syncMode} isOnline={isOnline} />
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      stageConnected ? 'bg-emerald-400' : 'bg-slate-600'
                    }`}
                  />
                  {stageConnected ? 'จอ Stage เชื่อมต่อแล้ว' : 'รอจอ Stage เชื่อมต่อ'}
                </span>
                <span className="inline-flex items-center gap-1 text-cyan-300">
                  <Users className="h-3.5 w-3.5" />
                  นักเรียนเช็กชื่อ {attendance.length} คน
                </span>
              </div>
            </div>
          </div>

          {/* PIN + Quick Links */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 rounded-2xl border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                PIN
              </span>
              <span className="font-mono text-2xl font-extrabold tracking-widest text-white">
                {pin}
              </span>
            </div>

            <button
              type="button"
              onClick={handleCopyJoinLink}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-800"
            >
              <Copy className="h-3.5 w-3.5 text-cyan-400" />
              {copiedMsg ? 'คัดลอกแล้ว!' : 'ลิงก์เข้าเรียน'}
            </button>

            <button
              type="button"
              onClick={() => setShowPrintModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-800"
            >
              <QrCode className="h-3.5 w-3.5 text-indigo-400" />
              QR / พิมพ์
            </button>

            <a
              href={`/stage/${pin}${syncMode === 'lan' ? '?sync=lan' : ''}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
            >
              <Monitor className="h-3.5 w-3.5" />
              เปิดจอ Stage
              <ExternalLink className="h-3 w-3" />
            </a>

            <button
              type="button"
              onClick={() => void handleRotatePin()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-rose-500/40 hover:text-rose-200"
              title="สุ่มรหัส PIN 4 หลักใหม่"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              PIN ใหม่
            </button>
          </div>
        </div>

        {/* Instant Tactical Control Strip */}
        <div className="border-t border-slate-800/70 bg-slate-900/70">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 md:px-6">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleToggleBlackout()}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition active:scale-[0.98] ${
                  isBlackout
                    ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30'
                    : 'border border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700'
                }`}
              >
                {isBlackout ? <Monitor className="h-4 w-4" /> : <MonitorOff className="h-4 w-4" />}
                {isBlackout ? 'กำลังพักจอ (กดเพื่อแสดงผลต่อ)' : 'พักจอ (Blackout)'}
              </button>

              <button
                type="button"
                onClick={() => void handleToggleLock()}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition active:scale-[0.98] ${
                  isLocked
                    ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/25'
                    : 'border border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700'
                }`}
              >
                {isLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
                {isLocked ? 'ล็อกคำตอบอยู่ (Locked)' : 'Lock คำตอบ'}
              </button>

              <button
                type="button"
                onClick={() => void handleToggleReveal()}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition active:scale-[0.98] ${
                  isRevealed
                    ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/25'
                    : 'border border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700'
                }`}
              >
                {isRevealed ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                {isRevealed ? 'เปิดเฉลยบนจออยู่' : 'Reveal เฉลย'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleUndo()}
              disabled={undoStack.length === 0}
              title={lastUndo ? `ย้อนกลับ: ${lastUndo.label}` : 'ไม่มีรายการให้ย้อนกลับ'}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/90 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Undo2 className="h-4 w-4 text-cyan-300" />
              Undo {undoStack.length > 0 ? `(${undoStack.length})` : ''}
            </button>
          </div>
        </div>
      </header>

      {/* Main 2-Column Bento Workspace */}
      <main className="mx-auto grid w-full max-w-7xl flex-1 gap-6 px-4 py-6 md:px-6 lg:grid-cols-[1.2fr_0.95fr]">
        {/* LEFT COLUMN: Public Stage Control Deck */}
        <section className="flex flex-col gap-5">
          {/* Widget Mode Tabs */}
          <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-3">
            <div className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              ควบคุมการแสดงผลบนจอ Stage (Public View)
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {(
                [
                  { id: 'welcome', label: 'QR ต้อนรับ', icon: QrCode },
                  { id: 'media', label: 'ฉายสื่อ/สไลด์', icon: Presentation },
                  { id: 'whiteboard', label: 'กระดานเขียนสด', icon: PenTool },
                  { id: 'timer', label: 'จับเวลา', icon: Timer },
                  { id: 'picker', label: 'สุ่มชื่อ', icon: Shuffle },
                  { id: 'sound', label: 'วัดเสียง', icon: Mic },
                  { id: 'prompt', label: 'โจทย์ & เฉลย', icon: Eye },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = activeWidget === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => void switchWidget(id)}
                    className={`flex items-center justify-center gap-2 rounded-2xl px-3 py-3 text-xs font-bold transition ${
                      active
                        ? 'bg-gradient-to-r from-cyan-500 to-indigo-600 text-white shadow-lg shadow-cyan-500/20'
                        : 'bg-slate-950/70 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Widget Control Panel */}
          <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-6 shadow-xl">
            {activeWidget === 'welcome' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold text-white">
                    หน้าจอต้อนรับ & QR Pairing
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowPrintModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                  >
                    <Printer className="h-4 w-4" />
                    พิมพ์ QR สำรอง
                  </button>
                </div>
                <p className="text-sm text-slate-300">
                  จอ Stage กำลังแสดงรหัส PIN <span className="font-mono font-bold text-cyan-300">{pin}</span>{' '}
                  และ QR Code ให้นักเรียนสแกนเข้าห้องเพื่อเช็กชื่ออัตโนมัติ
                </p>
                <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4 text-xs text-slate-400">
                  ลิงก์เข้าเรียนตรง:{' '}
                  <a href={joinUrl} target="_blank" rel="noreferrer" className="text-cyan-300 underline">
                    {joinUrl}
                  </a>
                </div>
              </div>
            )}

            {activeWidget === 'timer' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      Multi-phase Timer
                    </h2>
                    <p className="text-xs text-slate-400">
                      เปลี่ยนขั้นอัตโนมัติพร้อมเสียงแจ้งเตือน (ทำงานต่อได้แม้เน็ตหลุด)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void syncTimerToStage({
                        ...timerPayload,
                        ttsEnabled: !timerPayload.ttsEnabled,
                        updatedAtMs: Date.now(),
                      })
                    }
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold ${
                      timerPayload.ttsEnabled
                        ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/30'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {timerPayload.ttsEnabled ? (
                      <Volume2 className="h-4 w-4" />
                    ) : (
                      <VolumeX className="h-4 w-4" />
                    )}
                    เสียงอ่านภาษาไทย (TTS)
                  </button>
                </div>

                {/* Live Timer Preview & Controls */}
                <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-950/80 p-5 sm:flex-row">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                      {computedTimer.isCompleted
                        ? 'ครบทุกขั้นตอนแล้ว'
                        : `ขั้นที่ ${computedTimer.phaseIndex + 1}/${timerPayload.phases.length}: ${
                            computedTimer.currentPhase?.label ?? ''
                          }`}
                    </div>
                    <div className="font-mono mt-1 text-5xl font-extrabold text-white">
                      {formatMmSs(computedTimer.remainingSec)}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = computedTimer.isRunning
                          ? pauseTimerPayload(timerPayload)
                          : startTimerPayload(timerPayload);
                        void syncTimerToStage(next);
                      }}
                      className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white transition ${
                        computedTimer.isRunning
                          ? 'bg-amber-600 hover:bg-amber-500'
                          : 'bg-emerald-600 hover:bg-emerald-500'
                      }`}
                    >
                      {computedTimer.isRunning ? (
                        <>
                          <Pause className="h-4 w-4" /> พักเวลา
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4" /> เริ่มนับเวลา
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void syncTimerToStage(skipTimerPhasePayload(timerPayload))}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-3 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                    >
                      <SkipForward className="h-4 w-4" /> ข้ามขั้น
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        pushUndoSnapshot('รีเซ็ตเวลา');
                        void syncTimerToStage(resetTimerPayload(timerPayload));
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-3 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                    >
                      <RotateCcw className="h-4 w-4" /> รีเซ็ต
                    </button>
                  </div>
                </div>

                {/* Presets */}
                <div className="flex flex-wrap gap-2">
                  {TIMER_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => void handleTimerPreset(preset.id)}
                      className="rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-left text-xs transition hover:border-cyan-400/40 hover:bg-slate-800"
                    >
                      <div className="font-bold text-white">{preset.name}</div>
                      <div className="text-[11px] text-slate-400">{preset.description}</div>
                    </button>
                  ))}
                </div>

                {/* Phase Builder */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
                    <span>ลำดับขั้นตอนเวลา</span>
                    <button
                      type="button"
                      onClick={handleAddPhase}
                      className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200"
                    >
                      <Plus className="h-3.5 w-3.5" /> เพิ่มขั้น
                    </button>
                  </div>
                  {timerPayload.phases.map((phase, idx) => (
                    <div
                      key={phase.id}
                      className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-2.5"
                    >
                      <span className="w-6 text-center font-mono text-xs font-bold text-slate-400">
                        {idx + 1}
                      </span>
                      <input
                        type="text"
                        value={phase.label}
                        onChange={(e) => handleUpdatePhase(idx, { label: e.target.value })}
                        className="min-w-[140px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                      />
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={5}
                          max={3600}
                          value={phase.durationSec}
                          onChange={(e) =>
                            handleUpdatePhase(idx, {
                              durationSec: Math.max(5, Number.parseInt(e.target.value || '60', 10)),
                            })
                          }
                          className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-center font-mono text-xs text-white outline-none focus:border-cyan-400"
                        />
                        <span className="text-xs text-slate-400">วิ</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemovePhase(idx)}
                        disabled={timerPayload.phases.length <= 1}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-rose-300 disabled:opacity-30"
                        aria-label="ลบขั้นเวลา"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeWidget === 'picker' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      สุ่มชื่อนักเรียนแบบไม่ซ้ำ (No-Repeat Picker)
                    </h2>
                    <p className="text-xs text-slate-400">
                      เหลือคิวที่ยังไม่ถูกสุ่ม{' '}
                      <span className="font-bold text-cyan-300">
                        {remainingStudentsCount}/{roster.length}
                      </span>{' '}
                      คน
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPickerTts((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold ${
                        pickerTts
                          ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/30'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {pickerTts ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                      อ่านชื่อ
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRosterEditor((v) => !v)}
                      className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                    >
                      {showRosterEditor ? 'ปิดแก้ไขรายชื่อ' : 'แก้ไขรายชื่อ'}
                    </button>
                  </div>
                </div>

                {showRosterEditor && (
                  <div className="space-y-2 rounded-2xl border border-slate-800 bg-slate-950/90 p-4">
                    <div className="text-xs text-slate-300">
                      กรอกรายชื่อ 1 คนต่อ 1 บรรทัด (รูปแบบ: <code className="text-cyan-300">เลขที่ ชื่อเล่น</code>)
                    </div>
                    <textarea
                      rows={5}
                      value={rosterTextDraft}
                      onChange={(e) => setRosterTextDraft(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 p-3 font-mono text-xs text-white outline-none focus:border-cyan-400"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={handleSaveRoster}
                        className="rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400"
                      >
                        บันทึกรายชื่อ ({parseRosterText(rosterTextDraft).length} คน)
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-950/80 p-5 sm:flex-row">
                  <div>
                    <div className="text-xs uppercase tracking-wider text-slate-400">
                      ผู้โชคดีล่าสุด
                    </div>
                    <div className="font-display mt-1 text-2xl font-extrabold text-white">
                      {selectedStudent
                        ? `เลขที่ ${selectedStudent.no} • ${selectedStudent.nickname}`
                        : 'ยังไม่ได้สุ่มในรอบนี้'}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handlePickStudent()}
                      disabled={remainingStudentsCount === 0}
                      className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-cyan-500/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Shuffle className="h-4 w-4" />
                      {remainingStudentsCount === 0 ? 'สุ่มครบทุกคนแล้ว' : 'สุ่มชื่อเลย!'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleResetPicker()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                    >
                      <RotateCcw className="h-4 w-4" /> รีเซ็ตรอบ
                    </button>
                  </div>
                </div>

                {pickerHistory.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-400">สุ่มไปแล้ว:</span>
                    {pickerHistory.map((item) => (
                      <span
                        key={item.sid}
                        className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 text-xs text-slate-300"
                      >
                        #{item.no} {item.nickname}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeWidget === 'sound' && (
              <div className="space-y-5">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Sound Level Meter (ฝั่งจอ Stage)
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    ไมโครโฟนวัดเสียงทำงานเฉพาะบนเครื่องจอใหญ่หน้าห้อง (Stage) ครูปรับเพดานความดังที่ยอมรับได้จากตรงนี้
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-200">
                      เพดานแจ้งเตือนเสียงดัง (Threshold)
                    </span>
                    <span className="font-mono text-2xl font-extrabold text-cyan-300">
                      {soundPayload.thresholdDb} dB
                    </span>
                  </div>
                  <input
                    type="range"
                    min={55}
                    max={95}
                    step={1}
                    value={soundPayload.thresholdDb}
                    onChange={(e) =>
                      void updateSoundConfig(
                        Number.parseInt(e.target.value, 10),
                        soundPayload.sensitivity,
                        soundPayload.label,
                      )
                    }
                    className="mt-4 w-full accent-cyan-400"
                  />
                  <div className="mt-4 grid grid-cols-3 gap-2">
                    {(
                      [
                        {
                          sensitivity: 'quiet',
                          db: 65,
                          title: 'เงียบสงบ',
                          label: 'โหมดอ่าน/สอบเงียบ (65 dB)',
                        },
                        {
                          sensitivity: 'normal',
                          db: 75,
                          title: 'ทำงานกลุ่ม',
                          label: 'โหมดทำงานกลุ่ม (75 dB)',
                        },
                        {
                          sensitivity: 'lively',
                          db: 86,
                          title: 'กิจกรรมคึกคัก',
                          label: 'โหมดกิจกรรมอภิปราย (86 dB)',
                        },
                      ] as const
                    ).map((preset) => (
                      <button
                        key={preset.sensitivity}
                        type="button"
                        onClick={() =>
                          void updateSoundConfig(preset.db, preset.sensitivity, preset.label)
                        }
                        className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                          soundPayload.sensitivity === preset.sensitivity
                            ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                            : 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <div>{preset.title}</div>
                        <div className="font-mono text-[11px] opacity-80">{preset.db} dB</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeWidget === 'prompt' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      โจทย์คำถาม & ระบบซ่อน/เปิดเฉลย
                    </h2>
                    <p className="text-xs text-slate-400">
                      เฉลยในช่อง Private ขวาจะไม่ถูกส่งขึ้นจอ Stage จนกว่าครูจะกดปุ่ม Reveal เฉลย
                    </p>
                  </div>
                </div>

                <input
                  type="text"
                  value={promptTitle}
                  onChange={(e) => setPromptTitle(e.target.value)}
                  placeholder="หัวข้อกิจกรรม"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm font-semibold text-white outline-none focus:border-cyan-400"
                />
                <textarea
                  rows={3}
                  value={promptQuestion}
                  onChange={(e) => setPromptQuestion(e.target.value)}
                  placeholder="พิมพ์คำถามที่จะแสดงบนจอใหญ่..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3.5 text-sm text-white outline-none focus:border-cyan-400"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-400">
                    สถานะเฉลยบนจอ:{' '}
                    <strong className={isRevealed ? 'text-emerald-300' : 'text-amber-300'}>
                      {isRevealed ? 'กำลังเปิดเฉลย' : 'ซ่อนอยู่ (ปลอดภัย)'}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => void handlePushPrompt()}
                    className="rounded-xl bg-cyan-500 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-cyan-400"
                  >
                    อัปเดตโจทย์ขึ้นจอ Stage
                  </button>
                </div>
              </div>
            )}

            {activeWidget === 'media' && (
              <MediaPresenterPanel
                activeMedia={mediaPayload}
                onPublishMedia={(next) => void handlePublishMedia(next)}
              />
            )}

            {activeWidget === 'whiteboard' && (
              <div className="space-y-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    กระดานเขียนสด (Live Whiteboard)
                  </h2>
                  <p className="text-xs text-slate-400">
                    ใช้ปากกา Apple Pencil / S-Pen หรือนิ้ววาดบนแท็บเล็ต ลายเส้นจะขึ้นจอทีวี `/stage` ทันที
                  </p>
                </div>
                <WhiteboardCanvas
                  strokes={whiteboardPayload.strokes}
                  background={whiteboardPayload.background}
                  interactive
                  onStrokesChange={(next) => void handleWhiteboardChange(next)}
                  onBackgroundChange={(bg) =>
                    void handleWhiteboardChange(whiteboardPayload.strokes, bg)
                  }
                />
              </div>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: Strict Teacher Private Layer */}
        <aside className="flex flex-col gap-5">
          {/* Traffic Light Dashboard (with live named roster + auto-dismiss toasts) */}
          <TrafficLightPrivatePanel
            trafficStats={trafficStats}
            attendance={attendance}
            onReset={() => void sync.resetTrafficLight(pin, trafficNonce + 1)}
          />

          {/* Speaker Notes & Answer Key (Private) */}
          <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-indigo-300" />
                <h2 className="font-display text-base font-bold text-white">
                  โพยการสอน & เฉลยส่วนตัว
                </h2>
              </div>
              <span className="text-[11px] text-emerald-300">
                {notesSavedAt || privDoc ? 'บันทึกใน Private Layer แล้ว' : 'กำลังเตรียม...'}
              </span>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Speaker Notes (โพยการสอน — Stage และนักเรียนไม่เห็น)
              </label>
              <textarea
                rows={3}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder="จดลำดับการสอน จุดเน้นย้ำ หรือคำถามต่อยอด..."
                className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-slate-100 outline-none focus:border-indigo-400"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Answer Key (เฉลย — ส่งขึ้นจอ Stage เฉพาะเมื่อกด Reveal เฉลย)
              </label>
              <textarea
                rows={2}
                value={answerKeyDraft}
                onChange={(e) => setAnswerKeyDraft(e.target.value)}
                placeholder="พิมพ์เฉลยคำตอบเก็บไว้ล่วงหน้า..."
                className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-slate-100 outline-none focus:border-emerald-400"
              />
            </div>
          </div>

          {/* Auto-Attendance & Export ปถ.05 */}
          <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-6 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-white">
                  เช็กชื่ออัตโนมัติ (Auto-Attendance)
                </h2>
                <p className="text-xs text-slate-400">
                  เช็กชื่อทันทีที่เข้าผ่าน PIN • รองรับส่งออก ปถ.05
                </p>
              </div>
              <button
                type="button"
                onClick={() => downloadAttendanceCsv(attendance, { pin, title: session?.title })}
                disabled={attendance.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV (ปถ.05)
              </button>
            </div>

            <input
              type="text"
              value={attendanceQuery}
              onChange={(e) => setAttendanceQuery(e.target.value)}
              placeholder="ค้นหาเลขที่ หรือชื่อเล่น..."
              className="mt-4 w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-400"
            />

            <div className="mt-3 max-h-56 space-y-2 overflow-y-auto pr-1">
              {filteredAttendance.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
                  ยังไม่มีนักเรียนเช็กชื่อเข้าห้อง (เปิดแท็บ /join?pin={pin} เพื่อทดสอบ)
                </div>
              ) : (
                filteredAttendance.map((student) => (
                  <div
                    key={student.sid}
                    className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-slate-950/70 px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-500/15 font-mono font-bold text-cyan-300">
                        {student.no}
                      </span>
                      <span className="font-semibold text-white">{student.nickname}</span>
                    </div>
                    <div className="flex items-center gap-2 text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span className="font-mono text-[11px] text-slate-400">
                        {new Date(student.joinedAt).toLocaleTimeString('th-TH', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </main>

      <BrandFooter />

      {showPrintModal && (
        <PrintablePinCard
          pin={pin}
          title={session?.title ?? 'GorClass AI • PTN Smart Board'}
          joinUrl={joinUrl}
          onClose={() => setShowPrintModal(false)}
        />
      )}
    </div>
  );
}
