import type {
  AttendanceDoc,
  PresenceDoc,
  PrivateTeacherDoc,
  PublicAttendanceSummary,
  ResponseDoc,
  SessionDoc,
  StageState,
  TrafficLightStats,
  TrafficLightVote,
} from '../../types';

export type UnsubscribeFn = () => void;

export type SyncMode = 'supabase' | 'lan' | 'firebase' | 'local';

export interface CreateSessionInput {
  pin: string;
  title: string;
  cid?: string;
  durationHours?: number;
}

/**
 * Teacher Controller Client — full control over owned session & private/{tid}.
 */
export interface ControllerSyncClient {
  readonly mode: SyncMode;
  getTeacherId(): Promise<string>;
  createOrResumeSession(input: CreateSessionInput): Promise<SessionDoc>;
  getSession(pin: string): Promise<SessionDoc | null>;
  updateStage(pin: string, stage: StageState): Promise<void>;
  setBlackout(pin: string, isBlackout: boolean, blackoutMessage?: string): Promise<void>;
  setReveal(pin: string, isRevealed: boolean, revealedAnswerPreview?: string): Promise<void>;
  setLocked(pin: string, isLocked: boolean): Promise<void>;
  endSession(pin: string): Promise<void>;
  savePrivateData(
    pin: string,
    tid: string,
    patch: Partial<Pick<PrivateTeacherDoc, 'notes' | 'answerKey' | 'aiSummary' | 'scores'>>,
  ): Promise<void>;
  subscribeSession(pin: string, onChange: (session: SessionDoc | null) => void): UnsubscribeFn;
  subscribePrivateData(
    pin: string,
    tid: string,
    onChange: (priv: PrivateTeacherDoc | null) => void,
  ): UnsubscribeFn;
  subscribeAttendance(pin: string, onChange: (rows: AttendanceDoc[]) => void): UnsubscribeFn;
  subscribePresence(pin: string, onChange: (rows: PresenceDoc[]) => void): UnsubscribeFn;
  subscribeTrafficLight(
    pin: string,
    resetNonce: number,
    onChange: (stats: TrafficLightStats) => void,
  ): UnsubscribeFn;
  subscribeActivityResponses(pin: string, onChange: (rows: ResponseDoc[]) => void): UnsubscribeFn;
  clearActivityResponses(pin: string, actId: string, sid?: string): Promise<void>;
  resetTrafficLight(pin: string, nextNonce: number): Promise<void>;
  sendHeartbeat(pin: string, deviceId: string): Promise<void>;
}

/**
 * Stage Display Client — STRICTLY READ-ONLY on session & public attendance count.
 * Never exposes `private/{tid}`, speaker notes, answer keys, or student Traffic Light choices.
 */
export interface StageSyncClient {
  readonly mode: SyncMode;
  closeConnection?: () => void;
  getSession(pin: string): Promise<SessionDoc | null>;
  subscribeSession(pin: string, onChange: (session: SessionDoc | null) => void): UnsubscribeFn;
  subscribeAttendanceSummary(
    pin: string,
    onChange: (summary: PublicAttendanceSummary) => void,
  ): UnsubscribeFn;
  sendStageHeartbeat(pin: string, deviceId: string): Promise<void>;
}

/**
 * Student Mobile Client — Anonymous join (nickname/no. only), Read-Only session view,
 * and Traffic Light submission gated by `isLocked === false`.
 */
export interface StudentSyncClient {
  readonly mode: SyncMode;
  joinSession(
    pin: string,
    profile: { sid: string; no: string; nickname: string },
  ): Promise<{ session: SessionDoc; attendance: AttendanceDoc }>;
  subscribeSession(pin: string, onChange: (session: SessionDoc | null) => void): UnsubscribeFn;
  submitTrafficLight(
    pin: string,
    sid: string,
    vote: TrafficLightVote,
    resetNonce: number,
  ): Promise<void>;
  submitActivityResponse(
    pin: string,
    actId: string,
    sid: string,
    answer: string,
    resetNonce?: number,
  ): Promise<void>;
  clearActivityResponse(pin: string, actId: string, sid: string): Promise<void>;
  sendStudentHeartbeat(pin: string, sid: string): Promise<void>;
}
