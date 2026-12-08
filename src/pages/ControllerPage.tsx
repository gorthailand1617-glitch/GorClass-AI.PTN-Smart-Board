import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Circle,
  ClipboardPaste,
  Compass,
  Copy,
  Dices,
  Download,
  Eraser,
  ExternalLink,
  Eye,
  Feather,
  FileText,
  FileUp,
  Flashlight,
  FlaskConical,
  FolderOpen,
  GitBranch,
  Globe,
  Hand,
  Highlighter,
  Image as ImageIcon,
  ImagePlus,
  Lasso,
  Layers,
  Lock,
  Maximize2,
  MessageSquare,
  Mic,
  Minimize2,
  Minus,
  Monitor,
  MonitorOff,
  MoreHorizontal,
  MousePointer2,
  Pen,
  PenTool,
  QrCode,
  Radio,
  Redo2,
  RefreshCw,
  Save,
  Search,
  Settings,
  Shapes,
  Share2,
  Shuffle,
  Sigma,
  Sparkles,
  Square,
  StickyNote,
  Table2,
  Timer,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Users,
  Video,
  Vote,
  Wand2,
  X,
  Youtube,
  Zap,
} from 'lucide-react';
import { BoardBackgroundPopover } from '../components/BoardBackgroundPopover';
import { BoardContextMenu, type BoardContextMenuTarget } from '../components/BoardContextMenu';
import { BoardSettingsModal } from '../components/BoardSettingsModal';
import { BrainstormControlBar } from '../components/BrainstormControlBar';
import { BrandFooter } from '../components/BrandFooter';
import { CoBoardControlPopover } from '../components/CoBoardControlPopover';
import { CameraControlBar } from '../components/CameraControlBar';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { ExitTicketModal } from '../components/ExitTicketModal';
import { HandwritingToFontModal } from '../components/HandwritingToFontModal';
import { LayerManagerPopover } from '../components/LayerManagerPopover';
import { LessonFlowBar } from '../components/LessonFlowBar';
import { LessonInsightsModal } from '../components/LessonInsightsModal';
import { LiveClassroomSidebar } from '../components/LiveClassroomSidebar';
import { OutlineDiagramModal } from '../components/OutlineDiagramModal';
import { PrintablePinCard } from '../components/PrintablePinCard';
import { ShareBoardModal } from '../components/ShareBoardModal';
import { SheetsExportModal } from '../components/SheetsExportModal';
import { SmartBoardCanvas, type BoardInteractionMode } from '../components/SmartBoardCanvas';
import { StemElementPicker } from '../components/StemElementPicker';
import { TabletTextComposerModal } from '../components/TabletTextComposerModal';
import { TeamGroupingModal } from '../components/TeamGroupingModal';
import { VirtualLabPickerModal } from '../components/VirtualLabPickerModal';
import { TextFormatFloatingBar } from '../components/TextFormatFloatingBar';
import { TeacherEdgeDrawers, type DrawerTab } from '../components/TeacherEdgeDrawers';
import {
  TeacherNotificationToasts,
  type TeacherToastItem,
} from '../components/TeacherNotificationToasts';
import { WebImageSearchModal } from '../components/WebImageSearchModal';
import { useLessonRecorder } from '../hooks/useLessonRecorder';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { useStageSoundMeter } from '../hooks/useStageSoundMeter';
import { downloadBoardProject, parseBoardProject } from '../lib/boardStorage';
import {
  deleteSelection,
  duplicateSelection,
  type LassoSelectionState,
  type NormalizedBox,
} from '../lib/lassoEngine';
import {
  DEFAULT_BRAINSTORM_CONFIG,
  STICKY_NOTE_COLORS,
  aggregateDotVotes,
  clampBoardCamera,
  cloneCanvasItemData,
  clusterStickyNotesByColor,
  computeFitAllBoardCamera,
  createCanvasItem,
  createDefaultCanvasBoard,
  createEmptyCanvasPage,
  findNextStickySlot,
  hashStudentPresenter,
  isDarkHexColor,
  makePublicCommentId,
  parsePresenterCommand,
  sanitizeHexColor,
  sanitizeTextBoxData,
  sortStickyNotesByVotes,
} from '../lib/canvasHelpers';
import { shouldTickCanvasClock } from '../lib/clockGate';
import { downloadAttendanceCsv } from '../lib/csvExport';
import { STEM_ELEMENT_CATALOG, sanitizeConnectors, sanitizeStemElementData } from '../lib/connectorEngine';
import { generateDiagramFromOutline } from '../lib/diagramGenerator';
import {
  compressImageFileToDataUrl,
  isInteractiveAppBrowserUrl,
  parseDroppedBoardContent,
  parseMediaUrl,
} from '../lib/mediaParser';
import { loadTeacherRoster, pickNextStudent, saveTeacherRoster } from '../lib/namePicker';
import { transitionLessonPhase } from '../lib/lessonFlow';
import { computeParticipationSummary, printBrainstormReportPdf } from '../lib/reportExport';
import { speakThaiAnnouncement } from '../lib/ttsAnnounce';
import { getTrafficVoteLabel, detectTrafficVoteChanges } from '../lib/trafficLightDiff';
import { popUndo, pushUndo } from '../lib/undoStack';
import { exportBoardPageToPng } from '../lib/whiteboardEngine';
import { buildStageUrl, buildStudentJoinUrl, createControllerSync } from '../services/sync';
import type {
  AttendanceDoc,
  BrainstormPageConfig,
  CanvasBoardPayload,
  CanvasConnector,
  CanvasItem,
  CanvasItemData,
  CanvasItemType,
  CanvasPage,
  CoBoardConfig,
  ControllerUndoSnapshot,
  PickedStudentRef,
  StemElementId,
  PresenceDoc,
  ResponseDoc,
  ScreenShadeState,
  SessionDoc,
  SharedResourcePush,
  SpotlightState,
  StickyNoteColor,
  TeacherSettings,
  TextBoxData,
  TrafficLightStats,
  TrafficLightVote,
  WhiteboardStroke,
  WhiteboardTool,
} from '../types';

const ACTIVE_PIN_KEY = 'gorclass_active_controller_pin_v1';
const CONTROLLER_DEVICE_KEY = 'gorclass_controller_device_id_v1';
const SETTINGS_KEY = 'gorclass_teacher_settings_v1';

const DEFAULT_SETTINGS: TeacherSettings = {
  ttsEnabled: true,
  defaultSoundDb: 75,
  autoApproveComments: true,
  notifyTraffic: true,
  notifyHand: true,
  notifyAttendance: true,
  notifyComments: true,
  notifyBuzzer: true,
  soundEffectsEnabled: true,
};

const PEN_PRESET_COLORS = ['#22d3ee', '#facc15', '#f43f5e', '#34d399', '#ffffff', '#0f172a'];

export function generatePin(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const range = 9000;
    const limit = Math.floor(0x1_0000_0000 / range) * range;
    const buf = new Uint32Array(1);
    let val = 0;
    do {
      cryptoObj.getRandomValues(buf);
      val = buf[0];
    } while (val >= limit);
    return String(1000 + (val % range));
  }
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function isNonCollisionBootError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '').toLowerCase()
      : '';
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  const combined = `${code} ${msg}`;

  if (
    combined.includes('pin_in_use') ||
    combined.includes('pin is already active') ||
    combined.includes('duplicate key') ||
    combined.includes('23505') ||
    combined.includes('already exists') ||
    combined.includes('already-exists')
  ) {
    return false;
  }

  return (
    combined.includes('ยังไม่ได้ตั้งค่า') ||
    combined.includes('not configured') ||
    combined.includes('missing') ||
    combined.includes('auth') ||
    combined.includes('anonymous') ||
    combined.includes('unauthenticated') ||
    combined.includes('unauthorized') ||
    combined.includes('jwt') ||
    combined.includes('offline') ||
    combined.includes('network') ||
    combined.includes('failed to fetch') ||
    combined.includes('websocket') ||
    combined.includes('not connected') ||
    combined.includes('unreachable') ||
    combined.includes('econnrefused') ||
    combined.includes('timeout') ||
    combined.includes('unavailable') ||
    combined.includes('capacity')
  );
}

function getOrCreatePin(): string {
  try {
    const existing = window.localStorage.getItem(ACTIVE_PIN_KEY);
    if (existing && /^\d{4}$/.test(existing)) return existing;
  } catch {
    // Ignore storage read failures
  }
  const created = generatePin();
  try {
    window.localStorage.setItem(ACTIVE_PIN_KEY, created);
  } catch {
    // Ignore storage write failures
  }
  return created;
}

function getControllerDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(CONTROLLER_DEVICE_KEY);
    if (existing) return existing;
  } catch {
    // Ignore storage read failures
  }
  const id = `ctrl-${Math.random().toString(36).slice(2, 10)}`;
  try {
    window.localStorage.setItem(CONTROLLER_DEVICE_KEY, id);
  } catch {
    // Ignore storage write failures
  }
  return id;
}

function loadTeacherSettings(): TeacherSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<TeacherSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function ControllerPage() {
  const sync = useMemo(() => createControllerSync(), []);
  const deviceId = useMemo(() => getControllerDeviceId(), []);

  const [pin, setPin] = useState<string>(() => getOrCreatePin());
  const [tid, setTid] = useState<string>('');
  const [session, setSession] = useState<SessionDoc | null>(null);
  const [attendance, setAttendance] = useState<AttendanceDoc[]>([]);
  const [presence, setPresence] = useState<PresenceDoc[]>([]);
  const [activityResponses, setActivityResponses] = useState<ResponseDoc[]>([]);
  const [trafficStats, setTrafficStats] = useState<TrafficLightStats>({
    green: 0,
    yellow: 0,
    red: 0,
    total: 0,
    resetNonce: 0,
  });

  // Freeform Canvas Board state
  const [board, setBoard] = useState<CanvasBoardPayload>(() => createDefaultCanvasBoard());
  const [interactionMode, setInteractionMode] = useState<BoardInteractionMode>('select');
  const [activeTool, setActiveTool] = useState<WhiteboardTool>('pen');
  const [activeColor, setActiveColor] = useState<string>('#22d3ee');
  const [activeWidth, setActiveWidth] = useState<number>(4);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [autoFocusTextItemId, setAutoFocusTextItemId] = useState<string | null>(null);
  const [lassoSelection, setLassoSelection] = useState<LassoSelectionState | null>(null);
  const [contextMenu, setContextMenu] = useState<BoardContextMenuTarget | null>(null);
  const [clipboard, setClipboard] = useState<
    | { kind: 'item'; item: CanvasItem }
    | {
        kind: 'lasso';
        strokes: WhiteboardStroke[];
        items: CanvasItem[];
        bounds: NormalizedBox;
      }
    | null
  >(null);
  const [textDefaults, setTextDefaults] = useState<Omit<TextBoxData, 'text'>>({
    fontSize: 32,
    fontFamily: 'sans',
    color: '#22d3ee',
    bold: false,
    italic: false,
    underline: false,
    align: 'left',
    bgStyle: 'none',
  });

  // Teacher Private states
  const [scores, setScores] = useState<Record<string, number>>({});
  const [notesDraft, setNotesDraft] = useState('');
  const [answerKeyDraft, setAnswerKeyDraft] = useState('');
  const [notesSaved, setNotesSaved] = useState(false);
  const [settings, setSettings] = useState<TeacherSettings>(() => loadTeacherSettings());

  // Randomizer student pool & PDF decks cache
  const [roster, setRoster] = useState<PickedStudentRef[]>(() => loadTeacherRoster());
  const [pickedStudentIds, setPickedStudentIds] = useState<string[]>([]);
  const [slideDecks, setSlideDecks] = useState<
    Record<string, Array<{ title: string; dataUrl: string }>>
  >({});

  // UI overlays & drawers
  const [activeDrawer, setActiveDrawer] = useState<DrawerTab>(null);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showSaveMenu, setShowSaveMenu] = useState(false);
  const [linkPromptKind, setLinkPromptKind] = useState<'youtube' | 'embed' | null>(null);
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkTitleInput, setLinkTitleInput] = useState('');
  const [linkErr, setLinkErr] = useState<string | null>(null);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [bootRetryTick, setBootRetryTick] = useState(0);
  const skipNextBootForPinRef = useRef<string | null>(null);
  const [undoStack, setUndoStack] = useState<ControllerUndoSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<ControllerUndoSnapshot[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [toasts, setToasts] = useState<TeacherToastItem[]>([]);
  const [activePresenterSid, setActivePresenterSid] = useState<string | null>(null);
  const [velocityInk, setVelocityInk] = useState(true);
  const [smartPen, setSmartPen] = useState(false);
  const [stylusOnly, setStylusOnly] = useState(false);
  const [showOutlineModal, setShowOutlineModal] = useState(false);
  const [showHandwritingModal, setShowHandwritingModal] = useState(false);
  const [showExitTicketModal, setShowExitTicketModal] = useState(false);
  const [showTeamGroupingModal, setShowTeamGroupingModal] = useState(false);
  const [showSheetsExportModal, setShowSheetsExportModal] = useState(false);
  const [showInsightsModal, setShowInsightsModal] = useState(false);
  const [showVirtualLabModal, setShowVirtualLabModal] = useState(false);
  const [tabletComposerItemId, setTabletComposerItemId] = useState<string | null>(null);
  const [showLayerManager, setShowLayerManager] = useState(false);
  const [showWebImageModal, setShowWebImageModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showStemPicker, setShowStemPicker] = useState(false);
  const [stemPickerFilter, setStemPickerFilter] = useState<'all' | 'sticker'>('all');
  const [dockCategory, setDockCategory] = useState<'all' | 'media' | 'activity' | 'stem'>('all');
  const [dockSearch, setDockSearch] = useState('');
  const [openRailFlyout, setOpenRailFlyout] = useState<'all' | 'media' | 'activity' | 'stem' | null>(null);
  const [focusBoardMode, setFocusBoardMode] = useState(false);
  const [showMoreTopMenu, setShowMoreTopMenu] = useState(false);
  const [showCoBoardMenu, setShowCoBoardMenu] = useState(false);
  const [localCameraByPage, setLocalCameraByPage] = useState<
    Record<string, { zoom: number; panX: number; panY: number; syncToStage?: boolean }>
  >({});
  const [syncedBonusBySid, setSyncedBonusBySid] = useState<Record<string, number>>(() => {
    try {
      const raw = window.localStorage.getItem(`gorclass_synced_bonus_v1:${pin}`);
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(`gorclass_synced_bonus_v1:${pin}`);
      setSyncedBonusBySid(raw ? (JSON.parse(raw) as Record<string, number>) : {});
    } catch {
      setSyncedBonusBySid({});
    }
  }, [pin]);

  const notesHydratedRef = useRef(false);
  const boardRef = useRef<CanvasBoardPayload>(board);
  boardRef.current = board;
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const activePresenterSidRef = useRef<string | null>(activePresenterSid);
  activePresenterSidRef.current = activePresenterSid;
  const slideDecksRef = useRef(slideDecks);
  slideDecksRef.current = slideDecks;
  const preDragUndoStageRef = useRef<ControllerUndoSnapshot | null>(null);
  const processedPresenterCmdRef = useRef<string>('');
  const processedCoBoardKeysRef = useRef<Set<string>>(new Set());
  const lastSoundStreamRef = useRef<number>(0);
  const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const boardContainerRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const projectInputRef = useRef<HTMLInputElement | null>(null);

  // Toast diff tracking refs
  const prevTrafficVotesRef = useRef<Map<string, TrafficLightVote>>(new Map());
  const prevTrafficNonceRef = useRef<number>(0);
  const seenAttendanceRef = useRef<Set<string>>(new Set());
  const attendancePrimedRef = useRef(false);
  const seenActKeysRef = useRef<Set<string>>(new Set());
  const seenStickySubmitKeysRef = useRef<Set<string>>(new Set());
  const actPrimedRef = useRef(false);
  const toastTimersRef = useRef<Map<string, number>>(new Map());

  const recorder = useLessonRecorder();
  const tabletSoundMeter = useStageSoundMeter();

  const sendBeat = useCallback(async () => {
    if (!pin) return;
    await sync.sendHeartbeat(pin, deviceId);
  }, [sync, pin, deviceId]);

  const { isOnline, syncState, syncMode } = useNetworkStatus(sendBeat, pin || null);

  const pushToast = useCallback((toast: TeacherToastItem) => {
    setToasts((prev) => {
      if (prev.some((t) => t.id === toast.id)) return prev;
      return [toast, ...prev].slice(0, 3);
    });
    if (!toastTimersRef.current.has(toast.id)) {
      const tidTimer = window.setTimeout(() => {
        setToasts((curr) => curr.filter((t) => t.id !== toast.id));
        toastTimersRef.current.delete(toast.id);
      }, 3600);
      toastTimersRef.current.set(toast.id, tidTimer);
    }
  }, []);

  useEffect(() => {
    return () => {
      for (const t of toastTimersRef.current.values()) {
        window.clearTimeout(t);
      }
      toastTimersRef.current.clear();
    };
  }, []);

  // Boot or resume session
  useEffect(() => {
    if (skipNextBootForPinRef.current === pin) {
      skipNextBootForPinRef.current = null;
      return;
    }

    let active = true;
    setBootError(null);
    notesHydratedRef.current = false;
    attendancePrimedRef.current = false;
    actPrimedRef.current = false;
    seenAttendanceRef.current.clear();
    seenActKeysRef.current.clear();

    async function boot() {
      try {
        const teacherId = await sync.getTeacherId();
        if (!active) return;
        setTid(teacherId);

        let targetPin = pin;
        let created: SessionDoc | null = null;
        let lastError: unknown = null;
        for (let attempt = 0; attempt < 5; attempt += 1) {
          try {
            created = await sync.createOrResumeSession({
              pin: targetPin,
              title: 'GorClass AI Smart Canvas',
              durationHours: 4,
            });
            lastError = null;
            break;
          } catch (err) {
            lastError = err;
            if (isNonCollisionBootError(err)) {
              break;
            }
            targetPin = generatePin();
          }
        }

        if (!active) return;
        if (!created) {
          const detail =
            lastError instanceof Error && lastError.message.trim()
              ? ` (${lastError.message.trim()})`
              : '';
          setBootError(
            `ไม่สามารถเชื่อมต่อหรือสร้างห้องเรียนได้${detail} กรุณาตรวจสอบการตั้งค่า Sync หรือใช้งานโหมดออฟไลน์`,
          );
          return;
        }
        if (targetPin !== pin) {
          try {
            window.localStorage.setItem(ACTIVE_PIN_KEY, targetPin);
          } catch {
            // Ignore storage write failures
          }
          skipNextBootForPinRef.current = targetPin;
          setPin(targetPin);
        }
        setSession(created);
        if (created.stage.payload.kind === 'canvas') {
          setBoard(created.stage.payload.data);
        } else {
          const defaultBoard = createDefaultCanvasBoard();
          setBoard(defaultBoard);
          await sync.updateStage(created.pin, {
            ...created.stage,
            widget: 'canvas',
            payload: { kind: 'canvas', data: defaultBoard },
            updatedAt: Date.now(),
          });
        }
      } catch (err) {
        if (!active) return;
        const detail =
          err instanceof Error && err.message.trim() ? ` (${err.message.trim()})` : '';
        setBootError(
          `ไม่สามารถเชื่อมต่อระบบห้องเรียนได้${detail} กรุณาลองเชื่อมต่อใหม่หรือตรวจสอบการตั้งค่า Sync`,
        );
      }
    }

    void boot();
    return () => {
      active = false;
    };
  }, [sync, pin, bootRetryTick]);

  // Subscriptions
  useEffect(() => {
    if (!pin || !tid) return;

    const unsubSession = sync.subscribeSession(pin, (next) => {
      if (next) setSession(next);
    });
    const unsubPrivate = sync.subscribePrivateData(pin, tid, (priv) => {
      if (priv && !notesHydratedRef.current) {
        setNotesDraft(priv.notes ?? '');
        setAnswerKeyDraft(priv.answerKey ?? '');
        if (priv.scores) setScores(priv.scores);
        notesHydratedRef.current = true;
      }
    });
    const unsubAtt = sync.subscribeAttendance(pin, setAttendance);
    const unsubPres = sync.subscribePresence(pin, setPresence);
    const unsubActs = sync.subscribeActivityResponses(pin, setActivityResponses);

    return () => {
      unsubSession();
      unsubPrivate();
      unsubAtt();
      unsubPres();
      unsubActs();
    };
  }, [sync, pin, tid]);

  const trafficNonce = session?.stage.trafficResetNonce ?? 0;
  useEffect(() => {
    if (!pin) return;
    return sync.subscribeTrafficLight(pin, trafficNonce, setTrafficStats);
  }, [sync, pin, trafficNonce]);

  const needsBoardClockTick = shouldTickCanvasClock(
    board.pages[board.activePageIndex] ?? board.pages[0],
    nowMs,
  );

  useEffect(() => {
    if (!needsBoardClockTick) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [needsBoardClockTick]);

  // Debounced Private save (notes, answerKey, scores)
  useEffect(() => {
    if (!pin || !tid || !notesHydratedRef.current) return;
    setNotesSaved(false);
    const handle = window.setTimeout(() => {
      void sync
        .savePrivateData(pin, tid, {
          notes: notesDraft,
          answerKey: answerKeyDraft,
          scores,
        })
        .then(() => setNotesSaved(true));
    }, 450);
    return () => window.clearTimeout(handle);
  }, [notesDraft, answerKeyDraft, scores, pin, tid, sync]);

  // Helper: persist Board to Stage
  const commitBoard = useCallback(
    async (nextBoard: CanvasBoardPayload, pushUndoLabel?: string) => {
      const currentSession = sessionRef.current;
      if (pushUndoLabel && currentSession) {
        setUndoStack((prev) =>
          pushUndo(prev, {
            stage: structuredClone(currentSession.stage),
            isLocked: currentSession.isLocked,
            label: pushUndoLabel,
            timestamp: Date.now(),
          }),
        );
      }
      boardRef.current = nextBoard;
      setBoard(nextBoard);
      if (!currentSession) return;
      await sync.updateStage(pin, {
        ...currentSession.stage,
        widget: 'canvas',
        payload: { kind: 'canvas', data: nextBoard },
        updatedAt: Date.now(),
      });
    },
    [sync, pin],
  );

  // Sync Poll counts & Buzzer winners onto active board items automatically when responses change
  useEffect(() => {
    if (!session || session.stage.payload.kind !== 'canvas') return;
    const currentPage = boardRef.current.pages[boardRef.current.activePageIndex];
    if (!currentPage) return;

    const attMap = new Map(attendance.map((a) => [a.sid, a]));
    let changed = false;

    const updatedItems = currentPage.items.map((item) => {
      const itemData = item.data;
      if (itemData.kind === 'poll') {
        const actId = `poll:${item.id}`;
        const rows = activityResponses.filter(
          (r) => r.actId === actId && (r.resetNonce ?? 0) === itemData.data.resetNonce,
        );
        const counts: Record<string, number> = {};
        for (const opt of itemData.data.options) counts[opt.id] = 0;
        for (const r of rows) {
          if (counts[r.answer] !== undefined) counts[r.answer] += 1;
        }
        if (
          rows.length !== itemData.data.total ||
          JSON.stringify(counts) !== JSON.stringify(itemData.data.counts)
        ) {
          changed = true;
          return {
            ...item,
            data: {
              kind: 'poll' as const,
              data: { ...itemData.data, counts, total: rows.length },
            },
          };
        }
      } else if (itemData.kind === 'buzzer') {
        const actId = `buzzer:${item.id}`;
        const rows = activityResponses
          .filter((r) => r.actId === actId && (r.resetNonce ?? 0) === itemData.data.resetNonce)
          .sort((a, b) => a.ts - b.ts);
        const winners = rows.map((r) => {
          const stu = attMap.get(r.sid);
          return {
            no: stu?.no ?? '-',
            nickname: stu?.nickname ?? 'นักเรียน',
            ts: r.ts,
          };
        });
        if (JSON.stringify(winners) !== JSON.stringify(itemData.data.winners)) {
          changed = true;
          return {
            ...item,
            data: {
              kind: 'buzzer' as const,
              data: { ...itemData.data, winners },
            },
          };
        }
      } else if (itemData.kind === 'comment_wall' && itemData.data.autoApprove) {
        const actId = `comment:${item.id}`;
        const rows = activityResponses.filter(
          (r) => r.actId === actId && (r.resetNonce ?? 0) === itemData.data.resetNonce,
        );
        const existingPinMap = new Map(itemData.data.comments.map((c) => [c.id, Boolean(c.pinned)]));
        const nextComments = rows.map((r) => {
          const stu = attMap.get(r.sid);
          const no = stu?.no ?? '-';
          const pubId = makePublicCommentId(r.ts, no, r.answer);
          return {
            id: pubId,
            no,
            nickname: stu?.nickname ?? 'นักเรียน',
            text: r.answer,
            ts: r.ts,
            pinned: existingPinMap.get(pubId) ?? false,
          };
        });
        if (JSON.stringify(nextComments) !== JSON.stringify(itemData.data.comments)) {
          changed = true;
          return {
            ...item,
            data: {
              kind: 'comment_wall' as const,
              data: { ...itemData.data, comments: nextComments },
            },
          };
        }
      }
      return item;
    });

    const bsConfig = currentPage.brainstorm ?? DEFAULT_BRAINSTORM_CONFIG;
    let workingItems = updatedItems;

    // Incoming Student Sticky Notes (capped at 36/page and max 5/student per round)
    if (bsConfig.allowStudentStickies) {
      const stickyActId = `sticky:${currentPage.id.slice(0, 48)}`;
      const existingKeys = new Set(
        workingItems
          .map((it) => (it.data.kind === 'sticky' ? it.data.data.sourceSubmissionKey : undefined))
          .filter((k): k is string => Boolean(k)),
      );
      let stickyCount = workingItems.filter((it) => it.data.kind === 'sticky').length;
      const studentPrefixCounts = new Map<string, number>();
      const roundPrefix = `${currentPage.id}:${bsConfig.submitResetNonce}:`;
      for (const seenKey of seenStickySubmitKeysRef.current) {
        if (!seenKey.startsWith(roundPrefix)) continue;
        const rest = seenKey.slice(roundPrefix.length);
        const colonIdx = rest.lastIndexOf(':');
        if (colonIdx > 0) {
          const seenSid = rest.slice(0, colonIdx);
          studentPrefixCounts.set(seenSid, (studentPrefixCounts.get(seenSid) ?? 0) + 1);
        }
      }
      const incomingStickies: CanvasItem[] = [];

      for (const r of activityResponses) {
        if (r.actId !== stickyActId || (r.resetNonce ?? 0) !== bsConfig.submitResetNonce) continue;
        if (stickyCount >= 36) break;
        if ((studentPrefixCounts.get(r.sid) ?? 0) >= 5) continue;
        let parsed: { n?: unknown; c?: unknown; t?: unknown; anon?: unknown } | null = null;
        try {
          parsed = JSON.parse(r.answer);
        } catch {
          continue;
        }
        if (!parsed || typeof parsed !== 'object') continue;
        const text = typeof parsed.t === 'string' ? parsed.t.trim().slice(0, 160) : '';
        if (!text) continue;

        const submitSeq = String(parsed.n ?? r.ts).slice(0, 32);
        const localDedupe = `${currentPage.id}:${bsConfig.submitResetNonce}:${r.sid}:${submitSeq}`;
        const pubKey = makePublicCommentId(r.ts, r.sid, submitSeq);
        if (seenStickySubmitKeysRef.current.has(localDedupe) || existingKeys.has(pubKey)) {
          continue;
        }
        seenStickySubmitKeysRef.current.add(localDedupe);
        existingKeys.add(pubKey);
        studentPrefixCounts.set(r.sid, (studentPrefixCounts.get(r.sid) ?? 0) + 1);

        const color = STICKY_NOTE_COLORS.includes(parsed.c as StickyNoteColor)
          ? (parsed.c as StickyNoteColor)
          : 'yellow';
        const isAnon = parsed.anon !== false;
        const stu = attMap.get(r.sid);
        const combinedItems = [...workingItems, ...incomingStickies];
        const slot = findNextStickySlot(combinedItems);
        const maxZ = combinedItems.reduce((m, it) => Math.max(m, it.zIndex), 10);

        incomingStickies.push(
          createCanvasItem('sticky', {
            x: slot.x,
            y: slot.y,
            zIndex: maxZ + 1,
            data: {
              kind: 'sticky',
              data: {
                text,
                color,
                ...(isAnon
                  ? {}
                  : {
                      authorLabel: `#${stu?.no ?? '-'} ${stu?.nickname ?? 'นักเรียน'}`.slice(0, 40),
                    }),
                votes: 0,
                sourceSubmissionKey: pubKey,
              },
            },
          }),
        );
        stickyCount += 1;
      }

      if (incomingStickies.length > 0) {
        workingItems = [...workingItems, ...incomingStickies];
        changed = true;
      }
    }

    // Anonymous Dot Vote aggregation (only active while votingOpen is true; freezes when closed)
    const validStickyIds = new Set(
      workingItems.filter((it) => it.data.kind === 'sticky').map((it) => it.id),
    );
    if (bsConfig.votingOpen && validStickyIds.size > 0) {
      const dotCounts = aggregateDotVotes(
        activityResponses,
        currentPage.id,
        bsConfig.voteResetNonce,
        validStickyIds,
        bsConfig.maxVotesPerStudent,
      );
      workingItems = workingItems.map((item) => {
        if (item.data.kind !== 'sticky') return item;
        const studentVotes = dotCounts[item.id] ?? 0;
        const teacherVotes = item.data.data.teacherVotes ?? 0;
        const nextTotal = Math.min(9999, studentVotes + teacherVotes);
        if (nextTotal !== item.data.data.votes) {
          changed = true;
          return {
            ...item,
            data: {
              kind: 'sticky' as const,
              data: { ...item.data.data, votes: nextTotal },
            },
          };
        }
        return item;
      });
    }

    if (changed) {
      const nextPages = boardRef.current.pages.map((p, idx) =>
        idx === boardRef.current.activePageIndex ? { ...p, items: workingItems } : p,
      );
      void commitBoard({ ...boardRef.current, pages: nextPages });
    }
  }, [activityResponses, attendance, session, commitBoard]);

  // Unified Smart Popup Engine (Teacher Screen ONLY)
  // 1. Traffic Light changes
  useEffect(() => {
    if (trafficStats.resetNonce !== prevTrafficNonceRef.current) {
      prevTrafficNonceRef.current = trafficStats.resetNonce;
      prevTrafficVotesRef.current = new Map();
      return;
    }
    const { events, nextMap } = detectTrafficVoteChanges(
      prevTrafficVotesRef.current,
      trafficStats.voters ?? [],
      attendance,
    );
    prevTrafficVotesRef.current = nextMap;
    if (!settings.notifyTraffic) return;

    for (const ev of events) {
      const nextInfo = getTrafficVoteLabel(ev.nextVote);
      const prevInfo = ev.prevVote ? getTrafficVoteLabel(ev.prevVote) : null;
      pushToast({
        id: `tl-${ev.id}`,
        kind: 'traffic',
        title: `${nextInfo.emoji} เลขที่ ${ev.no} • ${ev.nickname}`,
        subtitle: prevInfo
          ? `เปลี่ยนความเข้าใจ: ${prevInfo.short} → ${nextInfo.short}`
          : `ระดับความเข้าใจ: ${nextInfo.short}`,
        badgeCls: nextInfo.badgeCls,
      });
    }
  }, [trafficStats, attendance, settings.notifyTraffic, pushToast]);

  // 2. New Attendance popups
  useEffect(() => {
    if (!attendancePrimedRef.current) {
      attendance.forEach((a) => seenAttendanceRef.current.add(a.sid));
      attendancePrimedRef.current = true;
      return;
    }
    for (const st of attendance) {
      if (!seenAttendanceRef.current.has(st.sid)) {
        seenAttendanceRef.current.add(st.sid);
        if (settings.notifyAttendance) {
          pushToast({
            id: `att-${st.sid}`,
            kind: 'attendance',
            title: `👋 เลขที่ ${st.no} • ${st.nickname}`,
            subtitle: 'เช็กชื่อเข้าห้องเรียนแล้ว',
            badgeCls: 'border-cyan-400/40 bg-cyan-500/20 text-cyan-100',
          });
        }
      }
    }
  }, [attendance, settings.notifyAttendance, pushToast]);

  // 3. Hand Raise / Comment / Buzzer popups
  useEffect(() => {
    const attMap = new Map(attendance.map((a) => [a.sid, a]));
    if (!actPrimedRef.current) {
      activityResponses.forEach((r) => seenActKeysRef.current.add(`${r.actId}:${r.sid}:${r.ts}`));
      actPrimedRef.current = true;
      return;
    }

    for (const row of activityResponses) {
      const key = `${row.actId}:${row.sid}:${row.ts}`;
      if (seenActKeysRef.current.has(key)) continue;
      seenActKeysRef.current.add(key);
      const stu = attMap.get(row.sid);
      const label = `#${stu?.no ?? '-'} ${stu?.nickname ?? 'นักเรียน'}`;

      if (row.actId === 'hand_raise' && settings.notifyHand) {
        pushToast({
          id: `hand-${key}`,
          kind: 'hand',
          title: `✋ ${label} ยกมือขอถาม`,
          subtitle: 'กดเปิดลิ้นชักคิวยกมือเพื่อดูลำดับ',
          badgeCls: 'border-amber-400/50 bg-amber-500/20 text-amber-100',
        });
      } else if (row.actId.startsWith('comment:') && settings.notifyComments) {
        const wallItemId = row.actId.slice('comment:'.length);
        const activePage = boardRef.current.pages[boardRef.current.activePageIndex];
        const wallItem = activePage?.items.find((i) => i.id === wallItemId);
        const needsMod =
          wallItem?.data.kind === 'comment_wall' && !wallItem.data.data.autoApprove;
        pushToast({
          id: `cmt-${key}`,
          kind: 'comment',
          title: `💬 ${label} แสดงความคิดเห็น`,
          subtitle: row.answer,
          badgeCls: 'border-indigo-400/45 bg-indigo-500/20 text-indigo-100',
          ...(needsMod
            ? {
                approveAction: () => {
                  const curPage = boardRef.current.pages[boardRef.current.activePageIndex];
                  if (!curPage) return;
                  const nextPages = boardRef.current.pages.map((p, idx) =>
                    idx !== boardRef.current.activePageIndex
                      ? p
                      : {
                          ...p,
                          items: p.items.map((it) =>
                            it.id === wallItemId && it.data.kind === 'comment_wall'
                              ? {
                                  ...it,
                                  data: {
                                    kind: 'comment_wall' as const,
                                    data: {
                                      ...it.data.data,
                                      comments: [
                                        {
                                          id: makePublicCommentId(
                                            row.ts,
                                            stu?.no ?? '-',
                                            row.answer,
                                          ),
                                          no: stu?.no ?? '-',
                                          nickname: stu?.nickname ?? 'นักเรียน',
                                          text: row.answer,
                                          ts: row.ts,
                                        },
                                        ...it.data.data.comments,
                                      ],
                                    },
                                  },
                                }
                              : it,
                          ),
                        },
                  );
                  void commitBoard({ ...boardRef.current, pages: nextPages });
                },
              }
            : {}),
        });
      } else if (row.actId.startsWith('buzzer:') && settings.notifyBuzzer) {
        pushToast({
          id: `buz-${key}`,
          kind: 'buzzer',
          title: `⚡ ${label} กดไฟตอบ!`,
          subtitle: 'ตรวจสอบลำดับบนการ์ดกดไฟแย่งตอบ',
          badgeCls: 'border-amber-400/50 bg-amber-500/25 text-amber-100',
        });
      }
    }
  }, [activityResponses, attendance, settings, pushToast, commitBoard]);

  const activePage: CanvasPage =
    board.pages[board.activePageIndex] ?? board.pages[0] ?? createEmptyCanvasPage(0);

  const selectedTextItem = activePage.items.find(
    (it) => it.id === selectedItemId && it.data.kind === 'text',
  );
  const activeTextStyle: Omit<TextBoxData, 'text'> =
    selectedTextItem && selectedTextItem.data.kind === 'text'
      ? {
          fontSize: selectedTextItem.data.data.fontSize,
          fontFamily: selectedTextItem.data.data.fontFamily,
          color: selectedTextItem.data.data.color,
          bold: selectedTextItem.data.data.bold,
          italic: selectedTextItem.data.data.italic,
          underline: selectedTextItem.data.data.underline,
          align: selectedTextItem.data.data.align,
          bgStyle: selectedTextItem.data.data.bgStyle,
        }
      : { ...textDefaults, color: activeColor };

  const updateActiveTextStyle = (patch: Partial<Omit<TextBoxData, 'text'>>) => {
    setTextDefaults((prev) => ({ ...prev, ...patch }));
    if (patch.color) setActiveColor(patch.color);
    if (selectedTextItem && selectedTextItem.data.kind === 'text') {
      const targetId = selectedTextItem.id;
      updateActivePage((p) => ({
        ...p,
        items: p.items.map((it) =>
          it.id === targetId && it.data.kind === 'text'
            ? { ...it, data: { kind: 'text', data: { ...it.data.data, ...patch } } }
            : it,
        ),
      }));
    }
  };

  const handlePlaceText = (nx: number, ny: number) => {
    const x = Math.max(0.02, Math.min(0.64, nx));
    const y = Math.max(0.04, Math.min(0.8, ny));
    const maxZ = activePage.items.reduce((m, it) => Math.max(m, it.zIndex), 10);
    const item = createCanvasItem('text', {
      x,
      y,
      w: 0.34,
      h: 0.16,
      zIndex: maxZ + 1,
      data: {
        kind: 'text',
        data: { text: '', ...textDefaults, color: activeColor },
      },
    });
    updateActivePage((p) => ({ ...p, items: [...p.items, item] }), 'เพิ่มข้อความบนกระดาน');
    setSelectedItemId(item.id);
    const isCoarsePointer =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    if (isCoarsePointer) {
      setAutoFocusTextItemId(null);
      setTabletComposerItemId(item.id);
    } else {
      setAutoFocusTextItemId(item.id);
    }
    setLassoSelection(null);
    setInteractionMode('select');
  };

  const handleDuplicateItem = (id: string) => {
    const currPage =
      boardRef.current.pages[boardRef.current.activePageIndex] ?? activePage;
    const src = currPage.items.find((it) => it.id === id);
    if (!src) return;

    const nextX =
      src.x + 0.03 + src.w <= 0.99 ? src.x + 0.03 : Math.max(0.02, src.x - 0.03);
    const nextY =
      src.y + 0.05 + src.h <= 0.98 ? src.y + 0.05 : Math.max(0.04, src.y - 0.05);
    const maxZ = currPage.items.reduce((m, it) => Math.max(m, it.zIndex), 10);
    const cloned = createCanvasItem(src.type, {
      x: nextX,
      y: nextY,
      w: src.w,
      h: src.h,
      zIndex: maxZ + 1,
      locked: false,
      data: cloneCanvasItemData(src.data),
    });
    const srcDeck = slideDecksRef.current[src.id];
    if (srcDeck) {
      setSlideDecks((prev) => ({ ...prev, [cloned.id]: srcDeck }));
    }
    updateActivePage(
      (p) => ({ ...p, items: [...p.items, cloned] }),
      src.type === 'text' ? 'คัดลอกกล่องข้อความ' : 'ทำซ้ำวัตถุบนกระดาน',
    );
    setSelectedItemId(cloned.id);
    if (cloned.type === 'text') {
      setAutoFocusTextItemId(cloned.id);
    } else {
      setAutoFocusTextItemId(null);
    }
    setInteractionMode('select');
  };

  const handleBringItemToFront = (id: string) => {
    const currPage =
      boardRef.current.pages[boardRef.current.activePageIndex] ?? boardRef.current.pages[0];
    const target = currPage?.items.find((it) => it.id === id);
    if (!currPage || !target) return;
    const alreadyTop = currPage.items.every((it) => it.id === id || target.zIndex > it.zIndex);
    if (alreadyTop) return;
    updateActivePage((p) => {
      const maxZ = p.items.reduce((m, it) => Math.max(m, it.zIndex), 10);
      return {
        ...p,
        items: p.items.map((it) => (it.id === id ? { ...it, zIndex: maxZ + 1 } : it)),
      };
    });
  };

  const handleSendItemToBack = (id: string) => {
    const currPage =
      boardRef.current.pages[boardRef.current.activePageIndex] ?? boardRef.current.pages[0];
    const target = currPage?.items.find((it) => it.id === id);
    if (!currPage || !target) return;
    const alreadyBottom = currPage.items.every((it) => it.id === id || target.zIndex < it.zIndex);
    if (alreadyBottom) return;
    updateActivePage((p) => {
      const minZ = p.items.reduce((m, it) => Math.min(m, it.zIndex), 10);
      if (minZ > 1) {
        return {
          ...p,
          items: p.items.map((it) => (it.id === id ? { ...it, zIndex: minZ - 1 } : it)),
        };
      }
      return {
        ...p,
        items: p.items.map((it) => (it.id === id ? { ...it, zIndex: 1 } : { ...it, zIndex: it.zIndex + 1 })),
      };
    });
  };

  const handleCopyItem = (id: string) => {
    const currPage =
      boardRef.current.pages[boardRef.current.activePageIndex] ?? activePage;
    const src = currPage.items.find((it) => it.id === id);
    if (!src) return;
    setClipboard({ kind: 'item', item: structuredClone(src) });
    setStatusBanner('คัดลอกวัตถุไว้แล้ว (กด Ctrl+V หรือคลิกขวาเพื่อวาง)');
    window.setTimeout(() => setStatusBanner(null), 1800);
  };

  const handleCopyLasso = () => {
    if (!lassoSelection) return;
    const currPage =
      boardRef.current.pages[boardRef.current.activePageIndex] ?? activePage;
    const strokeIds = new Set(lassoSelection.strokeIds);
    const itemIds = new Set(lassoSelection.itemIds);
    const strokes = currPage.strokes.filter((s) => strokeIds.has(s.id)).map((s) => structuredClone(s));
    const items = currPage.items.filter((it) => itemIds.has(it.id)).map((it) => structuredClone(it));
    if (strokes.length === 0 && items.length === 0) return;
    setClipboard({
      kind: 'lasso',
      strokes,
      items,
      bounds: { ...lassoSelection.bounds },
    });
    setStatusBanner(`คัดลอก ${strokes.length + items.length} รายการไว้แล้ว`);
    window.setTimeout(() => setStatusBanner(null), 1800);
  };

  const handlePasteAt = (nx?: number, ny?: number) => {
    if (!clipboard) return;
    const currPage =
      boardRef.current.pages[boardRef.current.activePageIndex] ?? activePage;
    const maxZ = currPage.items.reduce((m, it) => Math.max(m, it.zIndex), 10);

    if (clipboard.kind === 'item') {
      const src = clipboard.item;
      const px =
        nx !== undefined
          ? Math.max(0.02, Math.min(1 - src.w, nx))
          : src.x + 0.04 + src.w <= 0.99
            ? src.x + 0.04
            : Math.max(0.02, src.x - 0.04);
      const py =
        ny !== undefined
          ? Math.max(0.04, Math.min(1 - src.h, ny))
          : src.y + 0.05 + src.h <= 0.98
            ? src.y + 0.05
            : Math.max(0.04, src.y - 0.05);
      const cloned = createCanvasItem(src.type, {
        x: px,
        y: py,
        w: src.w,
        h: src.h,
        zIndex: maxZ + 1,
        locked: false,
        data: cloneCanvasItemData(src.data),
      });
      const srcDeck = slideDecksRef.current[src.id];
      if (srcDeck) {
        setSlideDecks((prev) => ({ ...prev, [cloned.id]: srcDeck }));
      }
      updateActivePage((p) => ({ ...p, items: [...p.items, cloned] }), 'วางวัตถุบนกระดาน');
      setSelectedItemId(cloned.id);
      setLassoSelection(null);
      if (cloned.type === 'text') setAutoFocusTextItemId(cloned.id);
      setInteractionMode('select');
      return;
    }

    const strokeIdSet = new Set(clipboard.strokes.map((s) => s.id));
    const itemIdSet = new Set(clipboard.items.map((it) => it.id));
    const res = duplicateSelection(
      clipboard.strokes,
      clipboard.items,
      strokeIdSet,
      itemIdSet,
      clipboard.bounds,
      maxZ,
      nx !== undefined && ny !== undefined ? { x: nx, y: ny } : undefined,
    );
    const addedStrokes = res.nextStrokes.slice(clipboard.strokes.length);
    const addedItems = res.nextItems.slice(clipboard.items.length);
    for (const pair of res.clonedSourceMap) {
      const deck = slideDecksRef.current[pair.sourceId];
      if (deck) {
        setSlideDecks((prev) => ({ ...prev, [pair.cloneId]: deck }));
      }
    }
    updateActivePage(
      (p) => ({
        ...p,
        strokes: [...p.strokes, ...addedStrokes],
        items: [...p.items, ...addedItems],
      }),
      'วางพื้นที่ที่เลือก',
    );
    setLassoSelection(res.newSelection);
    setSelectedItemId(null);
    setAutoFocusTextItemId(null);
  };

  const handleDeleteLassoSelection = () => {
    if (!lassoSelection) return;
    const strokeIds = new Set(lassoSelection.strokeIds);
    const itemIds = new Set(lassoSelection.itemIds);
    updateActivePage((p) => {
      const next = deleteSelection(p.strokes, p.items, strokeIds, itemIds);
      const validIds = new Set(next.items.map((it) => it.id));
      return {
        ...p,
        strokes: next.strokes,
        items: next.items,
        connectors: sanitizeConnectors(p.connectors, validIds),
      };
    }, 'ลบพื้นที่ที่เลือก');
    setLassoSelection(null);
    if (selectedItemId && itemIds.has(selectedItemId)) {
      setSelectedItemId(null);
      setAutoFocusTextItemId(null);
    }
  };

  const handleDuplicateLassoSelection = () => {
    if (!lassoSelection) return;
    const currPage =
      boardRef.current.pages[boardRef.current.activePageIndex] ?? activePage;
    const maxZ = currPage.items.reduce((m, it) => Math.max(m, it.zIndex), 10);
    const strokeIds = new Set(lassoSelection.strokeIds);
    const itemIds = new Set(lassoSelection.itemIds);
    const res = duplicateSelection(
      currPage.strokes,
      currPage.items,
      strokeIds,
      itemIds,
      lassoSelection.bounds,
      maxZ,
    );
    for (const pair of res.clonedSourceMap) {
      const deck = slideDecksRef.current[pair.sourceId];
      if (deck) {
        setSlideDecks((prev) => ({ ...prev, [pair.cloneId]: deck }));
      }
    }
    updateActivePage(
      (p) => ({ ...p, strokes: res.nextStrokes, items: res.nextItems }),
      'ทำซ้ำพื้นที่ที่เลือก',
    );
    setLassoSelection(res.newSelection);
  };

  const handleTransformLassoSelection = (
    nextStrokes: WhiteboardStroke[],
    nextItems: CanvasItem[],
    nextBounds: NormalizedBox,
    commitUndo: boolean,
    label?: string,
  ) => {
    // Capture true pre-drag stage once BEFORE live throttled syncs mutate session.stage
    if (!commitUndo && !preDragUndoStageRef.current && session) {
      preDragUndoStageRef.current = {
        stage: structuredClone(session.stage),
        isLocked: session.isLocked,
        label: 'ปรับแต่งพื้นที่ที่เลือก',
        timestamp: Date.now(),
      };
    }

    setLassoSelection((prev) => (prev ? { ...prev, bounds: nextBounds } : null));

    if (commitUndo && label && session) {
      const snap = preDragUndoStageRef.current ?? {
        stage: structuredClone(session.stage),
        isLocked: session.isLocked,
        label,
        timestamp: Date.now(),
      };
      preDragUndoStageRef.current = null;
      setUndoStack((prev) => pushUndo(prev, { ...snap, label }));
      setRedoStack([]);
      updateActivePage((p) => ({ ...p, strokes: nextStrokes, items: nextItems }));
      return;
    }

    if (commitUndo) {
      preDragUndoStageRef.current = null;
    }
    updateActivePage((p) => ({ ...p, strokes: nextStrokes, items: nextItems }));
  };

  const handlePlaceNoteAt = (nx: number, ny: number) => {
    const x = Math.max(0.02, Math.min(0.56, nx));
    const y = Math.max(0.04, Math.min(0.62, ny));
    const maxZ = activePage.items.reduce((m, it) => Math.max(m, it.zIndex), 10);
    const item = createCanvasItem('note', { x, y, zIndex: maxZ + 1 });
    updateActivePage((p) => ({ ...p, items: [...p.items, item] }), 'เพิ่มโน้ตบนกระดาน');
    setSelectedItemId(item.id);
    setLassoSelection(null);
    setInteractionMode('select');
  };

  const hasSoundWidgetOnPage = activePage.items.some((it) => it.data.kind === 'sound');

  useEffect(() => {
    if (!hasSoundWidgetOnPage && tabletSoundMeter.isListening) {
      tabletSoundMeter.stopListening();
    }
  }, [hasSoundWidgetOnPage, tabletSoundMeter.isListening, tabletSoundMeter.stopListening]);

  // Stream tablet mic VU bars & dB live to Stage (~180ms) whenever teacher enables mic in Sound widget
  useEffect(() => {
    if (!tabletSoundMeter.isListening || !hasSoundWidgetOnPage) return;
    const now = Date.now();
    if (now - lastSoundStreamRef.current < 180) return;
    lastSoundStreamRef.current = now;

    const curr = boardRef.current;
    const idx = curr.activePageIndex;
    const pg = curr.pages[idx];
    if (!pg) return;

    const liveSnap = {
      db: tabletSoundMeter.db,
      peakDb: tabletSoundMeter.peakDb,
      bars: tabletSoundMeter.bars,
      ts: now,
    };
    const nextPages = curr.pages.map((p, i) =>
      i !== idx
        ? p
        : {
            ...p,
            items: p.items.map((it) =>
              it.data.kind === 'sound'
                ? { ...it, data: { kind: 'sound' as const, data: { ...it.data.data, liveMeter: liveSnap } } }
                : it,
            ),
          },
    );
    void commitBoard({ ...curr, pages: nextPages });
  }, [
    tabletSoundMeter.isListening,
    tabletSoundMeter.db,
    tabletSoundMeter.peakDb,
    tabletSoundMeter.bars,
    hasSoundWidgetOnPage,
    commitBoard,
  ]);

  // Apply authorized delegated Student Presenter commands cleanly
  useEffect(() => {
    const presenterSid = activePresenterSidRef.current;
    if (!presenterSid || sessionRef.current?.isLocked) return;

    const cmdRow = activityResponses.find((r) => r.actId === 'presenter_cmd' && r.sid === presenterSid);
    if (!cmdRow) return;

    const grantedAt = boardRef.current.presenter?.grantedAt ?? 0;
    if (cmdRow.ts < grantedAt) return;

    const dedupKey = `${cmdRow.ts}:${cmdRow.answer}`;
    if (processedPresenterCmdRef.current === dedupKey) return;
    processedPresenterCmdRef.current = dedupKey;

    const cmd = parsePresenterCommand(cmdRow.answer);
    if (!cmd) return;

    const curr = boardRef.current;
    const pageIdx = curr.activePageIndex;
    const page = curr.pages[pageIdx] ?? curr.pages[0];
    if (!page) return;

    if (cmd.kind === 'page') {
      const nextIdx = Math.max(0, Math.min(curr.pages.length - 1, pageIdx + cmd.delta));
      if (nextIdx !== pageIdx) {
        void commitBoard({ ...curr, activePageIndex: nextIdx });
      }
      return;
    }

    if (cmd.kind === 'laser') {
      void commitBoard({
        ...curr,
        laser: { x: cmd.x, y: cmd.y, active: cmd.active, ts: Date.now() },
      });
      return;
    }

    if (cmd.kind === 'stroke') {
      const nextPages = curr.pages.map((p, idx) =>
        idx === pageIdx ? { ...p, strokes: [...p.strokes, cmd.stroke].slice(-300) } : p,
      );
      void commitBoard({ ...curr, pages: nextPages });
      return;
    }

    if (cmd.kind === 'undo_stroke') {
      if (page.strokes.length === 0) return;
      const nextPages = curr.pages.map((p, idx) =>
        idx === pageIdx ? { ...p, strokes: p.strokes.slice(0, -1) } : p,
      );
      void commitBoard({ ...curr, pages: nextPages });
      return;
    }

    if (cmd.kind === 'slide') {
      const deck = slideDecksRef.current[cmd.itemId];
      if (!deck || deck.length === 0) return;
      const nextPages = curr.pages.map((p, idx) =>
        idx !== pageIdx
          ? p
          : {
              ...p,
              items: p.items.map((it) => {
                if (it.id !== cmd.itemId || it.data.kind !== 'pdf_slide') return it;
                const nextSlideIdx = Math.max(
                  0,
                  Math.min(deck.length - 1, (it.data.slideIndex ?? 0) + cmd.delta),
                );
                return {
                  ...it,
                  data: {
                    ...it.data,
                    slideIndex: nextSlideIdx,
                    url: deck[nextSlideIdx].dataUrl,
                    title: deck[nextSlideIdx].title,
                  },
                };
              }),
            },
      );
      void commitBoard({ ...curr, pages: nextPages });
      return;
    }

    if (cmd.kind === 'dice') {
      const nextPages = curr.pages.map((p, idx) =>
        idx !== pageIdx
          ? p
          : {
              ...p,
              items: p.items.map((it) => {
                if (it.id !== cmd.itemId || it.data.kind !== 'dice') return it;
                const cnt = it.data.data.count;
                return {
                  ...it,
                  data: {
                    kind: 'dice' as const,
                    data: {
                      count: cnt,
                      values: Array.from({ length: cnt }, () => Math.floor(Math.random() * 6) + 1),
                      rollNonce: it.data.data.rollNonce + 1,
                    },
                  },
                };
              }),
            },
      );
      void commitBoard({ ...curr, pages: nextPages });
      return;
    }

    if (cmd.kind === 'yt') {
      const nextPages = curr.pages.map((p, idx) =>
        idx !== pageIdx
          ? p
          : {
              ...p,
              items: p.items.map((it) => {
                if (it.id !== cmd.itemId || it.data.kind !== 'youtube') return it;
                return {
                  ...it,
                  data: {
                    ...it.data,
                    ytCommand: {
                      action: cmd.action,
                      nonce: (it.data.ytCommand?.nonce ?? 0) + 1,
                    },
                  },
                };
              }),
            },
      );
      void commitBoard({ ...curr, pages: nextPages });
    }
  }, [activityResponses, commitBoard]);

  // Phase 4 Co-Board multi-student stroke ingestion (filtered by frozen/mode/allowedHashes & grantedAt)
  useEffect(() => {
    if (!sessionRef.current || sessionRef.current.isLocked) return;
    const curr = boardRef.current;
    const co = curr.coBoard;
    if (!co || co.frozen || co.mode === 'view_only') return;

    const coRows = activityResponses.filter(
      (r) => r.actId === 'coboard_stroke' && r.ts >= co.grantedAt,
    );
    if (coRows.length === 0) return;

    const incomingStrokes: WhiteboardStroke[] = [];
    for (const row of coRows) {
      if (co.mode === 'selected') {
        const h = hashStudentPresenter(pin, row.sid);
        if (!co.allowedHashes.includes(h)) continue;
      }
      const dedupKey = `${row.sid}:${row.ts}:${row.answer}`;
      if (processedCoBoardKeysRef.current.has(dedupKey)) continue;
      processedCoBoardKeysRef.current.add(dedupKey);
      const parsed = parsePresenterCommand(row.answer);
      if (parsed && parsed.kind === 'stroke') {
        const stuTag = hashStudentPresenter(pin, row.sid).slice(4, 12);
        incomingStrokes.push({
          ...parsed.stroke,
          id: `co-${stuTag}-${row.ts}-${parsed.nonce}`,
        });
      }
    }
    if (incomingStrokes.length === 0) return;
    if (processedCoBoardKeysRef.current.size > 800) {
      processedCoBoardKeysRef.current = new Set(
        coRows.map((row) => `${row.sid}:${row.ts}:${row.answer}`),
      );
    }

    const pageIdx = curr.activePageIndex;
    const nextPages = curr.pages.map((p, idx) =>
      idx !== pageIdx
        ? p
        : {
            ...p,
            strokes: [...p.strokes, ...incomingStrokes].slice(-300),
          },
    );
    void commitBoard({ ...curr, pages: nextPages });
  }, [activityResponses, commitBoard, pin]);

  const handleTogglePresenter = async (student: AttendanceDoc | null) => {
    const nextSid = student ? student.sid : null;
    activePresenterSidRef.current = nextSid;
    setActivePresenterSid(nextSid);
    processedPresenterCmdRef.current = '';
    if (pin) {
      await sync.clearActivityResponses(pin, 'presenter_cmd').catch(() => {});
    }
    const nextPresenter = student
      ? {
          presenterHash: hashStudentPresenter(pin, student.sid),
          no: student.no,
          nickname: student.nickname,
          canDraw: true,
          grantedAt: Date.now(),
        }
      : null;
    await commitBoard(
      { ...boardRef.current, presenter: nextPresenter },
      student ? `ให้ #${student.no} ${student.nickname} คุมจอ` : 'ยึดสิทธิ์คุมจอคืน',
    );
  };

  const updateActivePage = (updater: (page: CanvasPage) => CanvasPage, undoLabel?: string) => {
    const curr = boardRef.current;
    const nextPages = curr.pages.map((p, idx) =>
      idx === curr.activePageIndex ? updater(p) : p,
    );
    void commitBoard({ ...curr, pages: nextPages }, undoLabel);
  };

  const addItemToBoard = (type: CanvasItemType, nx?: number, ny?: number, extra?: Partial<CanvasItem>) => {
    const maxZ = activePage.items.reduce((m, it) => Math.max(m, it.zIndex), 10);
    const created = createCanvasItem(type, {
      zIndex: maxZ + 1,
      ...extra,
    });
    if (typeof nx === 'number' && typeof ny === 'number') {
      created.x = Math.max(0, Math.min(1 - created.w, nx - created.w / 2));
      created.y = Math.max(0, Math.min(1 - created.h, ny - 0.05));
    } else if (type === 'sticky') {
      const slot = findNextStickySlot(activePage.items, created.w, created.h);
      created.x = slot.x;
      created.y = slot.y;
    }
    updateActivePage(
      (p) => ({ ...p, items: [...p.items, created] }),
      `เพิ่ม ${type}`,
    );
    setInteractionMode('select');
    return created;
  };

  const handleDropExternal = async (payload: {
    html: string;
    uriList: string;
    text: string;
    files: File[];
    nx: number;
    ny: number;
  }) => {
    const { html, uriList, text, files, nx, ny } = payload;

    const imageFile = files.find((f) => f.type.startsWith('image/'));
    if (imageFile) {
      try {
        let dataUrl = await compressImageFileToDataUrl(imageFile, 1080, 0.72);
        if (dataUrl.length > 140_000) {
          dataUrl = await compressImageFileToDataUrl(imageFile, 840, 0.58);
        }
        const created = addItemToBoard('image', nx, ny, {
          w: 0.36,
          h: 0.42,
          data: {
            kind: 'image',
            mediaType: 'image',
            url: dataUrl,
            title: imageFile.name.slice(0, 60) || 'รูปภาพจากไฟล์',
            annotations: [],
          },
        });
        setSelectedItemId(created.id);
        pushToast({
          id: `drop-img-${Date.now()}`,
          kind: 'comment',
          title: 'เพิ่มรูปภาพลงกระดานแล้ว',
          subtitle: imageFile.name.slice(0, 50) || 'รูปภาพจากไฟล์',
          badgeCls: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40',
        });
      } catch {
        pushToast({
          id: `drop-err-${Date.now()}`,
          kind: 'comment',
          title: 'ไม่สามารถนำเข้ารูปภาพได้',
          subtitle: 'ไฟล์รูปภาพไม่รองรับหรือเสียหาย',
          badgeCls: 'bg-rose-500/20 text-rose-200 border-rose-400/40',
        });
      }
      return;
    }

    const parsed = parseDroppedBoardContent({ html, uriList, text });
    if (!parsed) return;

    if (parsed.kind === 'media') {
      const m = parsed.parsed;
      if (m.mediaType === 'youtube' && m.videoId) {
        const created = addItemToBoard('youtube', nx, ny, {
          data: {
            kind: 'youtube',
            mediaType: 'youtube',
            url: m.embedUrl,
            videoId: m.videoId,
            title: m.title,
            annotations: [],
          },
        });
        setSelectedItemId(created.id);
        pushToast({
          id: `drop-yt-${Date.now()}`,
          kind: 'comment',
          title: 'วางวิดีโอ YouTube บนกระดานแล้ว',
          subtitle: m.title,
          badgeCls: 'bg-rose-500/20 text-rose-200 border-rose-400/40',
        });
        return;
      }
      if (m.mediaType === 'embed') {
        const created = addItemToBoard('embed', nx, ny, {
          data: {
            kind: 'embed',
            mediaType: 'embed',
            url: m.embedUrl,
            title: m.title,
            annotations: [],
          },
        });
        setSelectedItemId(created.id);
        pushToast({
          id: `drop-emb-${Date.now()}`,
          kind: 'comment',
          title: 'วางสื่อการสอนบนกระดานแล้ว',
          subtitle: m.title,
          badgeCls: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40',
        });
        return;
      }
      const created = addItemToBoard('image', nx, ny, {
        w: 0.36,
        h: 0.42,
        data: {
          kind: 'image',
          mediaType: 'image',
          url: m.embedUrl,
          title: m.title,
          annotations: [],
        },
      });
      setSelectedItemId(created.id);
      return;
    }

    if (parsed.kind === 'image') {
      const created = addItemToBoard('image', nx, ny, {
        w: 0.36,
        h: 0.42,
        data: {
          kind: 'image',
          mediaType: 'image',
          url: parsed.src,
          title: parsed.title,
          annotations: [],
        },
      });
      setSelectedItemId(created.id);
      pushToast({
        id: `drop-webimg-${Date.now()}`,
        kind: 'comment',
        title: 'วางรูปภาพจากเว็บลงกระดานแล้ว',
        subtitle: parsed.title,
        badgeCls: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40',
      });
      return;
    }

    if (parsed.kind === 'browser') {
      const created = addItemToBoard('browser', nx, ny, {
        data: {
          kind: 'browser',
          data: {
            url: parsed.url,
            title: parsed.title,
            history: [parsed.url],
            historyIndex: 0,
            reloadNonce: 0,
            viewMode: isInteractiveAppBrowserUrl(parsed.url) ? 'interactive_app' : 'scroll_sync',
            scrollY: 0,
            pageHeight: 3200,
          },
        },
      });
      setSelectedItemId(created.id);
      pushToast({
        id: `drop-url-${Date.now()}`,
        kind: 'comment',
        title: 'เปิดลิงก์ในเบราว์เซอร์กระดานแล้ว',
        subtitle: parsed.title,
        badgeCls: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
      });
      return;
    }

    const safeBgColor = sanitizeHexColor(activePage.backgroundColor);
    const isLightBg = safeBgColor
      ? !isDarkHexColor(safeBgColor)
      : activePage.background !== 'dark';
    const isLongArticle = parsed.text.length > 160;
    const created = addItemToBoard('text', nx, ny, {
      w: isLongArticle ? 0.46 : 0.34,
      h: isLongArticle ? 0.32 : 0.18,
      data: {
        kind: 'text',
        data: sanitizeTextBoxData({
          text: parsed.text,
          fontSize: isLongArticle ? 18 : 24,
          color: isLightBg ? '#0f172a' : '#ffffff',
          bgStyle: 'tinted',
          align: 'left',
        }),
      },
    });
    setSelectedItemId(created.id);
    pushToast({
      id: `drop-txt-${Date.now()}`,
      kind: 'comment',
      title: 'วางข้อความบทความลงกระดานแล้ว',
      subtitle: parsed.text.slice(0, 50),
      badgeCls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
    });
  };

  const handleDropExternalRef = useRef(handleDropExternal);
  handleDropExternalRef.current = handleDropExternal;
  const lastInternalPasteRef = useRef<number>(0);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (Date.now() - lastInternalPasteRef.current < 250) {
        return;
      }
      const activeEl = document.activeElement;
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          (activeEl as HTMLElement).isContentEditable)
      ) {
        return;
      }
      if (!e.clipboardData) return;
      const files = Array.from(e.clipboardData.files ?? []);
      const html = e.clipboardData.getData('text/html') ?? '';
      const uriList = e.clipboardData.getData('text/uri-list') ?? '';
      const text = e.clipboardData.getData('text/plain') ?? '';
      if (files.length === 0 && !html && !uriList && !text.trim()) return;
      e.preventDefault();
      void handleDropExternalRef.current({
        html,
        uriList,
        text,
        files,
        nx: 0.5,
        ny: 0.45,
      });
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const handleAddSticky = (color: StickyNoteColor) => {
    const maxZ = activePage.items.reduce((m, it) => Math.max(m, it.zIndex), 10);
    const slot = findNextStickySlot(activePage.items);
    const created = createCanvasItem('sticky', {
      x: slot.x,
      y: slot.y,
      zIndex: maxZ + 1,
      data: {
        kind: 'sticky',
        data: { text: '', color, votes: 0 },
      },
    });
    updateActivePage((p) => ({ ...p, items: [...p.items, created] }), 'เพิ่มโพสต์อิท');
    setSelectedItemId(created.id);
    setInteractionMode('select');
  };

  const handleUpdateBrainstorm = (patch: Partial<BrainstormPageConfig>) => {
    updateActivePage((p) => ({
      ...p,
      brainstorm: { ...(p.brainstorm ?? DEFAULT_BRAINSTORM_CONFIG), ...patch },
    }));
  };

  const handleResetBrainstormVotes = () => {
    updateActivePage(
      (p) => ({
        ...p,
        brainstorm: {
          ...(p.brainstorm ?? DEFAULT_BRAINSTORM_CONFIG),
          voteResetNonce: (p.brainstorm?.voteResetNonce ?? 0) + 1,
        },
        items: p.items.map((it) =>
          it.data.kind === 'sticky'
            ? {
                ...it,
                data: {
                  kind: 'sticky',
                  data: { ...it.data.data, votes: 0, teacherVotes: undefined },
                },
              }
            : it,
        ),
      }),
      'ล้างคะแนนโหวตโพสต์อิท',
    );
    void sync.clearActivityResponses(pin, `dotvote:${activePage.id.slice(0, 48)}`);
  };

  const handleClusterStickiesByColor = () => {
    updateActivePage(
      (p) => ({ ...p, items: clusterStickyNotesByColor(p.items) }),
      'จัดกลุ่มโพสต์อิทตามสี',
    );
  };

  const handleSortStickiesByVotes = () => {
    updateActivePage(
      (p) => ({ ...p, items: sortStickyNotesByVotes(p.items) }),
      'เรียงโพสต์อิทตามคะแนนโหวต',
    );
  };

  const handleDockClickOrDrop = (type: CanvasItemType, nx?: number, ny?: number) => {
    if (type === 'image') {
      imageInputRef.current?.click();
      return;
    }
    if (type === 'pdf_slide') {
      pdfInputRef.current?.click();
      return;
    }
    if (type === 'youtube' || type === 'embed') {
      setLinkErr(null);
      setLinkUrlInput('');
      setLinkTitleInput('');
      setLinkPromptKind(type);
      return;
    }
    addItemToBoard(type, nx, ny);
  };

  const handleImageFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setStatusBanner('กำลังย่อขนาดภาพเพื่อวางบนกระดาน...');
    try {
      const file = files[0];
      let dataUrl = await compressImageFileToDataUrl(file, 1080, 0.72);
      if (dataUrl.length > 140_000) {
        dataUrl = await compressImageFileToDataUrl(file, 840, 0.58);
      }
      const maxZ = activePage.items.reduce((m, it) => Math.max(m, it.zIndex), 10);
      const item = createCanvasItem('image', {
        zIndex: maxZ + 1,
        data: {
          kind: 'image',
          mediaType: 'image',
          title: file.name,
          url: dataUrl,
          annotations: [],
        },
      });
      updateActivePage((p) => ({ ...p, items: [...p.items, item] }), 'เพิ่มรูปภาพ');
      setInteractionMode('select');
    } catch {
      setStatusBanner('ไม่สามารถเปิดไฟล์ภาพนี้ได้');
    } finally {
      e.target.value = '';
      window.setTimeout(() => setStatusBanner(null), 2000);
    }
  };

  const handlePdfFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusBanner('กำลังแปลงสไลด์ PDF...');
    try {
      const { renderPdfToSlides } = await import('../lib/pdfSlides');
      const rendered = await renderPdfToSlides(file, 30, (cur, total) => {
        setStatusBanner(`กำลังแปลงสไลด์ PDF ${cur}/${total}...`);
      });
      if (rendered.length === 0) throw new Error('empty');
      const deck = rendered.map((r) => ({
        title: `${file.name} (${r.index + 1}/${rendered.length})`,
        dataUrl: r.dataUrl,
      }));
      const maxZ = activePage.items.reduce((m, it) => Math.max(m, it.zIndex), 10);
      const item = createCanvasItem('pdf_slide', {
        zIndex: maxZ + 1,
        data: {
          kind: 'pdf_slide',
          mediaType: 'pdf_slide',
          title: deck[0].title,
          url: deck[0].dataUrl,
          slideIndex: 0,
          slideCount: deck.length,
          annotations: [],
        },
      });
      setSlideDecks((prev) => ({ ...prev, [item.id]: deck }));
      updateActivePage((p) => ({ ...p, items: [...p.items, item] }), 'เพิ่มสไลด์ PDF');
      setInteractionMode('select');
    } catch {
      setStatusBanner('ไม่สามารถแปลงไฟล์ PDF นี้ได้');
    } finally {
      e.target.value = '';
      window.setTimeout(() => setStatusBanner(null), 2000);
    }
  };

  const handleConfirmLinkModal = () => {
    setLinkErr(null);
    const parsed = parseMediaUrl(linkUrlInput);
    if (!parsed.ok) {
      setLinkErr(parsed.error);
      return;
    }
    const maxZ = activePage.items.reduce((m, it) => Math.max(m, it.zIndex), 10);
    const type: CanvasItemType =
      parsed.mediaType === 'youtube' ? 'youtube' : parsed.mediaType === 'image' ? 'image' : 'embed';
    const item = createCanvasItem(type, {
      zIndex: maxZ + 1,
      data: {
        kind: type,
        mediaType: parsed.mediaType,
        title: linkTitleInput.trim() || parsed.title,
        url: parsed.embedUrl,
        videoId: parsed.videoId,
        annotations: [],
      },
    });
    updateActivePage((p) => ({ ...p, items: [...p.items, item] }), `เพิ่ม ${parsed.title}`);
    setLinkPromptKind(null);
    setInteractionMode('select');
  };

  const handleLoadProjectFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const loaded = parseBoardProject(text);
      await commitBoard(loaded.board, 'โหลดโปรเจกต์กระดาน');
      if (loaded.notes) setNotesDraft(loaded.notes);
      if (loaded.answerKey) setAnswerKeyDraft(loaded.answerKey);
      if (loaded.roster && loaded.roster.length > 0) {
        setRoster(loaded.roster);
        saveTeacherRoster(loaded.roster);
      }
      setStatusBanner('เปิดไฟล์กระดานสอนสำเร็จ');
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'เปิดไฟล์ไม่สำเร็จ');
    } finally {
      e.target.value = '';
      setShowSaveMenu(false);
      window.setTimeout(() => setStatusBanner(null), 2500);
    }
  };

  const handleUndo = async () => {
    const { snapshot, remaining } = popUndo(undoStack);
    if (!snapshot || !session) return;
    setRedoStack((prev) =>
      pushUndo(prev, {
        stage: session.stage,
        isLocked: session.isLocked,
        label: snapshot.label,
        timestamp: Date.now(),
      }),
    );
    setUndoStack(remaining);
    setLassoSelection(null);
    const restoredStage =
      snapshot.stage.payload.kind === 'canvas'
        ? {
            ...snapshot.stage,
            payload: {
              kind: 'canvas' as const,
              data: {
                ...snapshot.stage.payload.data,
                presenter: boardRef.current.presenter ?? null,
              },
            },
          }
        : snapshot.stage;
    await sync.updateStage(pin, restoredStage);
    if (snapshot.isLocked !== session.isLocked) {
      await sync.setLocked(pin, snapshot.isLocked);
    }
    if (restoredStage.payload.kind === 'canvas') {
      boardRef.current = restoredStage.payload.data;
      setBoard(restoredStage.payload.data);
    }
  };

  const handleRedo = async () => {
    const { snapshot, remaining } = popUndo(redoStack);
    if (!snapshot || !session) return;
    setUndoStack((prev) =>
      pushUndo(prev, {
        stage: session.stage,
        isLocked: session.isLocked,
        label: snapshot.label,
        timestamp: Date.now(),
      }),
    );
    setRedoStack(remaining);
    setLassoSelection(null);
    const restoredStage =
      snapshot.stage.payload.kind === 'canvas'
        ? {
            ...snapshot.stage,
            payload: {
              kind: 'canvas' as const,
              data: {
                ...snapshot.stage.payload.data,
                presenter: boardRef.current.presenter ?? null,
              },
            },
          }
        : snapshot.stage;
    await sync.updateStage(pin, restoredStage);
    if (snapshot.isLocked !== session.isLocked) {
      await sync.setLocked(pin, snapshot.isLocked);
    }
    if (restoredStage.payload.kind === 'canvas') {
      boardRef.current = restoredStage.payload.data;
      setBoard(restoredStage.payload.data);
    }
  };

  const handleRotatePin = async () => {
    if (session) {
      try {
        await sync.endSession(session.pin);
      } catch {
        // Proceed with local PIN rotation even if ending previous remote session fails
      }
    }
    const nextPin = generatePin();
    try {
      window.localStorage.setItem(ACTIVE_PIN_KEY, nextPin);
    } catch {
      // Ignore storage write failures
    }
    setUndoStack([]);
    setPickedStudentIds([]);
    setScores({});
    setActivePresenterSid(null);
    processedPresenterCmdRef.current = '';
    processedCoBoardKeysRef.current.clear();
    setSyncedBonusBySid({});
    try {
      window.localStorage.removeItem(`gorclass_synced_bonus_v1:${session?.pin ?? pin}`);
    } catch {
      // Ignore storage failures
    }
    setPin(nextPin);
  };

  const handleAwardPoint = (sid: string, delta: number) => {
    setScores((prev) => ({ ...prev, [sid]: (prev[sid] ?? 0) + delta }));
  };

  const handleAwardClassPoint = (delta: number) => {
    setScores((prev) => {
      const next = { ...prev };
      for (const st of attendance) {
        next[st.sid] = (next[st.sid] ?? 0) + delta;
      }
      return next;
    });
  };

  const participationSummary = useMemo(
    () => computeParticipationSummary(board, attendance, activityResponses),
    [board, attendance, activityResponses],
  );

  const unsyncedParticipationBonus = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [sid, totalBonus] of Object.entries(participationSummary.bonusBySid)) {
      const pending = Math.max(0, totalBonus - (syncedBonusBySid[sid] ?? 0));
      if (pending > 0) {
        out[sid] = pending;
      }
    }
    return out;
  }, [participationSummary.bonusBySid, syncedBonusBySid]);

  const handleSyncParticipationScores = () => {
    const deltas: Record<string, number> = {};
    let updatedCount = 0;
    for (const [sid, pending] of Object.entries(unsyncedParticipationBonus)) {
      if (pending > 0) {
        deltas[sid] = pending;
        updatedCount += 1;
      }
    }
    if (updatedCount > 0) {
      setScores((prev) => {
        const next = { ...prev };
        for (const [sid, delta] of Object.entries(deltas)) {
          next[sid] = (next[sid] ?? 0) + delta;
        }
        return next;
      });
      const nextSynced = { ...syncedBonusBySid };
      for (const [sid, totalBonus] of Object.entries(participationSummary.bonusBySid)) {
        nextSynced[sid] = Math.max(nextSynced[sid] ?? 0, totalBonus);
      }
      setSyncedBonusBySid(nextSynced);
      try {
        window.localStorage.setItem(`gorclass_synced_bonus_v1:${pin}`, JSON.stringify(nextSynced));
      } catch {
        // Ignore storage failures
      }
    }
    pushToast({
      id: `sync-score-${Date.now()}`,
      kind: 'attendance',
      title: 'อัปเดตคะแนนมีส่วนร่วมลง ปถ.05 แล้ว',
      subtitle:
        updatedCount > 0
          ? `เพิ่มคะแนนให้นักเรียน ${updatedCount} คนเรียบร้อย`
          : 'คะแนนมีส่วนร่วมเป็นปัจจุบันแล้ว',
      badgeCls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
    });
  };

  const handlePrintReportPdf = () => {
    printBrainstormReportPdf({
      pin,
      title: session?.title ?? 'GorClass AI Smart Canvas',
      board: boardRef.current,
      attendance,
      scores,
      participationBonus: unsyncedParticipationBonus,
    });
  };

  const handleCreateConnector = (fromId: string, toId: string, label?: string) => {
    if (!fromId || !toId || fromId === toId) return;
    const newConn: CanvasConnector = {
      id: `conn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fromId,
      toId,
      color: activeColor || '#38bdf8',
      style: 'solid',
      arrow: 'end',
      ...(label ? { label: label.slice(0, 60) } : {}),
    };
    updateActivePage(
      (p) => ({
        ...p,
        connectors: [...(p.connectors ?? []), newConn].slice(-120),
      }),
      'เชื่อมเส้น Mind Map',
    );
  };

  const handleUpdateConnector = (id: string, patch: Partial<CanvasConnector>) => {
    updateActivePage((p) => ({
      ...p,
      connectors: (p.connectors ?? []).map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  const handleDeleteConnector = (id: string) => {
    updateActivePage(
      (p) => ({
        ...p,
        connectors: (p.connectors ?? []).filter((c) => c.id !== id),
      }),
      'ลบเส้นเชื่อม',
    );
  };

  const handleAddStemElement = (elementId: StemElementId) => {
    const meta = STEM_ELEMENT_CATALOG.find((m) => m.id === elementId);
    const created = addItemToBoard('element', undefined, undefined, {
      w: meta?.defaultW ?? 0.28,
      h: meta?.defaultH ?? 0.32,
      data: {
        kind: 'element',
        data: {
          elementId,
          accentColor: meta?.defaultAccent ?? '#22d3ee',
        },
      },
    });
    setSelectedItemId(created.id);
  };

  const handleAddConnectedChild = (parentId: string) => {
    const currPage = boardRef.current.pages[boardRef.current.activePageIndex] ?? activePage;
    const parent = currPage.items.find((it) => it.id === parentId);
    if (!parent) return;
    const childW = 0.2;
    const childH = 0.22;
    const goRight = parent.x + parent.w + 0.08 + childW <= 0.98;
    const childX = goRight
      ? parent.x + parent.w + 0.08
      : Math.max(0.02, parent.x - childW - 0.08);
    const childY = Math.max(0.05, Math.min(0.95 - childH, parent.y));
    const maxZ = currPage.items.reduce((m, it) => Math.max(m, it.zIndex), 10);
    const child = createCanvasItem('sticky', {
      x: Math.round(childX * 1000) / 1000,
      y: Math.round(childY * 1000) / 1000,
      w: childW,
      h: childH,
      zIndex: maxZ + 1,
      data: {
        kind: 'sticky',
        data: { text: 'หัวข้อย่อย...', color: 'sky', votes: 0 },
      },
    });
    const newConn: CanvasConnector = {
      id: `conn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fromId: parent.id,
      toId: child.id,
      color: '#38bdf8',
      style: 'solid',
      arrow: 'end',
    };
    updateActivePage(
      (p) => ({
        ...p,
        items: [...p.items, child],
        connectors: [...(p.connectors ?? []), newConn].slice(-120),
      }),
      'เพิ่มโหนดลูก Mind Map',
    );
    setSelectedItemId(child.id);
    setInteractionMode('select');
  };

  const handleSpinStudent = (itemId: string) => {
    const res = pickNextStudent(roster, pickedStudentIds);
    if (!res.picked) return;
    setPickedStudentIds(res.nextPickedIds);
    updateActivePage((p) => ({
      ...p,
      items: p.items.map((it) =>
        it.id === itemId && it.data.kind === 'randomizer'
          ? {
              ...it,
              data: {
                kind: 'randomizer',
                data: {
                  ...it.data.data,
                  selectedText: res.picked!.nickname,
                  selectedSubtext: `เลขที่ ${res.picked!.no}`,
                  spinNonce: it.data.data.spinNonce + 1,
                  remainingCount: res.remainingPool.length,
                  totalCount: roster.length,
                },
              },
            }
          : it,
      ),
    }));
  };

  const handleResetStudentPool = (itemId: string) => {
    setPickedStudentIds([]);
    updateActivePage((p) => ({
      ...p,
      items: p.items.map((it) =>
        it.id === itemId && it.data.kind === 'randomizer'
          ? {
              ...it,
              data: {
                kind: 'randomizer',
                data: {
                  ...it.data.data,
                  selectedText: null,
                  selectedSubtext: undefined,
                  remainingCount: roster.length,
                  totalCount: roster.length,
                },
              },
            }
          : it,
      ),
    }));
  };

  const handleUploadBackgroundImage = async (file: File) => {
    try {
      setStatusBanner('กำลังปรับขนาดรูปพื้นหลัง...');
      let dataUrl = await compressImageFileToDataUrl(file, 1280, 0.72);
      if (dataUrl.length > 300_000) {
        dataUrl = await compressImageFileToDataUrl(file, 960, 0.58);
      }
      updateActivePage(
        (p) => ({
          ...p,
          backgroundImage: dataUrl,
          backgroundFit: p.backgroundFit ?? 'cover',
        }),
        'เปลี่ยนรูปพื้นหลังกระดาน',
      );
      setStatusBanner('อัปโหลดพื้นหลังสำเร็จ');
    } catch {
      setStatusBanner('ไม่สามารถอัปโหลดรูปพื้นหลังนี้ได้');
    } finally {
      window.setTimeout(() => setStatusBanner(null), 2000);
    }
  };

  const shortcutHandlersRef = useRef({
    onDelete: () => {},
    onEscape: () => {},
    onCopy: () => {},
    onPaste: () => {},
    onDuplicate: () => {},
    onUndo: () => {},
    onRedo: () => {},
  });
  shortcutHandlersRef.current = {
    onDelete: () => {
      if (lassoSelection) {
        handleDeleteLassoSelection();
      } else if (selectedItemId) {
        setSelectedItemId(null);
        setAutoFocusTextItemId(null);
        updateActivePage(
          (p) => {
            const nextItems = p.items.filter((it) => it.id !== selectedItemId);
            return {
              ...p,
              items: nextItems,
              connectors: sanitizeConnectors(p.connectors, new Set(nextItems.map((it) => it.id))),
            };
          },
          'ลบวัตถุบนกระดาน',
        );
      }
    },
    onEscape: () => {
      if (contextMenu) {
        setContextMenu(null);
        return;
      }
      setLassoSelection(null);
      setSelectedItemId(null);
      setAutoFocusTextItemId(null);
    },
    onCopy: () => {
      if (lassoSelection) handleCopyLasso();
      else if (selectedItemId) handleCopyItem(selectedItemId);
    },
    onPaste: () => {
      if (clipboard) {
        lastInternalPasteRef.current = Date.now();
        handlePasteAt();
      }
    },
    onDuplicate: () => {
      if (lassoSelection) handleDuplicateLassoSelection();
      else if (selectedItemId) handleDuplicateItem(selectedItemId);
    },
    onUndo: () => {
      if (undoStack.length > 0) void handleUndo();
    },
    onRedo: () => {
      if (redoStack.length > 0) void handleRedo();
    },
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target;
      if (
        target instanceof Element &&
        target.closest('input, textarea, select, [contenteditable="true"]')
      ) {
        if (e.key === 'Escape') {
          setContextMenu(null);
        }
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        shortcutHandlersRef.current.onDelete();
        return;
      }
      if (e.key === 'Escape') {
        shortcutHandlersRef.current.onEscape();
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === 'c') {
        shortcutHandlersRef.current.onCopy();
      } else if (k === 'v') {
        shortcutHandlersRef.current.onPaste();
      } else if (k === 'd') {
        e.preventDefault();
        shortcutHandlersRef.current.onDuplicate();
      } else if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        shortcutHandlersRef.current.onUndo();
      } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
        e.preventDefault();
        shortcutHandlersRef.current.onRedo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
  const joinUrl = buildStudentJoinUrl(pin);
  const stageUrl = buildStageUrl(pin);
  const stageModeLabel =
    syncMode === 'lan' ? 'LAN / Wi-Fi' : syncMode === 'supabase' ? 'Supabase Cloud' : syncMode;
  const stageConnected = presence.some(
    (p) => p.role === 'stage' && Date.now() - p.lastSeen < 45000,
  );
  const isBlackout = session?.stage.isBlackout ?? false;
  const isLocked = session?.isLocked ?? false;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-gradient-to-b from-[#D4EEFF] via-[#EEF8FF] to-[#E6F3FF] text-slate-900">
      {/* Hidden File Inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleImageFiles(e)}
        className="hidden"
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handleImageFiles(e)}
        className="hidden"
      />
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={(e) => void handlePdfFile(e)}
        className="hidden"
      />
      <input
        ref={projectInputRef}
        type="file"
        accept=".json,.gorclass.json"
        onChange={(e) => void handleLoadProjectFile(e)}
        className="hidden"
      />

      {/* HERO HEADER: Brand + 4-Phase Stepper + Live Class Pill */}
      <header className="relative z-30 flex shrink-0 flex-nowrap items-center justify-between gap-2 border-b border-sky-200/80 bg-gradient-to-r from-[#CBE9FF] via-[#E8F6FF] to-[#CBE9FF] px-3 py-1.5 text-slate-900">
        <div className="flex shrink-0 items-center gap-2">
          <Link
            to="/"
            className="flex h-9 w-9 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-blue-700 text-white shadow-sm"
            title="กลับหน้าหลัก"
          >
            <BookOpen className="h-4 w-4 text-amber-200" />
          </Link>
          <div className="hidden leading-tight sm:block">
            <div className="font-display text-sm font-extrabold text-[#0F2C4C]">
              GorClass AI • PTN Smart Board
            </div>
            <div className="text-[10px] font-semibold text-sky-800/80">
              เรียนรู้สนุก สร้างสรรค์ได้ ไปด้วยกัน
            </div>
          </div>
        </div>

        {!focusBoardMode && (
          <div className="hidden min-w-0 justify-center md:flex">
            <LessonFlowBar
              lessonFlow={board.lessonFlow}
              onSelectPhase={(phaseId) => {
                const nextFlow = transitionLessonPhase(boardRef.current.lessonFlow, phaseId);
                void commitBoard({ ...boardRef.current, lessonFlow: nextFlow }, 'เปลี่ยนช่วงเวลาสอน');
              }}
              onAnnouncePhase={(msg) => speakThaiAnnouncement(msg)}
            />
          </div>
        )}

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveDrawer(activeDrawer === 'traffic' ? null : 'traffic')}
            className="hidden items-center gap-2 rounded-2xl bg-[#103B66] px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#144A80] sm:inline-flex"
            title="เปิดแผงห้องเรียนสด"
          >
            <span className={`h-2 w-2 rounded-full ${stageConnected ? 'bg-emerald-400' : 'bg-amber-300'}`} />
            <span>ห้องเรียนสด</span>
            <span className="rounded-full bg-white/15 px-1.5 py-0.5 font-mono text-[10px]">
              ออนไลน์ {attendance.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFocusBoardMode((v) => !v)}
            title={focusBoardMode ? 'แสดงแถบเครื่องมือเต็ม' : 'ซ่อนแถบข้าง/บนเพื่อขยายพื้นที่กระดานสูงสุด'}
            aria-label="สลับโหมดพื้นที่กระดานสูงสุด"
            className={`inline-flex h-8 items-center gap-1 rounded-xl border px-2 text-xs font-bold transition ${
              focusBoardMode
                ? 'border-[#103B66] bg-[#103B66] text-white'
                : 'border-sky-200 bg-white/90 text-[#103B66] hover:bg-sky-50'
            }`}
          >
            {focusBoardMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            <span className="hidden xl:inline">{focusBoardMode ? 'คืนแถบ' : 'เต็มจอ'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            title="ตั้งค่าและเชื่อมต่อ"
            aria-label="ตั้งค่า"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-sky-200 bg-white/90 text-[#103B66] hover:bg-sky-50"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* SUB-HEADER CONTROL STRIP (Single Slim Pill Bar) */}
      {!focusBoardMode && (
        <div className="relative z-20 mx-2 mt-1 flex shrink-0 flex-nowrap items-center justify-between gap-1.5 overflow-x-auto rounded-2xl border border-sky-200/80 bg-white/90 px-2.5 py-1 text-xs shadow-xs backdrop-blur-md">
          <div className="flex shrink-0 items-center gap-1.5">
            <ConnectionBadge syncState={syncState} syncMode={syncMode} isOnline={isOnline} />
            <div className="flex items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-2 py-0.5">
              <span className="text-[10px] font-bold text-sky-700">PIN</span>
              <span className="font-mono text-sm font-extrabold tracking-widest text-[#103B66]">
                {pin}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowPrintModal(true)}
              title="QR เข้าห้องเรียน"
              className="inline-flex h-7 items-center gap-1 rounded-xl border border-sky-200 bg-white px-2 text-xs font-semibold text-[#103B66] hover:bg-sky-50"
            >
              <QrCode className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(joinUrl);
                  setCopiedMsg('คัดลอกแล้ว');
                  window.setTimeout(() => setCopiedMsg(null), 1500);
                } catch {
                  setCopiedMsg(joinUrl);
                }
              }}
              title="คัดลอกลิงก์เข้าห้องสำหรับนักเรียน"
              className="hidden h-7 items-center gap-1 rounded-xl border border-sky-200 bg-white px-2 text-xs font-semibold text-[#103B66] hover:bg-sky-50 md:inline-flex"
            >
              <Copy className="h-3.5 w-3.5 text-sky-600" />
              {copiedMsg ? <span className="max-w-[7rem] truncate">{copiedMsg}</span> : <span className="hidden 2xl:inline">ลิงก์เด็ก</span>}
            </button>
            <a
              href={stageUrl}
              target="_blank"
              rel="noreferrer"
              title={`เปิดจอใหญ่ Stage (${stageModeLabel})`}
              className="inline-flex h-7 items-center gap-1 rounded-xl border border-sky-200 bg-white px-2 text-xs font-bold text-[#103B66] hover:bg-sky-50"
            >
              <Monitor className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Stage</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">

        {/* Multi-Page Switcher */}
        <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 px-1.5 py-0.5">
          <button
            type="button"
            disabled={board.activePageIndex <= 0}
            onClick={() => {
              setLassoSelection(null);
              setSelectedItemId(null);
              void commitBoard({
                ...boardRef.current,
                activePageIndex: Math.max(0, boardRef.current.activePageIndex - 1),
              });
            }}
            className="rounded p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="inline-flex items-center gap-1 px-1.5 font-mono text-xs font-bold text-white">
            <Layers className="h-3 w-3 text-cyan-300" />
            {board.activePageIndex + 1}/{board.pages.length}
          </span>
          <button
            type="button"
            disabled={board.activePageIndex >= board.pages.length - 1}
            onClick={() => {
              setLassoSelection(null);
              setSelectedItemId(null);
              void commitBoard({
                ...boardRef.current,
                activePageIndex: Math.min(
                  boardRef.current.pages.length - 1,
                  boardRef.current.activePageIndex + 1,
                ),
              });
            }}
            className="rounded p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              const curr = boardRef.current;
              const newPage = createEmptyCanvasPage(curr.pages.length, activePage.background);
              if (activePage.backgroundColor) {
                newPage.backgroundColor = activePage.backgroundColor;
              }
              const nextPages = [...curr.pages, newPage];
              setLassoSelection(null);
              setSelectedItemId(null);
              void commitBoard(
                { ...curr, pages: nextPages, activePageIndex: nextPages.length - 1 },
                'เพิ่มหน้ากระดาน',
              );
            }}
            title="เพิ่มหน้ากระดานใหม่"
            className="rounded-lg bg-cyan-500/20 px-2 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-500/30"
          >
            + หน้า
          </button>
          {board.pages.length > 1 && (
            <button
              type="button"
              onClick={() => {
                const curr = boardRef.current;
                const nextPages = curr.pages.filter((_, i) => i !== curr.activePageIndex);
                setLassoSelection(null);
                setSelectedItemId(null);
                void commitBoard(
                  {
                    ...curr,
                    pages: nextPages,
                    activePageIndex: Math.min(curr.activePageIndex, nextPages.length - 1),
                  },
                  'ลบหน้ากระดาน',
                );
              }}
              title="ลบหน้านี้"
              className="rounded p-1 text-slate-400 hover:text-rose-300"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Infinite Board Camera & Stage Sync Controls */}
        {(() => {
          const baseCam = clampBoardCamera(activePage.camera);
          const stageSynced = baseCam.syncToStage !== false;
          const uiCam = stageSynced ? baseCam : (localCameraByPage[activePage.id] ?? baseCam);
          const applyCam = (next: {
            zoom: number;
            panX: number;
            panY: number;
            syncToStage?: boolean;
          }) => {
            if (next.syncToStage === false) {
              setLocalCameraByPage((prev) => ({ ...prev, [activePage.id]: next }));
            } else {
              const curr = boardRef.current;
              const nextPages = curr.pages.map((p, idx) =>
                idx === curr.activePageIndex ? { ...p, camera: next } : p,
              );
              void commitBoard({ ...curr, pages: nextPages });
            }
          };
          return (
            <CameraControlBar
              camera={uiCam}
              onZoomStep={(factor) => {
                const nextZoom = Math.max(
                  0.25,
                  Math.min(4, Math.round(uiCam.zoom * factor * 1000) / 1000),
                );
                const wx = (0.5 - uiCam.panX) / Math.max(0.25, uiCam.zoom);
                const wy = (0.5 - uiCam.panY) / Math.max(0.25, uiCam.zoom);
                applyCam(
                  clampBoardCamera({
                    zoom: nextZoom,
                    panX: 0.5 - wx * nextZoom,
                    panY: 0.5 - wy * nextZoom,
                    syncToStage: stageSynced,
                  }),
                );
              }}
              onResetCamera={() =>
                applyCam({ zoom: 1, panX: 0, panY: 0, syncToStage: stageSynced })
              }
              onFitAll={() =>
                applyCam({
                  ...computeFitAllBoardCamera(activePage),
                  syncToStage: stageSynced,
                })
              }
              onToggleSyncToStage={() => {
                const curr = boardRef.current;
                if (stageSynced) {
                  setLocalCameraByPage((prev) => ({ ...prev, [activePage.id]: baseCam }));
                  const nextPages = curr.pages.map((p, idx) =>
                    idx === curr.activePageIndex
                      ? { ...p, camera: { ...baseCam, syncToStage: false } }
                      : p,
                  );
                  void commitBoard({ ...curr, pages: nextPages });
                } else {
                  const target = localCameraByPage[activePage.id] ?? baseCam;
                  setLocalCameraByPage((prev) => {
                    const copy = { ...prev };
                    delete copy[activePage.id];
                    return copy;
                  });
                  const nextPages = curr.pages.map((p, idx) =>
                    idx === curr.activePageIndex
                      ? { ...p, camera: { ...target, syncToStage: true } }
                      : p,
                  );
                  void commitBoard({ ...curr, pages: nextPages });
                }
              }}
            />
          );
        })()}

        {/* Record / Save / Tactical / Settings */}
        <div className="flex flex-wrap items-center gap-1">
          {/* Recording Indicator or Save Menu */}
          {recorder.isRecording ? (
            <div className="flex items-center gap-1 rounded-xl border border-rose-500/50 bg-rose-500/20 px-2.5 py-1 text-xs font-bold text-rose-100">
              <span className="h-2 w-2 rounded-full bg-rose-400 animate-pulse" />
              <span className="font-mono">
                {String(Math.floor(recorder.elapsedSec / 60)).padStart(2, '0')}:
                {String(recorder.elapsedSec % 60).padStart(2, '0')}
              </span>
              <button
                type="button"
                onClick={recorder.isPaused ? recorder.resumeRecording : recorder.pauseRecording}
                className="rounded bg-slate-900/70 px-1.5 py-0.5 text-[10px]"
              >
                {recorder.isPaused ? 'ต่อ' : 'พัก'}
              </button>
              <button
                type="button"
                onClick={recorder.stopAndDownload}
                className="rounded bg-rose-600 px-2 py-0.5 text-[10px] text-white"
              >
                หยุด & บันทึก
              </button>
            </div>
          ) : (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowSaveMenu((v) => !v)}
                title="บันทึกการสอน / ส่งออก"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-mint/70 bg-mint-soft px-2.5 py-1 text-xs font-bold text-ink hover:bg-mint"
              >
                <Save className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">บันทึกการสอน</span>
              </button>

              {showSaveMenu && (
                <div className="absolute right-0 top-10 z-50 w-64 rounded-2xl border border-slate-700 bg-slate-900 p-2 text-xs shadow-2xl">
                  <button
                    type="button"
                    onClick={() => {
                      setShowSaveMenu(false);
                      void recorder.startRecording(inkCanvasRef.current);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-semibold text-rose-200 hover:bg-slate-800"
                  >
                    <Video className="h-4 w-4 text-rose-400" />
                    อัดวิดีโอการสอน + เสียง (.webm)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSaveMenu(false);
                      downloadBoardProject({
                        title: session?.title ?? 'GorClass AI',
                        board,
                        notes: notesDraft,
                        answerKey: answerKeyDraft,
                        roster,
                      });
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-semibold text-cyan-200 hover:bg-slate-800"
                  >
                    <Download className="h-4 w-4 text-cyan-400" />
                    เซฟโปรเจกต์กระดาน (.gorclass.json)
                  </button>
                  <button
                    type="button"
                    onClick={() => projectInputRef.current?.click()}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-semibold text-slate-200 hover:bg-slate-800"
                  >
                    <FolderOpen className="h-4 w-4 text-amber-300" />
                    เปิดไฟล์กระดานที่เซฟไว้
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSaveMenu(false);
                      void exportBoardPageToPng(activePage);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-semibold text-slate-200 hover:bg-slate-800"
                  >
                    <ImageIcon className="h-4 w-4 text-indigo-300" />
                    ส่งออกหน้ากระดานเป็นภาพ PNG
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSaveMenu(false);
                      downloadAttendanceCsv(attendance, {
                        pin,
                        title: session?.title,
                        scores,
                        participationBonus: unsyncedParticipationBonus,
                      });
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-semibold text-emerald-200 hover:bg-slate-800"
                  >
                    <FileUp className="h-4 w-4 text-emerald-400" />
                    ส่งออกเช็กชื่อ + คะแนน (CSV ปถ.05)
                  </button>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowExitTicketModal(true)}
            className={`inline-flex h-7 items-center gap-1 rounded-xl border px-2 text-xs font-bold ${
              board.exitTicket?.active
                ? 'border-coral bg-coral-soft text-ink'
                : 'border-sky-200 bg-white text-[#103B66] hover:bg-sky-50'
            }`}
            title="Exit Ticket / ควิซสั้นท้ายคาบ"
          >
            <span>Exit Ticket</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTeamGroupingModal(true)}
            className="hidden h-7 items-center gap-1 rounded-xl border border-sky-200 bg-white px-2 text-xs font-bold text-[#103B66] hover:bg-sky-50 xl:inline-flex"
            title="จัดกลุ่ม / คะแนนทีม"
          >
            <Users className="h-3.5 w-3.5 text-sky-600" />
            <span>จัดกลุ่ม</span>
          </button>

          <button
            type="button"
            onClick={() => setShowInsightsModal(true)}
            className="hidden h-7 items-center gap-1 rounded-xl border border-sky-200 bg-white px-2 text-xs font-bold text-[#103B66] hover:bg-sky-50 xl:inline-flex"
            title="สรุปผลหลังคาบ (Lesson Insights & ส่งออก Sheets)"
          >
            <span>สรุปคาบ</span>
          </button>

          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={() => void handleUndo()}
            className="rounded-xl border border-sky-200 bg-white p-1.5 text-[#103B66] hover:bg-sky-50 disabled:opacity-35"
            title="ย้อนกลับ (Ctrl+Z)"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={() => void handleRedo()}
            className="rounded-xl border border-sky-200 bg-white p-1.5 text-[#103B66] hover:bg-sky-50 disabled:opacity-35"
            title="ทำซ้ำ (Ctrl+Y / Ctrl+Shift+Z)"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title={isBlackout ? 'เปิดจอใหญ่กลับมา' : 'พักจอ (วางปากกา มองครู)'}
            onClick={() => {
              if (!session) return;
              void sync.setBlackout(pin, !isBlackout, 'วางปากกา มองครู');
            }}
            className={`inline-flex h-7 items-center gap-1 rounded-xl px-2 text-xs font-bold ${
              isBlackout ? 'bg-coral text-ink' : 'border border-sky-200 bg-white text-[#103B66] hover:bg-sky-50'
            }`}
          >
            {isBlackout ? <Monitor className="h-3.5 w-3.5" /> : <MonitorOff className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            title={isLocked ? 'ปลดล็อกคำตอบนักเรียน' : 'ล็อกคำตอบนักเรียน'}
            onClick={() => {
              if (!session) return;
              void sync.setLocked(pin, !isLocked);
            }}
            className={`inline-flex h-7 items-center gap-1 rounded-xl px-2 text-xs font-bold ${
              isLocked ? 'bg-sun text-ink' : 'border border-sky-200 bg-white text-[#103B66] hover:bg-sky-50'
            }`}
          >
            {isLocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowSaveMenu(false);
                setShowMoreTopMenu((v) => !v);
              }}
              title="เครื่องมือเพิ่มเติม (ร่วมเขียน, แชร์, เลเยอร์, PDF, ตั้งค่า)"
              aria-label="เมนูเพิ่มเติม"
              className={`inline-flex h-7 items-center gap-1 rounded-xl border px-2 text-xs font-bold ${
                showMoreTopMenu
                  ? 'border-[#103B66] bg-[#103B66] text-white'
                  : 'border-sky-200 bg-white text-[#103B66] hover:bg-sky-50'
              }`}
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>

            {showMoreTopMenu && (
              <div className="absolute right-0 top-9 z-50 w-60 rounded-2xl border border-sky-200 bg-white p-2 text-xs text-slate-900 shadow-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreTopMenu(false);
                    setShowCoBoardMenu((v) => !v);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-semibold hover:bg-sky-50"
                >
                  <span className="inline-flex items-center gap-2">
                    <Users className="h-4 w-4 text-[#103B66]" />
                    สิทธิ์ร่วมเขียน (Co-Board)
                  </span>
                  {board.coBoard && board.coBoard.mode !== 'view_only' && (
                    <span className="rounded-full bg-mint-soft px-1.5 py-0.5 text-[10px] font-bold">
                      เปิดอยู่
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreTopMenu(false);
                    setShowShareModal(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-semibold hover:bg-sky-50"
                >
                  <Share2 className="h-4 w-4 text-[#103B66]" />
                  แชร์กระดาน / ส่งสรุปให้นักเรียน
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreTopMenu(false);
                    setShowLayerManager((v) => !v);
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-semibold hover:bg-sky-50"
                >
                  <Layers className="h-4 w-4 text-[#103B66]" />
                  จัดการเลเยอร์วัตถุ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreTopMenu(false);
                    handlePrintReportPdf();
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-semibold hover:bg-sky-50"
                >
                  <FileText className="h-4 w-4 text-[#103B66]" />
                  สรุปผล Brainstorm + ปถ.05 (PDF)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreTopMenu(false);
                    void handleRotatePin();
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-semibold hover:bg-sky-50"
                >
                  <RefreshCw className="h-4 w-4 text-[#103B66]" />
                  สร้างรหัส PIN ห้องใหม่
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreTopMenu(false);
                    setShowSettingsModal(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-semibold hover:bg-sky-50"
                >
                  <Settings className="h-4 w-4 text-[#103B66]" />
                  ตั้งค่าและเชื่อมต่อ (Sync/AI)
                </button>
              </div>
            )}
          </div>
          </div>
          </div>
        </div>
      )}

      {/* MAIN FREEFORM WORKSPACE: 5-Group Pastel Rail + Center Board + Live Classroom + Edge Drawers */}
      <div className="relative flex flex-1 gap-1.5 overflow-hidden px-1.5 py-1">
        {/* LEFT DOCK: 5-Group Pastel Icon Rail */}
        {!focusBoardMode && (
          <aside className="relative z-20 flex w-16 shrink-0 flex-col items-center gap-1.5 rounded-3xl border border-sky-200/80 bg-white/90 px-1.5 py-2 text-slate-800 shadow-sm backdrop-blur-md">
            {(
              [
                {
                  id: 'all',
                  label: 'เขียน/ค้น',
                  icon: PenTool,
                  title: 'เครื่องมือเขียน & ค้นหาทั้งหมด',
                  tileCls: 'bg-sky-100 border-sky-300 text-sky-900',
                  iconBg: 'bg-sky-500 text-white',
                },
                {
                  id: 'media',
                  label: 'สื่อ',
                  icon: ImageIcon,
                  title: 'รูปภาพ, PDF, YouTube, Virtual Lab, เว็บ',
                  tileCls: 'bg-violet-50 border-violet-200 text-violet-900',
                  iconBg: 'bg-violet-500 text-white',
                },
                {
                  id: 'stem',
                  label: 'ผังคิด',
                  icon: Shapes,
                  title: 'สอนคิด 8 สาระ, สติกเกอร์, สร้างผัง',
                  tileCls: 'bg-emerald-50 border-emerald-200 text-emerald-900',
                  iconBg: 'bg-emerald-500 text-white',
                },
                {
                  id: 'activity',
                  label: 'กิจกรรม',
                  icon: Timer,
                  title: 'กล้องสุ่มผู้โชคดี, จับเวลา, วัดเสียง, โหวต',
                  tileCls: 'bg-amber-50 border-amber-200 text-amber-900',
                  iconBg: 'bg-amber-500 text-white',
                },
              ] as const
            ).map((cat) => {
              const Icon = cat.icon;
              const isOpen = openRailFlyout === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  title={cat.title}
                  onClick={() => {
                    setDockCategory(cat.id);
                    setOpenRailFlyout((prev) => (prev === cat.id ? null : cat.id));
                  }}
                  className={`flex w-full flex-col items-center justify-center gap-1 rounded-2xl border px-1 py-2 text-[10px] font-bold transition ${
                    isOpen
                      ? 'border-[#103B66] bg-[#103B66] text-white shadow-sm'
                      : `${cat.tileCls} hover:brightness-95`
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-xl ${
                      isOpen ? 'bg-white/20 text-white' : cat.iconBg
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                  </span>
                  <span className="w-full truncate text-center leading-tight">{cat.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setDockCategory('stem');
                setDockSearch('');
                setOpenRailFlyout((prev) => (prev === 'stem' ? null : 'stem'));
              }}
              title="เครื่องคิดเลข / สูตรคณิต / เรขาคณิต / ตาราง"
              className="flex w-full flex-col items-center justify-center gap-1 rounded-2xl border border-rose-200 bg-rose-50 px-1 py-2 text-[10px] font-bold text-rose-900 transition hover:brightness-95"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-rose-500 text-white">
                <Calculator className="h-4 w-4" />
              </span>
              <span>คำนวณ</span>
            </button>

            <div className="my-0.5 h-px w-8 bg-sky-100" />

            <button
              type="button"
              onClick={() => addItemToBoard('facecam')}
              title="เปิดกล้องสแกนผู้โชคดี / กล้องหน้าครู"
              className="flex w-full flex-col items-center gap-0.5 rounded-xl border border-sky-200 bg-sky-50 px-1 py-1.5 text-[9px] font-bold text-sky-900 hover:bg-sky-100"
            >
              <Video className="h-3.5 w-3.5 text-rose-500" />
              <span>กล้อง</span>
            </button>
          </aside>
        )}

        {/* Flyout Popover for Left Rail */}
        {!focusBoardMode && openRailFlyout && (
          <div className="absolute left-14 top-2 z-40 max-h-[calc(100%-1rem)] w-64 overflow-y-auto rounded-2xl border border-line bg-white p-3 text-ink shadow-2xl">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
                <input
                  type="text"
                  value={dockSearch}
                  onChange={(e) => setDockSearch(e.target.value)}
                  placeholder="ค้นหาเครื่องมือ..."
                  autoFocus
                  className="w-full rounded-xl border border-line bg-paper py-1.5 pr-6 pl-7 text-xs font-medium text-ink placeholder:text-muted focus:border-ink focus:outline-none"
                />
                {dockSearch && (
                  <button
                    type="button"
                    onClick={() => setDockSearch('')}
                    className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-muted hover:text-ink"
                    title="ล้างคำค้น"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setOpenRailFlyout(null)}
                className="rounded-xl border border-line bg-paper p-1.5 text-ink hover:bg-line/50"
                title="ปิดแถบเครื่องมือ"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mb-2 grid grid-cols-4 gap-1">
              {(
                [
                  { id: 'all', label: 'ทั้งหมด' },
                  { id: 'media', label: 'สื่อ' },
                  { id: 'activity', label: 'กิจกรรม' },
                  { id: 'stem', label: 'ผัง/คณิต' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setDockCategory(cat.id);
                    setOpenRailFlyout(cat.id);
                  }}
                  className={`rounded-lg px-1 py-1 text-[10px] font-bold transition ${
                    dockCategory === cat.id
                      ? 'bg-ink text-paper'
                      : 'bg-paper text-muted hover:bg-line/50 hover:text-ink'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {(() => {
              type DockTool = {
                key: string;
                category: 'media' | 'activity' | 'stem';
                label: string;
                keywords: string;
                title?: string;
                icon: typeof ImageIcon;
                dragType?: CanvasItemType;
                active?: boolean;
                onClick: () => void;
              };

              const tools: DockTool[] = [
                { key: 'image', category: 'media', label: 'รูปภาพ', keywords: 'รูป image photo picture', icon: ImageIcon, dragType: 'image', onClick: () => handleDockClickOrDrop('image') },
                { key: 'web_img', category: 'media', label: 'รูปจากเว็บ', keywords: 'ค้นหารูป เว็บ web wikimedia', title: 'ค้นหารูปภาพความรู้จากเว็บ', icon: ImagePlus, onClick: () => setShowWebImageModal(true) },
                { key: 'pdf_slide', category: 'media', label: 'PDF/PPT', keywords: 'pdf ppt slide สไลด์', icon: FileText, dragType: 'pdf_slide', onClick: () => handleDockClickOrDrop('pdf_slide') },
                { key: 'youtube', category: 'media', label: 'YouTube', keywords: 'youtube video คลิป วิดีโอ', icon: Youtube, dragType: 'youtube', onClick: () => handleDockClickOrDrop('youtube') },
                { key: 'virtual_lab', category: 'media', label: 'Virtual Lab', keywords: 'phet geogebra lab ทดลอง', title: 'คลังสื่อ Virtual Lab (PhET / GeoGebra / Scratch)', icon: FlaskConical, onClick: () => setShowVirtualLabModal(true) },
                { key: 'browser', category: 'media', label: 'เว็บ/ลิงก์', keywords: 'browser link embed เว็บ เบราว์เซอร์ ลิงก์', icon: Globe, dragType: 'browser', onClick: () => handleDockClickOrDrop('browser') },
                { key: 'sticky', category: 'media', label: 'โพสต์อิท', keywords: 'sticky โพสต์อิท กระดาษโน้ต', icon: StickyNote, dragType: 'sticky', onClick: () => handleDockClickOrDrop('sticky') },
                { key: 'note', category: 'media', label: 'โน้ต/โจทย์', keywords: 'note โน้ต โจทย์ ข้อความ', icon: BookOpen, dragType: 'note', onClick: () => handleDockClickOrDrop('note') },

                { key: 'facecam', category: 'activity', label: 'กล้องสแกน', keywords: 'facecam กล้องหน้า กล้องหลัง สแกนผู้โชคดี webcam', title: 'เปิดกล้องหน้า/หลัง & สุ่มสแกนผู้โชคดี', icon: Video, dragType: 'facecam', onClick: () => addItemToBoard('facecam') },
                { key: 'timer', category: 'activity', label: 'จับเวลา', keywords: 'timer จับเวลา นาฬิกา', icon: Timer, dragType: 'timer', onClick: () => handleDockClickOrDrop('timer') },
                { key: 'sound', category: 'activity', label: 'วัดเสียง', keywords: 'sound mic วัดเสียง ไมค์', icon: Mic, dragType: 'sound', onClick: () => handleDockClickOrDrop('sound') },
                { key: 'randomizer', category: 'activity', label: 'สุ่มเลือก', keywords: 'random สุ่มชื่อ วงล้อ', icon: Shuffle, dragType: 'randomizer', onClick: () => handleDockClickOrDrop('randomizer') },
                { key: 'poll', category: 'activity', label: 'โหวตสด', keywords: 'poll vote โหวต สำรวจ', icon: Vote, dragType: 'poll', onClick: () => handleDockClickOrDrop('poll') },
                { key: 'comment_wall', category: 'activity', label: 'คอมเมนต์', keywords: 'comment wall ความเห็น แชท', icon: MessageSquare, dragType: 'comment_wall', onClick: () => handleDockClickOrDrop('comment_wall') },
                { key: 'buzzer', category: 'activity', label: 'แย่งตอบ', keywords: 'buzzer กดปุ่ม แย่งตอบ', icon: Zap, dragType: 'buzzer', onClick: () => handleDockClickOrDrop('buzzer') },
                { key: 'dice', category: 'activity', label: 'ลูกเต๋า', keywords: 'dice ลูกเต๋า สุ่มแต้ม', icon: Dices, dragType: 'dice', onClick: () => handleDockClickOrDrop('dice') },
                { key: 'qr', category: 'activity', label: 'QR ลอย', keywords: 'qr code คิวอาร์', icon: QrCode, dragType: 'qr', onClick: () => handleDockClickOrDrop('qr') },

                {
                  key: 'stem_picker',
                  category: 'stem',
                  label: 'สอนคิด/สติก',
                  keywords: 'stem สอนคิด 8สาระ วงจร รูปทรง สติกเกอร์ sticker',
                  title: 'คลังสื่อสอนคิด Thinking School, 8 กลุ่มสาระ & สติกเกอร์',
                  icon: Shapes,
                  active: showStemPicker,
                  onClick: () => {
                    setStemPickerFilter('all');
                    setShowStemPicker((v) => !v);
                  },
                },
                { key: 'outline', category: 'stem', label: 'สร้างผัง', keywords: 'outline diagram ผังงาน mindmap brace tree', title: 'พิมพ์หัวข้อสร้างผังงาน / Tree Map / Brace Map อัตโนมัติ', icon: Sparkles, onClick: () => setShowOutlineModal(true) },
                { key: 'table', category: 'stem', label: 'ตาราง', keywords: 'table ตาราง ช่อง', icon: Table2, dragType: 'table', onClick: () => handleDockClickOrDrop('table') },
                { key: 'geometry', category: 'stem', label: 'เรขาคณิต', keywords: 'geometry ไม้บรรทัด ครึ่งวงกลม วงเวียน', icon: Compass, dragType: 'geometry', onClick: () => handleDockClickOrDrop('geometry') },
                { key: 'calculator', category: 'stem', label: 'คิดเลข', keywords: 'calculator เครื่องคิดเลข วิทย์', icon: Calculator, dragType: 'calculator', onClick: () => handleDockClickOrDrop('calculator') },
                { key: 'formula', category: 'stem', label: 'สูตรคณิต', keywords: 'formula math latex สูตรคณิต', icon: Sigma, dragType: 'formula', onClick: () => handleDockClickOrDrop('formula') },
              ];

              const q = dockSearch.trim().toLowerCase();
              const filtered = tools.filter((t) => {
                const catMatch = dockCategory === 'all' || t.category === dockCategory;
                const qMatch =
                  !q ||
                  t.label.toLowerCase().includes(q) ||
                  t.keywords.toLowerCase().includes(q);
                return catMatch && qMatch;
              });

              if (filtered.length === 0) {
                return (
                  <div className="py-4 text-center text-xs text-muted">
                    ไม่พบเครื่องมือที่ค้นหา
                  </div>
                );
              }

              return (
                <div className="grid grid-cols-3 gap-1.5">
                  {filtered.map((tool) => {
                    const Icon = tool.icon;
                    return (
                      <button
                        key={tool.key}
                        type="button"
                        draggable={Boolean(tool.dragType)}
                        onDragStart={(e) => {
                          if (tool.dragType) {
                            e.dataTransfer.setData('application/x-gorclass-tool', tool.dragType);
                          }
                        }}
                        onClick={() => {
                          tool.onClick();
                          setOpenRailFlyout(null);
                        }}
                        title={tool.title ?? tool.label}
                        className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-[10px] font-bold transition ${
                          tool.active
                            ? 'border-ink bg-ink text-paper'
                            : 'border-line bg-paper text-ink hover:border-ink/60 hover:bg-sun-soft/50'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="w-full truncate text-center leading-tight">{tool.label}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        )}

        {/* CENTER FREEFORM BOARD + BOTTOM DRAWING BAR */}
        <main className="relative flex flex-1 flex-col items-center justify-between overflow-hidden rounded-3xl border border-sky-200/80 bg-white/75 p-1.5 shadow-sm backdrop-blur-sm">

          {bootError && (
            <div
              role="alert"
              className="mb-2 flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-rose-500 bg-rose-950/95 px-4 py-2.5 text-xs font-bold text-rose-100 shadow-lg"
            >
              <span className="flex-1 text-left leading-relaxed">⚠️ {bootError}</span>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBootRetryTick((t) => t + 1)}
                  className="rounded-xl bg-rose-500 px-3 py-1.5 text-xs font-extrabold text-white shadow hover:bg-rose-400"
                >
                  ลองเชื่อมต่อใหม่
                </button>
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(true)}
                  className="rounded-xl border border-rose-300/60 bg-slate-900 px-3 py-1.5 text-xs font-extrabold text-rose-100 hover:bg-slate-800"
                >
                  ตั้งค่า Sync / โหมดออฟไลน์
                </button>
              </div>
            </div>
          )}

          {(statusBanner || recorder.error) && (
            <div className="mb-1 rounded-full border border-mint bg-mint-soft px-4 py-1 text-xs font-bold text-ink">
              {recorder.error ?? statusBanner}
            </div>
          )}

          {board.presenter && (
            <div className="mb-1.5 flex flex-wrap items-center justify-center gap-2 rounded-full border border-emerald-400/50 bg-emerald-950/75 px-3.5 py-1 text-xs font-bold text-emerald-200 shadow">
              <span>
                🎮 กำลังให้สิทธิ์คุมจอใหญ่: #{board.presenter.no} {board.presenter.nickname}
              </span>
              {session?.isLocked && (
                <button
                  type="button"
                  onClick={() => void sync.setLocked(pin, false)}
                  className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-extrabold text-slate-950"
                >
                  ปลดล็อกให้เด็กกด
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleTogglePresenter(null)}
                className="rounded-full bg-rose-500/80 px-2.5 py-0.5 text-[10px] font-bold text-white hover:bg-rose-500"
              >
                ยึดสิทธิ์คืน
              </button>
            </div>
          )}

          {/* Brainstorm context row (only shown when active to maximize board space) */}
          {(() => {
            const stickies = activePage.items.filter((it) => it.data.kind === 'sticky');
            const bsCfg = activePage.brainstorm ?? DEFAULT_BRAINSTORM_CONFIG;
            const isBrainstormTemplate =
              activePage.background === 'swot' ||
              activePage.background === 'fishbone' ||
              activePage.background === 'empathy' ||
              activePage.background === 'exit_ticket' ||
              activePage.background === 'circle_map' ||
              activePage.background === 'bubble_map' ||
              activePage.background === 'double_bubble' ||
              activePage.background === 'tree_map' ||
              activePage.background === 'brace_map' ||
              activePage.background === 'flow_map' ||
              activePage.background === 'multi_flow' ||
              activePage.background === 'bridge_map' ||
              activePage.background === 'six_hats' ||
              activePage.background === 'pmi' ||
              activePage.background === 'frayer' ||
              activePage.background === 'story_map';
            const showBrainstormBar =
              isBrainstormTemplate ||
              stickies.length > 0 ||
              bsCfg.allowStudentStickies ||
              bsCfg.votingOpen;

            return (
              <>
                {showBrainstormBar && (
                  <div className="mb-1 flex w-full flex-wrap items-center justify-center gap-1.5 [&>*]:!mb-0">
                    <BrainstormControlBar
                      stickyCount={stickies.length}
                      unlockedStickyCount={stickies.filter((it) => !it.locked).length}
                      config={bsCfg}
                      onAddSticky={handleAddSticky}
                      onUpdateConfig={handleUpdateBrainstorm}
                      onResetVotes={handleResetBrainstormVotes}
                      onClusterByColor={handleClusterStickiesByColor}
                      onSortByVotes={handleSortStickiesByVotes}
                    />
                  </div>
                )}

                {/* 16:9 Canvas Container */}
                <div className="flex w-full flex-1 items-center justify-center overflow-hidden">
                  <div
                    className={`w-full ${
                      showBrainstormBar
                        ? 'max-w-[min(100%,calc((100vh-8.25rem)*16/9),120rem)]'
                        : 'max-w-[min(100%,calc((100vh-6.25rem)*16/9),120rem)]'
                    }`}
                  >
              <SmartBoardCanvas
                page={activePage}
                laser={board.laser}
                presenter={board.presenter}
                interactive
                interactionMode={interactionMode}
                activeTool={activeTool}
                activeColor={activeColor}
                activeWidth={activeWidth}
                velocityInk={velocityInk}
                localCameraOverride={
                  activePage.camera?.syncToStage === false
                    ? (localCameraByPage[activePage.id] ?? clampBoardCamera(activePage.camera))
                    : null
                }
                onCameraChange={(nextCam) => {
                  if (activePage.camera?.syncToStage === false) {
                    setLocalCameraByPage((prev) => ({
                      ...prev,
                      [activePage.id]: { ...nextCam, syncToStage: false },
                    }));
                  } else {
                    const curr = boardRef.current;
                    const nextPages = curr.pages.map((p, idx) =>
                      idx === curr.activePageIndex
                        ? { ...p, camera: { ...nextCam, syncToStage: true } }
                        : p,
                    );
                    void commitBoard({ ...curr, pages: nextPages });
                  }
                }}
                pin={pin}
                joinUrl={joinUrl}
                roster={roster}
                pickedStudentIds={pickedStudentIds}
                attendance={attendance}
                activityResponses={activityResponses}
                nowMs={nowMs}
                stageSoundMeter={tabletSoundMeter}
                slideDecks={slideDecks}
                selectedItemId={selectedItemId}
                autoFocusTextItemId={autoFocusTextItemId}
                canvasElementRef={inkCanvasRef}
                boardContainerRef={boardContainerRef}
                onSelectItem={(id) => {
                  setSelectedItemId(id);
                  if (id) setLassoSelection(null);
                  if (id !== autoFocusTextItemId) {
                    setAutoFocusTextItemId(null);
                  }
                }}
                onPlaceText={handlePlaceText}
                onCopyItem={handleCopyItem}
                onDuplicateItem={handleDuplicateItem}
                onCreateConnector={handleCreateConnector}
                onUpdateConnector={handleUpdateConnector}
                onDeleteConnector={handleDeleteConnector}
                onUpdateFrames={(nextFrames) =>
                  updateActivePage((p) => ({ ...p, frames: nextFrames }))
                }
                onSelectActiveFrame={(frameId) =>
                  updateActivePage((p) => ({ ...p, activeFrameId: frameId }))
                }
                lassoSelection={lassoSelection}
                onLassoSelectionChange={setLassoSelection}
                onTransformLassoSelection={handleTransformLassoSelection}
                onDeleteLassoSelection={handleDeleteLassoSelection}
                onDuplicateLassoSelection={handleDuplicateLassoSelection}
                onBoardContextMenu={setContextMenu}
                onStrokesChange={(nextStrokes: WhiteboardStroke[]) =>
                  updateActivePage((p) => ({ ...p, strokes: nextStrokes }))
                }
                onLaserChange={(laser) => {
                  void commitBoard({ ...boardRef.current, laser });
                }}
                onShadeChange={(shade: ScreenShadeState) =>
                  updateActivePage((p) => ({ ...p, shade }))
                }
                onSpotlightChange={(spotlight: SpotlightState) =>
                  updateActivePage((p) => ({ ...p, spotlight }))
                }
                smartPen={smartPen}
                stylusOnly={stylusOnly}
                onSmartShapeItem={(kind, box) => {
                  const maxZ = activePage.items.reduce((m, it) => Math.max(m, it.zIndex), 1);
                  const newItem = createCanvasItem('element', {
                    x: box.x,
                    y: box.y,
                    w: Math.max(0.16, box.w),
                    h: Math.max(0.12, box.h),
                    zIndex: maxZ + 1,
                    data: {
                      kind: 'element',
                      data: sanitizeStemElementData({ elementId: kind }),
                    },
                  });
                  updateActivePage(
                    (p) => ({ ...p, items: [...p.items, newItem] }),
                    'แปลงลายเส้นเป็นกล่องผังงาน (Smart Pen)',
                  );
                  setSelectedItemId(newItem.id);
                  setInteractionMode('select');
                }}
                onConvertStrokeToItem={(newItem, strokeIdToRemove, switchToSelect) => {
                  updateActivePage(
                    (p) => ({
                      ...p,
                      strokes: p.strokes.filter((s) => s.id !== strokeIdToRemove),
                      items: [...p.items, newItem],
                    }),
                    'แปลงลายเส้นเป็นวัตถุ',
                  );
                  setSelectedItemId(newItem.id);
                  if (switchToSelect) {
                    setInteractionMode('select');
                  }
                }}
                onStampCompassCircle={(geoItem, radiusNorm) => {
                  const cx = geoItem.x + geoItem.w / 2;
                  const cy = geoItem.y + geoItem.h / 2;
                  const rx = radiusNorm;
                  const ry = radiusNorm * (16 / 9);
                  const circleStroke: WhiteboardStroke = {
                    id: `st-compass-${Date.now()}`,
                    tool: 'circle',
                    color: activeColor || '#22d3ee',
                    width: activeWidth || 4,
                    points: [
                      [cx - rx, cy - ry],
                      [cx + rx, cy + ry],
                    ],
                  };
                  updateActivePage(
                    (p) => ({ ...p, strokes: [...p.strokes, circleStroke] }),
                    'วาดวงกลมด้วยวงเวียน',
                  );
                }}
                onUpdateItemGeometry={(id, patch) =>
                  updateActivePage((p) => ({
                    ...p,
                    items: p.items.map((it) => (it.id === id ? { ...it, ...patch } : it)),
                  }))
                }
                onUpdateItemViewport={(id, patch) =>
                  updateActivePage((p) => ({
                    ...p,
                    items: p.items.map((it) => (it.id === id ? { ...it, ...patch } : it)),
                  }))
                }
                onBringItemToFront={handleBringItemToFront}
                onToggleItemLock={(id) =>
                  updateActivePage((p) => ({
                    ...p,
                    items: p.items.map((it) =>
                      it.id === id ? { ...it, locked: !it.locked } : it,
                    ),
                  }))
                }
                onDeleteItem={(id) => {
                  if (selectedItemId === id) {
                    setSelectedItemId(null);
                    setAutoFocusTextItemId(null);
                  }
                  updateActivePage(
                    (p) => {
                      const nextItems = p.items.filter((it) => it.id !== id);
                      return {
                        ...p,
                        items: nextItems,
                        connectors: sanitizeConnectors(
                          p.connectors,
                          new Set(nextItems.map((it) => it.id)),
                        ),
                      };
                    },
                    'ลบวัตถุบนกระดาน',
                  );
                }}
                onUpdateItemData={(id, nextData: CanvasItemData) =>
                  updateActivePage((p) => ({
                    ...p,
                    items: p.items.map((it) => (it.id === id ? { ...it, data: nextData } : it)),
                  }))
                }
                onSpinStudent={handleSpinStudent}
                onResetStudentPool={handleResetStudentPool}
                onClearActivityResponses={(actId, targetSid) =>
                  void sync.clearActivityResponses(pin, actId, targetSid)
                }
                onAwardPoint={handleAwardPoint}
                onDropTool={handleDockClickOrDrop}
                onDropExternal={(payload) => void handleDropExternal(payload)}
              />
                  </div>
                </div>
              </>
            );
          })()}

          {/* FLOATING CONTEXTUAL TEXT FORMATTING TOOLBAR */}
          <TextFormatFloatingBar
            visible={interactionMode === 'text' || Boolean(selectedTextItem)}
            placementMode={interactionMode === 'text'}
            anchorBox={
              selectedTextItem
                ? {
                    x: selectedTextItem.x,
                    y: selectedTextItem.y,
                    w: selectedTextItem.w,
                    h: selectedTextItem.h,
                  }
                : null
            }
            boardContainerRef={boardContainerRef}
            style={activeTextStyle}
            presetColors={PEN_PRESET_COLORS}
            onUpdateStyle={updateActiveTextStyle}
            onPlaceCenter={() => handlePlaceText(0.33, 0.38)}
            onOpenComposer={
              selectedTextItem
                ? () => {
                    setAutoFocusTextItemId(null);
                    setTabletComposerItemId(selectedTextItem.id);
                  }
                : undefined
            }
            onDuplicate={
              selectedTextItem ? () => handleDuplicateItem(selectedTextItem.id) : undefined
            }
            onDone={() => {
              setSelectedItemId(null);
              setAutoFocusTextItemId(null);
            }}
          />

          {/* BOTTOM FLOATING ICON-ONLY TOOLBAR (Deep-Navy Sky-Mockup Pill) */}
          <div className="mt-1 flex w-fit max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-2xl border border-sky-300/40 bg-gradient-to-r from-[#0F2C4C] to-[#173F6B] px-2.5 py-1 text-xs shadow-lg">
            {/* Interaction Modes */}
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={() => {
                  setLassoSelection(null);
                  setInteractionMode('select');
                }}
                title="เลือก / ลากวัตถุ"
                aria-label="เลือก / ลากวัตถุ"
                className={`rounded-xl p-2 transition ${
                  interactionMode === 'select'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'bg-slate-950 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <MousePointer2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setLassoSelection(null);
                  setInteractionMode('pan');
                }}
                title="เลื่อนกระดานอิสระ (Pan / ลาก Space+เมาส์ หรือ 2 นิ้ว)"
                aria-label="เลื่อนกระดาน (Pan)"
                className={`rounded-xl p-2 transition ${
                  interactionMode === 'pan'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'bg-slate-950 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Hand className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedItemId(null);
                  setAutoFocusTextItemId(null);
                  setInteractionMode('lasso');
                }}
                title="วงพื้นที่เพื่อเลือกย้าย ย่อ/ขยาย คัดลอก หรือลบ (Lasso)"
                aria-label="เลือกพื้นที่ (Lasso)"
                className={`rounded-xl p-2 transition ${
                  interactionMode === 'lasso'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'bg-slate-950 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Lasso className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedItemId(null);
                  setAutoFocusTextItemId(null);
                  setLassoSelection(null);
                  setInteractionMode('connect');
                }}
                title="โยงเส้น Mind Map ระหว่างวัตถุ"
                aria-label="โยงเส้น Mind Map"
                className={`rounded-xl p-2 transition ${
                  interactionMode === 'connect'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'bg-slate-950 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <GitBranch className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedItemId(null);
                  setAutoFocusTextItemId(null);
                  setLassoSelection(null);
                  setInteractionMode('laser');
                }}
                title="เลเซอร์ชี้จุด"
                aria-label="เลเซอร์ชี้จุด"
                className={`rounded-xl p-2 transition ${
                  interactionMode === 'laser'
                    ? 'bg-rose-500 text-white'
                    : 'bg-slate-950 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Radio className="h-3.5 w-3.5" />
              </button>
            </div>

            <span className="h-5 w-px shrink-0 bg-slate-700/80" />

            {/* Drawing Tools, Shapes, T Text + Quick Undo & Clear Ink */}
            <div className="flex shrink-0 flex-nowrap items-center gap-0.5">
              {(
                [
                  { id: 'pen', label: 'ปากกา', icon: Pen },
                  { id: 'highlighter', label: 'ไฮไลต์', icon: Highlighter },
                  { id: 'stroke_eraser', label: 'ยางลบ (แตะเส้น/วัตถุเพื่อลบ)', icon: Eraser },
                  { id: 'line', label: 'เส้นตรง', icon: Minus },
                  { id: 'arrow', label: 'ลูกศร', icon: ArrowRight },
                  { id: 'rect', label: 'สี่เหลี่ยม', icon: Square },
                  { id: 'circle', label: 'วงกลม', icon: Circle },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setSelectedItemId(null);
                    setAutoFocusTextItemId(null);
                    setLassoSelection(null);
                    setActiveTool(id);
                    setInteractionMode('draw');
                  }}
                  title={label}
                  aria-label={label}
                  className={`rounded-lg p-1.5 transition ${
                    interactionMode === 'draw' && activeTool === id
                      ? 'bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/50'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </button>
              ))}

              <button
                type="button"
                onClick={() => setVelocityInk((v) => !v)}
                title={
                  velocityInk
                    ? 'ปิดหมึกพู่กันแปรผันตามความเร็ว'
                    : 'เปิดหมึกพู่กันแปรผันตามความเร็ว (Limnu-style Velocity Ink)'
                }
                aria-label="หมึกพู่กันแปรผันตามความเร็ว"
                className={`rounded-lg p-1.5 transition ${
                  velocityInk
                    ? 'bg-indigo-500/25 text-indigo-200 ring-1 ring-indigo-400/50'
                    : 'text-slate-500 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Feather className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setSmartPen((v) => !v)}
                title={
                  smartPen
                    ? 'ปิด Smart Pen (แปลงลายเส้นเป็นรูปทรง/ผังงาน)'
                    : 'เปิด Smart Pen: วาดสี่เหลี่ยม/วงกลม/ข้าวหลามตัด/เส้นตรง แล้วแปลงเป็นรูปทรงคมชัดอัตโนมัติ (แบบ Lekh)'
                }
                aria-label="Smart Pen แปลงรูปทรง"
                className={`rounded-lg p-1.5 transition ${
                  smartPen
                    ? 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/60'
                    : 'text-slate-500 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Wand2 className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setStylusOnly((v) => !v)}
                title={
                  stylusOnly
                    ? 'ปิดโหมดปากกาเท่านั้น (Stylus-Only)'
                    : 'เปิดโหมดปากกาเท่านั้น (Stylus-Only: ป้องกันฝ่ามือ/นิ้วเขียนมั่วบนแท็บเล็ต)'
                }
                aria-label="โหมดปากกาเท่านั้น"
                className={`rounded-lg p-1.5 transition ${
                  stylusOnly
                    ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/60'
                    : 'text-slate-500 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <PenTool className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedItemId(null);
                  setAutoFocusTextItemId(null);
                  setLassoSelection(null);
                  setInteractionMode('text');
                }}
                title="พิมพ์ตัวอักษร (T)"
                aria-label="พิมพ์ตัวอักษร (T)"
                className={`rounded-lg p-1.5 transition ${
                  interactionMode === 'text' || Boolean(selectedTextItem)
                    ? 'bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/50'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Type className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedItemId(null);
                  setAutoFocusTextItemId(null);
                  setLassoSelection(null);
                  setShowHandwritingModal(true);
                }}
                title="เขียนลายมือแปลงเป็นฟ้อนท์สวยๆ"
                aria-label="เขียนลายมือแปลงเป็นฟ้อนท์สวยๆ"
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                  showHandwritingModal
                    ? 'bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/50'
                    : 'text-cyan-200 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span className="hidden 2xl:inline">ลายมือ→ฟ้อนท์</span>
              </button>

              <span className="mx-0.5 h-5 w-px bg-slate-700/80" />

              <button
                type="button"
                disabled={activePage.strokes.length === 0}
                onClick={() =>
                  updateActivePage((p) => ({ ...p, strokes: p.strokes.slice(0, -1) }))
                }
                className="rounded-lg border border-slate-700 bg-slate-950 p-1.5 text-slate-200 hover:bg-slate-800 disabled:opacity-35"
                title="ย้อนเส้นล่าสุด"
                aria-label="ย้อนเส้นล่าสุด"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                disabled={activePage.strokes.length === 0}
                onClick={() => {
                  setLassoSelection(null);
                  updateActivePage((p) => ({ ...p, strokes: [] }), 'ล้างหมึก');
                }}
                className="rounded-lg border border-rose-500/35 bg-rose-500/15 p-1.5 text-rose-200 hover:bg-rose-500/25 disabled:opacity-35"
                title="ล้างลายเส้นทั้งหน้า"
                aria-label="ล้างลายเส้นทั้งหน้า"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>

              {clipboard && (
                <button
                  type="button"
                  onClick={() => handlePasteAt()}
                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/50 bg-cyan-500/20 px-2 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-500/35"
                  title="วางสิ่งที่คัดลอกไว้ลงบนกระดาน (Ctrl+V)"
                  aria-label="วางสิ่งที่คัดลอก"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  <span>วาง</span>
                </button>
              )}
            </div>

            <span className="h-5 w-px shrink-0 bg-slate-700/80" />

            {/* Colors & Width Symbols */}
            <div className="flex shrink-0 items-center gap-1">
              {PEN_PRESET_COLORS.map((c) => {
                const isTextFocus = interactionMode === 'text' || Boolean(selectedTextItem);
                const currentColor = isTextFocus ? activeTextStyle.color : activeColor;
                return (
                  <button
                    key={c}
                    type="button"
                    aria-label={`เลือกสี ${c}`}
                    onClick={() => {
                      if (isTextFocus) {
                        updateActiveTextStyle({ color: c });
                      } else {
                        setActiveColor(c);
                        if (activeTool === 'eraser') setActiveTool('pen');
                        setInteractionMode('draw');
                      }
                    }}
                    className={`h-5 w-5 rounded-full border ${
                      currentColor === c ? 'scale-110 border-white ring-2 ring-cyan-400/50' : 'border-slate-700'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                );
              })}
              <input
                type="color"
                value={
                  interactionMode === 'text' || Boolean(selectedTextItem)
                    ? activeTextStyle.color
                    : activeColor
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (interactionMode === 'text' || Boolean(selectedTextItem)) {
                    updateActiveTextStyle({ color: val });
                  } else {
                    setActiveColor(val);
                    setInteractionMode('draw');
                  }
                }}
                title="เลือกสีอิสระ"
                aria-label="เลือกสีอิสระ"
                className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
              />
              {(
                [
                  { w: 2, label: 'เส้นเล็ก (S)', dotCls: 'h-1.5 w-1.5' },
                  { w: 4, label: 'เส้นกลาง (M)', dotCls: 'h-2.5 w-2.5' },
                  { w: 8, label: 'เส้นใหญ่ (L)', dotCls: 'h-3.5 w-3.5' },
                ] as const
              ).map(({ w, label, dotCls }) => (
                <button
                  key={w}
                  type="button"
                  title={label}
                  aria-label={label}
                  onClick={() => setActiveWidth(w)}
                  className={`flex h-6 w-6 items-center justify-center rounded-lg transition ${
                    activeWidth === w
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-950 text-slate-400 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <span className={`block rounded-full bg-current ${dotCls}`} />
                </button>
              ))}
            </div>

            <span className="h-5 w-px shrink-0 bg-slate-700/80" />

            {/* Shade + Background Template */}
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  updateActivePage(
                    (p) => ({
                      ...p,
                      shade: {
                        enabled: !p.shade?.enabled,
                        heightRatio: p.shade?.heightRatio ?? 0.46,
                        x: p.shade?.x ?? 0.08,
                        y: p.shade?.y ?? 0.44,
                        w: p.shade?.w ?? 0.84,
                        h: p.shade?.h ?? 0.46,
                      },
                    }),
                    'สลับม่านบังเฉลย',
                  )
                }
                title={activePage.shade?.enabled ? 'ปิดม่านบังเฉลย' : 'เปิดม่านบังเฉลย'}
                aria-label="สลับม่านบังเฉลย"
                className={`rounded-xl p-2 transition ${
                  activePage.shade?.enabled
                    ? 'bg-amber-400 text-slate-950'
                    : 'border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() =>
                  updateActivePage(
                    (p) => ({
                      ...p,
                      spotlight: {
                        enabled: !p.spotlight?.enabled,
                        shape: p.spotlight?.shape ?? 'circle',
                        x: p.spotlight?.x ?? 0.35,
                        y: p.spotlight?.y ?? 0.3,
                        w: p.spotlight?.w ?? 0.3,
                        h: p.spotlight?.h ?? 0.35,
                      },
                    }),
                    'สลับสปอตไลท์',
                  )
                }
                title={activePage.spotlight?.enabled ? 'ปิดสปอตไลท์' : 'เปิดสปอตไลท์ส่องจุดเน้น (Spotlight)'}
                aria-label="สลับสปอตไลท์"
                className={`rounded-xl p-2 transition ${
                  activePage.spotlight?.enabled
                    ? 'bg-amber-400 text-slate-950'
                    : 'border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <Flashlight className="h-3.5 w-3.5" />
              </button>

              <BoardBackgroundPopover
                background={activePage.background}
                backgroundColor={activePage.backgroundColor}
                backgroundImage={activePage.backgroundImage}
                backgroundFit={activePage.backgroundFit}
                pageCount={board.pages.length}
                onChangeBackground={(patch) =>
                  updateActivePage(
                    (p) => ({
                      ...p,
                      ...(patch.background !== undefined ? { background: patch.background } : {}),
                      ...('backgroundColor' in patch
                        ? { backgroundColor: patch.backgroundColor }
                        : {}),
                      ...('backgroundImage' in patch
                        ? { backgroundImage: patch.backgroundImage }
                        : {}),
                      ...(patch.backgroundFit !== undefined
                        ? { backgroundFit: patch.backgroundFit }
                        : {}),
                    }),
                    'เปลี่ยนพื้นหลังกระดาน',
                  )
                }
                onUploadImageFile={handleUploadBackgroundImage}
                onApplyToAllPages={() => {
                  const curr = boardRef.current;
                  const src = curr.pages[curr.activePageIndex] ?? activePage;
                  void commitBoard(
                    {
                      ...curr,
                      pages: curr.pages.map((pg) => ({
                        ...pg,
                        background: src.background,
                        backgroundColor: src.backgroundColor,
                        backgroundImage: src.backgroundImage,
                        backgroundFit: src.backgroundFit,
                      })),
                    },
                    'ใช้พื้นหลังกับทุกหน้า',
                  );
                }}
              />
            </div>
          </div>
        </main>

        {!focusBoardMode && (
          <LiveClassroomSidebar
            trafficStats={trafficStats}
            lessonFlow={board.lessonFlow}
            handRaiseCount={
              activityResponses.filter((r) => r.actId === 'hand_raise' && r.answer === 'raised')
                .length
            }
            miniBoardCount={activityResponses.filter((r) => r.actId === 'mini_board').length}
            privateQaCount={activityResponses.filter((r) => r.actId === 'private_qa').length}
            onOpenDrawer={(tab) => setActiveDrawer(tab)}
          />
        )}

        {/* RIGHT EDGE RAIL + PRIVATE DRAWERS + SMART POPUPS */}
        <TeacherEdgeDrawers
          activeDrawer={activeDrawer}
          onSelectDrawer={setActiveDrawer}
          pin={pin}
          sessionTitle={session?.title}
          trafficStats={trafficStats}
          attendance={attendance}
          activityResponses={activityResponses}
          scores={scores}
          notesDraft={notesDraft}
          answerKeyDraft={answerKeyDraft}
          notesSaved={notesSaved}
          roster={roster}
          sharedResource={board.sharedResource ?? null}
          activePresenterSid={activePresenterSid}
          onTogglePresenter={(student) => void handleTogglePresenter(student)}
          onResetTrafficLight={() => void sync.resetTrafficLight(pin, trafficNonce + 1)}
          onClearHandRaise={(targetSid) =>
            void sync.clearActivityResponses(pin, 'hand_raise', targetSid)
          }
          onAwardPoint={handleAwardPoint}
          onAwardClassPoint={handleAwardClassPoint}
          onResetScores={() => {
            setScores({});
            setSyncedBonusBySid({});
            try {
              window.localStorage.removeItem(`gorclass_synced_bonus_v1:${pin}`);
            } catch {
              // Ignore storage failures
            }
          }}
          onNotesChange={setNotesDraft}
          onAnswerKeyChange={setAnswerKeyDraft}
          onSaveRoster={(nextRoster) => {
            setRoster(nextRoster);
            saveTeacherRoster(nextRoster);
            setPickedStudentIds([]);
          }}
          onPushResource={(res: SharedResourcePush | null) => {
            void commitBoard({ ...boardRef.current, sharedResource: res }, 'แชร์ลิงก์ให้นักเรียน');
          }}
          participationBonus={unsyncedParticipationBonus}
          onSyncParticipationScores={handleSyncParticipationScores}
          onPrintReportPdf={handlePrintReportPdf}
          onShowcaseMiniBoard={(dataUrl, title) => {
            addItemToBoard('image', undefined, undefined, {
              data: {
                kind: 'image',
                mediaType: 'image',
                url: dataUrl,
                title,
                annotations: [],
              },
            });
          }}
          onPinPrivateQuestion={(questionText) => {
            addItemToBoard('sticky', undefined, undefined, {
              data: {
                kind: 'sticky',
                data: {
                  text: `❓ ${questionText}`,
                  color: 'lavender',
                  votes: 0,
                },
              },
            });
          }}
          onClearActivityResponse={(actId, targetSid) =>
            void sync.clearActivityResponses(pin, actId, targetSid)
          }
        />
      </div>

      <StemElementPicker
        open={showStemPicker}
        initialFilter={stemPickerFilter}
        onClose={() => setShowStemPicker(false)}
        onSelectElement={handleAddStemElement}
      />

      <HandwritingToFontModal
        open={showHandwritingModal}
        defaultColor={activeColor}
        onClose={() => setShowHandwritingModal(false)}
        onInsertText={({ text, fontFamily, color, fontSize }) => {
          const maxZ = activePage.items.reduce((m, it) => Math.max(m, it.zIndex), 10);
          const created = createCanvasItem('text', {
            x: 0.25,
            y: 0.35,
            w: Math.min(0.65, Math.max(0.24, text.length * 0.022 + 0.1)),
            h: 0.14,
            zIndex: maxZ + 1,
            data: {
              kind: 'text',
              data: sanitizeTextBoxData({
                text,
                fontFamily,
                color,
                fontSize,
              }),
            },
          });
          updateActivePage(
            (p) => ({ ...p, items: [...p.items, created] }),
            'แปลงลายมือเป็นข้อความฟ้อนท์',
          );
          setSelectedItemId(created.id);
          setInteractionMode('select');
        }}
      />

      {(() => {
        const composerItem = tabletComposerItemId
          ? activePage.items.find(
              (it) => it.id === tabletComposerItemId && it.data.kind === 'text',
            )
          : undefined;
        const composerData =
          composerItem && composerItem.data.kind === 'text' ? composerItem.data.data : null;
        return (
          <TabletTextComposerModal
            open={Boolean(composerItem && composerData)}
            value={composerData}
            onChange={(nextData) => {
              if (!composerItem) return;
              updateActivePage((p) => ({
                ...p,
                items: p.items.map((it) =>
                  it.id === composerItem.id ? { ...it, data: { kind: 'text', data: nextData } } : it,
                ),
              }));
            }}
            onClose={() => setTabletComposerItemId(null)}
          />
        );
      })()}

      <ExitTicketModal
        open={showExitTicketModal}
        exitTicket={board.exitTicket}
        responses={activityResponses}
        onClose={() => setShowExitTicketModal(false)}
        onUpdateExitTicket={(nextEt) => {
          void commitBoard(
            { ...boardRef.current, exitTicket: nextEt },
            nextEt?.active ? 'อัปเดต Exit Ticket' : 'ปิด Exit Ticket',
          );
        }}
        onAnnounce={(msg) => speakThaiAnnouncement(msg)}
      />

      <TeamGroupingModal
        open={showTeamGroupingModal}
        roster={roster}
        attendance={attendance}
        scores={scores}
        onAwardPoint={handleAwardPoint}
        onPlaceTeamsSticky={(teams) => {
          const colors = ['mint', 'yellow', 'sky', 'pink', 'lavender'] as const;
          const maxZ = activePage.items.reduce((m, it) => Math.max(m, it.zIndex), 10);
          const created = teams
            .filter((t) => t.members.length > 0)
            .map((t, idx) =>
              createCanvasItem('sticky', {
                x: 0.05 + (idx % 4) * 0.23,
                y: 0.1 + Math.floor(idx / 4) * 0.34,
                w: 0.21,
                h: 0.28,
                zIndex: maxZ + 1 + idx,
                data: {
                  kind: 'sticky',
                  data: {
                    text: `${t.name}\n${t.members.map((m) => `• #${m.no} ${m.nickname}`).join('\n')}`,
                    color: colors[idx % colors.length],
                    votes: 0,
                  },
                },
              }),
            );
          if (created.length > 0) {
            updateActivePage(
              (p) => ({ ...p, items: [...p.items, ...created] }),
              'วางผังกลุ่มบนกระดาน',
            );
          }
        }}
        onClose={() => setShowTeamGroupingModal(false)}
      />

      <SheetsExportModal
        open={showSheetsExportModal}
        pin={pin}
        sessionTitle={session?.title ?? 'GorClass AI'}
        attendance={attendance}
        scores={scores}
        responses={activityResponses}
        exitTicketNonce={board.exitTicket?.nonce}
        onClose={() => setShowSheetsExportModal(false)}
      />

      <LessonInsightsModal
        open={showInsightsModal}
        sessionTitle={session?.title ?? 'GorClass AI'}
        lessonFlow={board.lessonFlow}
        attendance={attendance}
        trafficStats={trafficStats}
        exitTicket={board.exitTicket}
        responses={activityResponses}
        scores={scores}
        onSpeakSummary={(text) => speakThaiAnnouncement(text)}
        onOpenSheetsExport={() => setShowSheetsExportModal(true)}
        onClose={() => setShowInsightsModal(false)}
      />

      <VirtualLabPickerModal
        open={showVirtualLabModal}
        onClose={() => setShowVirtualLabModal(false)}
        onSelectLab={(lab) => {
          if (lab.mode === 'embed') {
            addItemToBoard('embed', undefined, undefined, {
              w: 0.56,
              h: 0.62,
              data: {
                kind: 'embed',
                mediaType: 'embed',
                title: lab.title,
                url: lab.url,
                annotations: [],
              },
            });
          } else {
            addItemToBoard('browser', undefined, undefined, {
              w: 0.58,
              h: 0.64,
              data: {
                kind: 'browser',
                data: {
                  url: lab.url,
                  title: lab.title,
                  history: [lab.url],
                  historyIndex: 0,
                },
              },
            });
          }
        }}
      />

      <CoBoardControlPopover
        open={showCoBoardMenu}
        pin={pin}
        config={
          board.coBoard ?? { mode: 'view_only', frozen: false, allowedHashes: [], grantedAt: 0 }
        }
        attendance={attendance}
        onClose={() => setShowCoBoardMenu(false)}
        onChange={(nextCo: CoBoardConfig) => {
          void commitBoard({ ...boardRef.current, coBoard: nextCo }, 'ปรับสิทธิ์ร่วมเขียน');
        }}
      />

      <TeacherNotificationToasts toasts={toasts} />
      <BrandFooter compact />

      {/* Quick Link Modal (YouTube / Canva / Slides / PowerPoint Online / PhET / GeoGebra) */}
      {linkPromptKind && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
          <div className="w-full max-w-md rounded-3xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">
                {linkPromptKind === 'youtube'
                  ? 'เพิ่มคลิปวิดีโอ YouTube ลงกระดาน'
                  : 'เพิ่มลิงก์งานนำเสนอ / สื่อการสอน'}
              </h3>
              <button
                type="button"
                onClick={() => setLinkPromptKind(null)}
                className="rounded-full bg-slate-800 p-1.5 text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {linkPromptKind === 'youtube'
                ? 'วางลิงก์ YouTube เพื่อฉายบนกระดานและสั่งเล่น/หยุดจากแท็บเล็ต'
                : 'รองรับลิงก์ Canva, Google Slides, PowerPoint Online (OneDrive), PhET, GeoGebra'}
            </p>
            {linkErr && (
              <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/15 p-2.5 text-xs text-rose-200">
                {linkErr}
              </div>
            )}
            <div className="mt-4 space-y-3">
              <input
                type="text"
                value={linkTitleInput}
                onChange={(e) => setLinkTitleInput(e.target.value)}
                placeholder="ชื่อสื่อ (ไม่บังคับ)"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-xs text-white"
              />
              <input
                type="url"
                value={linkUrlInput}
                onChange={(e) => setLinkUrlInput(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-xs text-white"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLinkPromptKind(null)}
                  className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={handleConfirmLinkModal}
                  className="rounded-xl bg-cyan-500 px-5 py-2 text-xs font-bold text-slate-950"
                >
                  วางลงกระดาน
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showPrintModal && (
        <PrintablePinCard
          pin={pin}
          title={session?.title ?? 'GorClass AI • PTN Smart Board'}
          joinUrl={joinUrl}
          onClose={() => setShowPrintModal(false)}
        />
      )}

      {showSettingsModal && (
        <BoardSettingsModal
          settings={settings}
          onChangeSettings={(next) => {
            setSettings(next);
            window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
          }}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      <OutlineDiagramModal
        open={showOutlineModal}
        onClose={() => setShowOutlineModal(false)}
        onGenerate={(text, kind) => {
          const maxZ = activePage.items.reduce((m, it) => Math.max(m, it.zIndex), 1);
          const { items, connectors } = generateDiagramFromOutline(text, kind, maxZ + 1);
          if (items.length === 0) return;
          updateActivePage(
            (p) => ({
              ...p,
              items: [...p.items, ...items],
              connectors: [...(p.connectors ?? []), ...connectors].slice(-120),
            }),
            'สร้างผังจากหัวข้ออัตโนมัติ',
          );
          setInteractionMode('select');
        }}
      />

      <LayerManagerPopover
        open={showLayerManager}
        items={activePage.items}
        selectedItemId={selectedItemId}
        onClose={() => setShowLayerManager(false)}
        onSelectItem={(id) => {
          setSelectedItemId(id);
          setInteractionMode('select');
        }}
        onReorderZ={(id, direction) => {
          updateActivePage((p) => {
            const sorted = [...p.items].sort((a, b) => a.zIndex - b.zIndex);
            const idx = sorted.findIndex((it) => it.id === id);
            if (idx < 0) return p;
            const swapIdx = direction === 'up' ? idx + 1 : idx - 1;
            if (swapIdx < 0 || swapIdx >= sorted.length) return p;
            const reordered = [...sorted];
            const tmp = reordered[idx];
            reordered[idx] = reordered[swapIdx];
            reordered[swapIdx] = tmp;
            const zMap = new Map(reordered.map((it, i) => [it.id, i + 1]));
            return {
              ...p,
              items: p.items.map((it) => ({ ...it, zIndex: zMap.get(it.id) ?? it.zIndex })),
            };
          }, 'สลับเลเยอร์');
        }}
        onToggleLock={(id) =>
          updateActivePage((p) => ({
            ...p,
            items: p.items.map((it) => (it.id === id ? { ...it, locked: !it.locked } : it)),
          }))
        }
        onDeleteItem={(id) => {
          if (selectedItemId === id) setSelectedItemId(null);
          updateActivePage((p) => {
            const nextItems = p.items.filter((it) => it.id !== id);
            return {
              ...p,
              items: nextItems,
              connectors: sanitizeConnectors(p.connectors, new Set(nextItems.map((it) => it.id))),
            };
          }, 'ลบวัตถุ');
        }}
      />

      <WebImageSearchModal
        open={showWebImageModal}
        onClose={() => setShowWebImageModal(false)}
        onPickImage={(url, title) => {
          const maxZ = activePage.items.reduce((m, it) => Math.max(m, it.zIndex), 1);
          const item = createCanvasItem('image', {
            x: 0.2,
            y: 0.14,
            w: 0.45,
            h: 0.48,
            zIndex: maxZ + 1,
            data: {
              kind: 'image',
              mediaType: 'image',
              title,
              url,
              annotations: [],
            },
          });
          updateActivePage((p) => ({ ...p, items: [...p.items, item] }), 'วางภาพจากเว็บ');
          setSelectedItemId(item.id);
          setInteractionMode('select');
        }}
      />

      <ShareBoardModal
        open={showShareModal}
        pin={pin}
        joinUrl={joinUrl}
        stageUrl={stageUrl}
        allowStudentTakeaway={Boolean(board.allowStudentTakeaway)}
        onClose={() => setShowShareModal(false)}
        onToggleTakeaway={() => {
          const curr = boardRef.current;
          const nextVal = !curr.allowStudentTakeaway;
          void commitBoard(
            { ...curr, allowStudentTakeaway: nextVal },
            nextVal ? 'เปิดให้นักเรียนบันทึกสรุปกระดาน' : 'ปิดการบันทึกสรุปกระดานฝั่งเด็ก',
          );
        }}
        onExportPng={() => void exportBoardPageToPng(activePage)}
        onExportPdf={handlePrintReportPdf}
      />

      <BoardContextMenu
        target={contextMenu}
        item={
          contextMenu?.kind === 'item'
            ? activePage.items.find((it) => it.id === contextMenu.itemId) ?? null
            : null
        }
        lassoCount={
          lassoSelection
            ? lassoSelection.strokeIds.length + lassoSelection.itemIds.length
            : 0
        }
        hasClipboard={Boolean(clipboard)}
        canUndo={undoStack.length > 0}
        hasStrokes={activePage.strokes.length > 0}
        shadeEnabled={Boolean(activePage.shade?.enabled)}
        onClose={() => setContextMenu(null)}
        onCopyItem={handleCopyItem}
        onDuplicateItem={handleDuplicateItem}
        onBringToFront={handleBringItemToFront}
        onSendToBack={handleSendItemToBack}
        onToggleLock={(id) =>
          updateActivePage((p) => ({
            ...p,
            items: p.items.map((it) => (it.id === id ? { ...it, locked: !it.locked } : it)),
          }))
        }
        onAddConnectedChild={handleAddConnectedChild}
        onDeleteItem={(id) => {
          if (selectedItemId === id) {
            setSelectedItemId(null);
            setAutoFocusTextItemId(null);
          }
          updateActivePage(
            (p) => {
              const nextItems = p.items.filter((it) => it.id !== id);
              return {
                ...p,
                items: nextItems,
                connectors: sanitizeConnectors(
                  p.connectors,
                  new Set(nextItems.map((it) => it.id)),
                ),
              };
            },
            'ลบวัตถุบนกระดาน',
          );
        }}
        onCopyLasso={handleCopyLasso}
        onDuplicateLasso={handleDuplicateLassoSelection}
        onDeleteLasso={handleDeleteLassoSelection}
        onClearLasso={() => setLassoSelection(null)}
        onPasteAt={(nx, ny) => handlePasteAt(nx, ny)}
        onAddTextAt={(nx, ny) => handlePlaceText(nx, ny)}
        onAddNoteAt={(nx, ny) => handlePlaceNoteAt(nx, ny)}
        onActivateLasso={() => {
          setSelectedItemId(null);
          setAutoFocusTextItemId(null);
          setInteractionMode('lasso');
        }}
        onUndo={() => void handleUndo()}
        onClearInk={() => {
          setLassoSelection(null);
          updateActivePage((p) => ({ ...p, strokes: [] }), 'ล้างหมึก');
        }}
        onAddPage={() => {
          const curr = boardRef.current;
          const newPage = createEmptyCanvasPage(curr.pages.length, activePage.background);
          if (activePage.backgroundColor) {
            newPage.backgroundColor = activePage.backgroundColor;
          }
          const nextPages = [...curr.pages, newPage];
          setLassoSelection(null);
          setSelectedItemId(null);
          void commitBoard(
            { ...curr, pages: nextPages, activePageIndex: nextPages.length - 1 },
            'เพิ่มหน้ากระดาน',
          );
        }}
        onToggleShade={() =>
          updateActivePage(
            (p) => ({
              ...p,
              shade: {
                enabled: !p.shade?.enabled,
                heightRatio: p.shade?.heightRatio ?? 0.46,
                x: p.shade?.x ?? 0.08,
                y: p.shade?.y ?? 0.44,
                w: p.shade?.w ?? 0.84,
                h: p.shade?.h ?? 0.46,
              },
            }),
            'สลับม่านบังเฉลย',
          )
        }
        onExportPng={() => void exportBoardPageToPng(activePage)}
      />
    </div>
  );
}
