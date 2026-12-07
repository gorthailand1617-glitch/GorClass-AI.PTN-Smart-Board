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
  | 'whiteboard'
  | 'canvas';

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
  mode?: 'countdown' | 'stopwatch';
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

export interface SoundLiveMeterSnapshot {
  db: number;
  peakDb: number;
  bars: number[];
  ts: number;
}

export interface SoundMeterPayload {
  thresholdDb: number;
  sensitivity: SoundSensitivity;
  label: string;
  alertSound?: boolean;
  liveMeter?: SoundLiveMeterSnapshot | null;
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

export type WhiteboardTool =
  | 'pen'
  | 'brush'
  | 'highlighter'
  | 'fill'
  | 'eraser'
  | 'stroke_eraser'
  | 'line'
  | 'arrow'
  | 'rect'
  | 'circle';

export type WhiteboardBackground =
  | 'dark'
  | 'light'
  | 'grid'
  | 'lined'
  | 'dots'
  | 'venn'
  | 'tchart'
  | 'kwl'
  | 'swot'
  | 'fishbone'
  | 'empathy'
  | 'exit_ticket'
  | 'circle_map'
  | 'bubble_map'
  | 'double_bubble'
  | 'tree_map'
  | 'brace_map'
  | 'flow_map'
  | 'multi_flow'
  | 'bridge_map'
  | 'six_hats'
  | 'pmi'
  | 'frayer'
  | 'story_map';

export interface WhiteboardStroke {
  id: string;
  tool: WhiteboardTool;
  color: string;
  width: number;
  points: Array<[number, number]>;
  widths?: number[];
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

export type CanvasItemType =
  | 'image'
  | 'pdf_slide'
  | 'youtube'
  | 'embed'
  | 'browser'
  | 'note'
  | 'sticky'
  | 'element'
  | 'text'
  | 'timer'
  | 'sound'
  | 'randomizer'
  | 'poll'
  | 'comment_wall'
  | 'buzzer'
  | 'dice'
  | 'qr'
  | 'table'
  | 'geometry'
  | 'calculator'
  | 'formula'
  | 'facecam'
  | 'drawing';

export type StemElementId =
  | 'coord_xy'
  | 'number_line'
  | 'triangle_right'
  | 'circle_geometry'
  | 'fraction_bar'
  | 'protractor_angle'
  | 'grid_area'
  | 'bar_chart_mini'
  | 'beaker_lab'
  | 'microscope'
  | 'periodic_mini'
  | 'circuit_basic'
  | 'cell_diagram'
  | 'thermometer'
  | 'flowchart_decision'
  | 'flowchart_process'
  | 'flowchart_start_end'
  | 'flowchart_io'
  | 'flowchart_loop'
  | 'thinking_circle_map'
  | 'thinking_bubble_map'
  | 'thinking_double_bubble'
  | 'thinking_tree_map'
  | 'thinking_brace_map'
  | 'thinking_flow_map'
  | 'thinking_multi_flow'
  | 'thinking_bridge_map'
  | 'thinking_six_hats'
  | 'thinking_pmi'
  | 'frayer_vocab'
  | 'story_arc'
  | 'hamburger_paragraph'
  | 'word_web'
  | 'timeline_history'
  | 'pyramid_hierarchy'
  | 'color_wheel'
  | 'music_staff'
  | 'food_pyramid'
  | 'pdca_cycle'
  | 'stamp_excellent'
  | 'stamp_checked'
  | 'stamp_star'
  | 'stamp_try_again'
  | 'shape_pentagon'
  | 'shape_hexagon'
  | 'shape_star'
  | 'shape_cube'
  | 'shape_cylinder'
  | 'shape_cone'
  | 'shape_sphere'
  | 'shape_callout'
  | 'shape_double_arrow'
  | 'sticker_trophy'
  | 'sticker_medal'
  | 'sticker_clap'
  | 'sticker_lightbulb'
  | 'sticker_rocket'
  | 'sticker_heart'
  | 'sticker_fire'
  | 'sticker_100';

export interface StemElementData {
  elementId: StemElementId;
  label?: string;
  accentColor?: string;
  yesLabel?: string;
  noLabel?: string;
  /** Editable text slots inside Thinking School / Graphic Organizer widgets */
  slots?: Record<string, string>;
}

export type ConnectorStyle = 'solid' | 'dashed';
export type ConnectorArrow = 'end' | 'both' | 'none';

export interface CanvasConnector {
  id: string;
  fromId: string;
  toId: string;
  color: string;
  style: ConnectorStyle;
  arrow: ConnectorArrow;
  label?: string;
}

export type CoBoardMode = 'view_only' | 'all' | 'selected';

export interface CoBoardConfig {
  mode: CoBoardMode;
  frozen: boolean;
  allowedHashes: string[];
  grantedAt: number;
}

export interface PresentationFrame {
  id: string;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  order: number;
}

export interface BoardCameraState {
  zoom: number;
  panX: number;
  panY: number;
  syncToStage?: boolean;
}

export type RandomizerMode = 'students' | 'options' | 'roles';

export interface PollOption {
  id: string;
  label: string;
}

export interface ApprovedCommentItem {
  id: string;
  no: string;
  nickname: string;
  text: string;
  ts: number;
  pinned?: boolean;
}

export interface BuzzerWinnerItem {
  no: string;
  nickname: string;
  ts: number;
}

export interface RandomizerData {
  mode: RandomizerMode;
  customOptions: string[];
  customRoles?: string[];
  selectedText: string | null;
  selectedSubtext?: string;
  spinNonce: number;
  remainingCount: number;
  totalCount: number;
  ttsEnabled: boolean;
}

export interface PollData {
  question: string;
  options: PollOption[];
  counts: Record<string, number>;
  total: number;
  showResults: boolean;
  correctOptionId?: string | null;
  resetNonce: number;
}

export interface CommentWallData {
  prompt: string;
  autoApprove: boolean;
  displayMode?: 'wall' | 'popup';
  comments: ApprovedCommentItem[];
  resetNonce: number;
}

export interface BuzzerData {
  prompt: string;
  isOpen: boolean;
  winners: BuzzerWinnerItem[];
  resetNonce: number;
}

export interface DiceData {
  count: 1 | 2 | 3;
  values: number[];
  rollNonce: number;
}

export interface NoteData {
  title: string;
  text: string;
  answerPreview?: string;
  isRevealed?: boolean;
  color: 'amber' | 'cyan' | 'emerald' | 'rose' | 'slate';
}

export interface QrWidgetData {
  title: string;
}

export type TextFontFamily =
  | 'sans'
  | 'display'
  | 'serif'
  | 'mono'
  | 'mali'
  | 'charm'
  | 'chakra'
  | 'caveat';
export type TextAlign = 'left' | 'center' | 'right';
export type TextBgStyle = 'none' | 'dark' | 'light' | 'tinted';

export interface TextBoxData {
  text: string;
  fontSize: number;
  fontFamily: TextFontFamily;
  color: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  align: TextAlign;
  bgStyle: TextBgStyle;
}

export type WebBrowserViewMode = 'scroll_sync' | 'interactive_app';

export interface WebBrowserData {
  url: string;
  title: string;
  history: string[];
  historyIndex: number;
  reloadNonce?: number;
  viewMode?: WebBrowserViewMode;
  scrollY?: number;
  pageHeight?: number;
}

export type StickyNoteColor = 'yellow' | 'pink' | 'mint' | 'sky' | 'lavender';

export interface StickyNoteData {
  text: string;
  color: StickyNoteColor;
  authorLabel?: string;
  votes: number;
  teacherVotes?: number;
  sourceSubmissionKey?: string;
}

export interface BrainstormPageConfig {
  allowStudentStickies: boolean;
  votingOpen: boolean;
  maxVotesPerStudent: number;
  voteResetNonce: number;
  submitResetNonce: number;
}

export interface TableData {
  rows: string[][];
  headerColor?: string;
}

export interface GeometryToolData {
  tool: 'ruler' | 'protractor' | 'compass' | 'set_square_45' | 'set_square_30';
  angleDeg: number;
  radius?: number;
}

export interface CalculatorData {
  expr: string;
  result: string;
  mode?: 'basic' | 'sci';
  angleUnit?: 'DEG' | 'RAD';
}

export interface FormulaData {
  formula: string;
  title?: string;
  color?: string;
}

export type FaceCamBorderColor = 'cyan' | 'emerald' | 'amber' | 'rose' | 'white' | 'none';

export interface FaceCamData {
  shape: 'circle' | 'rounded';
  mirrored: boolean;
  facingMode?: 'user' | 'environment';
  deviceId?: string;
  resolution?: 'sd' | 'hd';
  brightness?: number;
  contrast?: number;
  zoom?: number;
  borderColor?: FaceCamBorderColor;
  label?: string;
}

export interface DrawingData {
  strokes: WhiteboardStroke[];
}

export type CanvasItemData =
  | ({ kind: 'image' | 'pdf_slide' | 'youtube' | 'embed' } & MediaPayload)
  | { kind: 'browser'; data: WebBrowserData }
  | { kind: 'note'; data: NoteData }
  | { kind: 'sticky'; data: StickyNoteData }
  | { kind: 'element'; data: StemElementData }
  | { kind: 'text'; data: TextBoxData }
  | { kind: 'timer'; data: TimerPayload }
  | { kind: 'sound'; data: SoundMeterPayload }
  | { kind: 'randomizer'; data: RandomizerData }
  | { kind: 'poll'; data: PollData }
  | { kind: 'comment_wall'; data: CommentWallData }
  | { kind: 'buzzer'; data: BuzzerData }
  | { kind: 'dice'; data: DiceData }
  | { kind: 'qr'; data: QrWidgetData }
  | { kind: 'table'; data: TableData }
  | { kind: 'geometry'; data: GeometryToolData }
  | { kind: 'calculator'; data: CalculatorData }
  | { kind: 'formula'; data: FormulaData }
  | { kind: 'facecam'; data: FaceCamData }
  | { kind: 'drawing'; data: DrawingData };

export interface CanvasItem {
  id: string;
  type: CanvasItemType;
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
  zoom?: number;
  panX?: number;
  panY?: number;
  locked?: boolean;
  data: CanvasItemData;
}

export interface SpotlightState {
  enabled: boolean;
  shape: 'circle' | 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ScreenShadeState {
  enabled: boolean;
  heightRatio: number;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
}

export interface LaserPointerState {
  x: number;
  y: number;
  active: boolean;
  ts: number;
}

export interface SharedResourcePush {
  title: string;
  url: string;
  pushedAt: number;
}

export type BoardBgFit = 'cover' | 'contain';

export interface CanvasPage {
  id: string;
  title: string;
  background: WhiteboardBackground;
  backgroundColor?: string;
  backgroundImage?: string;
  backgroundFit?: BoardBgFit;
  items: CanvasItem[];
  strokes: WhiteboardStroke[];
  connectors?: CanvasConnector[];
  frames?: PresentationFrame[];
  activeFrameId?: string | null;
  camera?: BoardCameraState;
  shade: ScreenShadeState;
  spotlight?: SpotlightState;
  brainstorm?: BrainstormPageConfig;
}

export interface StudentPresenterRef {
  presenterHash: string;
  no: string;
  nickname: string;
  canDraw: boolean;
  grantedAt: number;
}

export type PresenterCommand =
  | { kind: 'page'; delta: -1 | 1; nonce: number }
  | { kind: 'slide'; itemId: string; delta: -1 | 1; nonce: number }
  | { kind: 'stroke'; stroke: WhiteboardStroke; nonce: number }
  | { kind: 'undo_stroke'; nonce: number }
  | { kind: 'laser'; x: number; y: number; active: boolean; nonce: number }
  | { kind: 'dice'; itemId: string; nonce: number }
  | { kind: 'yt'; itemId: string; action: 'play' | 'pause'; nonce: number };

export type LessonFlowPhaseId = 'warm_up' | 'teach' | 'practice' | 'wrap_up';

export interface LessonFlowState {
  activePhase: LessonFlowPhaseId;
  phaseStartedAtMs: number;
  durationsSec: Record<LessonFlowPhaseId, number>;
}

export interface ExitTicketConfig {
  active: boolean;
  title: string;
  question: string;
  options: string[];
  /**
   * Security rule: MUST be stripped by sanitizeStageForPublic unless isRevealed === true.
   */
  correctIndex?: number;
  isRevealed: boolean;
  nonce: number;
}

export interface CanvasBoardPayload {
  pages: CanvasPage[];
  activePageIndex: number;
  laser?: LaserPointerState;
  sharedResource?: SharedResourcePush | null;
  presenter?: StudentPresenterRef | null;
  coBoard?: CoBoardConfig;
  allowStudentTakeaway?: boolean;
  lessonFlow?: LessonFlowState;
  exitTicket?: ExitTicketConfig;
}

export interface TeacherSettings {
  ttsEnabled: boolean;
  defaultSoundDb: number;
  autoApproveComments: boolean;
  notifyTraffic: boolean;
  notifyHand: boolean;
  notifyAttendance: boolean;
  notifyComments: boolean;
  notifyBuzzer: boolean;
  soundEffectsEnabled: boolean;
}

export type StagePayload =
  | { kind: 'welcome'; data: WelcomePayload }
  | { kind: 'timer'; data: TimerPayload }
  | { kind: 'picker'; data: NamePickerPayload }
  | { kind: 'sound'; data: SoundMeterPayload }
  | { kind: 'prompt'; data: PromptPayload }
  | { kind: 'media'; data: MediaPayload }
  | { kind: 'whiteboard'; data: WhiteboardPayload }
  | { kind: 'canvas'; data: CanvasBoardPayload };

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
  /** Ephemeral ECDSA P-256 public JWK written ONLY by the session owner (Postgres RLS) for signed live Broadcast frames. */
  teacherPubKey?: Record<string, unknown>;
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
  scores?: Record<string, number>;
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
