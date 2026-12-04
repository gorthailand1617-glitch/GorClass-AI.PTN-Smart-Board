/**
 * GorClass AI / PTN Smart Board — Core Domain & Firestore Schema Types (Blueprint v2.1)
 * Dev By Kru.gorthailand
 */

export type DeviceRole = 'teacher' | 'stage' | 'student';

export type SessionStatus = 'active' | 'ended';

export type StageWidgetType =
  | 'welcome'
  | 'timer'
  | 'picker'
  | 'sound'
  | 'prompt'
  | 'media'
  | 'whiteboard';

export type TrafficLightVote = 'green' | 'yellow' | 'red';

export interface TrafficLightVoter {
  sid: string;
  vote: TrafficLightVote;
  ts: number;
}

export type SoundSensitivity = 'quiet' | 'normal' | 'lively';

export interface TeacherDoc {
  tid: string;
  name: string;
  school: string;
  settings: {
    defaultDurationHours: number;
    ttsEnabled: boolean;
  };
}

export interface ClassRosterMember {
  sid: string;
  nickname: string;
  no: string;
  roleHistory: string[];
}

export interface ClassDoc {
  cid: string;
  tid: string;
  name: string;
  roster: ClassRosterMember[];
}

export interface TimerPhase {
  id: string;
  label: string;
  durationSec: number;
  color: 'cyan' | 'amber' | 'emerald' | 'indigo' | 'rose';
}

export interface TimerPayload {
  phases: TimerPhase[];
  currentPhaseIndex: number;
  remainingSec: number;
  isRunning: boolean;
  startedAtMs: number | null;
  updatedAtMs: number;
  ttsEnabled: boolean;
}

export interface PickedStudentRef {
  sid: string;
  no: string;
  nickname: string;
}

export interface NamePickerPayload {
  selectedStudent: PickedStudentRef | null;
  isSpinning: boolean;
  spinNonce: number;
  remainingCount: number;
  totalCount: number;
  pickedHistory: PickedStudentRef[];
  ttsEnabled: boolean;
}

export interface SoundMeterPayload {
  thresholdDb: number;
  sensitivity: SoundSensitivity;
  label: string;
}

/**
 * PromptPayload:
 * Security rule — `answerPreview` MUST ONLY be populated when `stage.isRevealed === true`.
 * Otherwise omit/leave empty so answers never leak to Stage or Student before Reveal.
 */
export interface PromptPayload {
  title: string;
  question: string;
  answerPreview?: string;
}

export interface WelcomePayload {
  title: string;
  subtitle: string;
}

export type WhiteboardTool = 'pen' | 'highlighter' | 'eraser';

export type WhiteboardBackground = 'dark' | 'light' | 'grid';

export interface WhiteboardStroke {
  id: string;
  tool: WhiteboardTool;
  color: string;
  width: number;
  points: Array<[number, number]>;
}

export interface WhiteboardPayload {
  background: WhiteboardBackground;
  strokes: WhiteboardStroke[];
  backgroundImage?: string;
  caption?: string;
  clearNonce: number;
}

export type MediaType = 'image' | 'pdf_slide' | 'youtube' | 'embed';

export interface YouTubeCommand {
  action: 'play' | 'pause' | 'seek';
  seconds?: number;
  nonce: number;
}

export interface MediaPayload {
  mediaType: MediaType;
  title: string;
  url: string;
  videoId?: string;
  slideIndex?: number;
  slideCount?: number;
  ytCommand?: YouTubeCommand;
  annotations: WhiteboardStroke[];
}

export type StagePayload =
  | { kind: 'welcome'; data: WelcomePayload }
  | { kind: 'timer'; data: TimerPayload }
  | { kind: 'picker'; data: NamePickerPayload }
  | { kind: 'sound'; data: SoundMeterPayload }
  | { kind: 'prompt'; data: PromptPayload }
  | { kind: 'media'; data: MediaPayload }
  | { kind: 'whiteboard'; data: WhiteboardPayload };

/**
 * StageState lives inside `sessions/{pin}.stage` (and mirrored for Stage Read-Only listeners).
 * Stage devices are strictly Read-Only and NEVER access `sessions/{pin}/private/{tid}`.
 */
export interface StageState {
  widget: StageWidgetType;
  payload: StagePayload;
  isBlackout: boolean;
  blackoutMessage: string;
  isRevealed: boolean;
  trafficResetNonce: number;
  updatedAt: number;
}

export interface SessionDoc {
  pin: string;
  cid: string;
  tid: string;
  title: string;
  status: SessionStatus;
  isLocked: boolean;
  createdAt: number;
  expiresAt: number;
  stage: StageState;
}

export interface TrafficLightStats {
  green: number;
  yellow: number;
  red: number;
  total: number;
  resetNonce: number;
  voters?: TrafficLightVoter[];
}

export interface HandQueueItem {
  sid: string;
  nickname: string;
  no: string;
  requestedAt: number;
}

/**
 * PrivateTeacherDoc lives at `sessions/{pin}/private/{tid}`.
 * Accessible ONLY by the owning Teacher Controller (`request.auth.uid == tid`).
 */
export interface PrivateTeacherDoc {
  tid: string;
  notes: string;
  answerKey: string;
  aiSummary: string;
  trafficLightStats: TrafficLightStats;
  handQueue: HandQueueItem[];
  updatedAt: number;
}

export interface AttendanceDoc {
  sid: string;
  nickname: string;
  no: string;
  joinedAt: number;
  status: 'present' | 'late';
}

export interface PresenceDoc {
  deviceId: string;
  role: DeviceRole;
  lastSeen: number;
}

export interface ResponseDoc {
  sid: string;
  actId: string;
  answer: TrafficLightVote | string;
  imageUrl?: string;
  isApproved: boolean;
  resetNonce?: number;
  ts: number;
}

export interface EventDoc {
  eid: string;
  type: string;
  sid: string;
  points: number;
  ts: number;
}

export interface LessonBlock {
  type: StageWidgetType;
  duration: number;
  content: string;
  notes: string;
}

export interface LessonDoc {
  lid: string;
  tid: string;
  title: string;
  blocks: LessonBlock[];
}

export type ActivityType =
  | 'poll'
  | 'quiz'
  | 'wordcloud'
  | 'matching'
  | 'ordering'
  | 'sorting'
  | 'gallery'
  | 'oneminute';

export interface ActivityDoc {
  aid: string;
  tid: string;
  type: ActivityType;
  isLocked: boolean;
  isDiffPush: boolean;
  questions: Array<{ id: string; prompt: string; choices?: string[] }>;
  aiGenerated: boolean;
}

export interface ControllerUndoSnapshot {
  stage: StageState;
  isLocked: boolean;
  label: string;
  timestamp: number;
}

export interface PublicAttendanceSummary {
  count: number;
  recentNicknames: Array<{ no: string; nickname: string; joinedAt: number }>;
}
