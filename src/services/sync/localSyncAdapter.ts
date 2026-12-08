import { sanitizeStageForPublic } from '../../lib/canvasHelpers';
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
  TrafficLightVoter,
} from '../../types';
import type {
  ControllerSyncClient,
  CreateSessionInput,
  StageSyncClient,
  StudentSyncClient,
  UnsubscribeFn,
} from './types';

const CHANNEL_NAME = 'gorclass_sync_v1';
const SESSION_PREFIX = 'gorclass_session_v1_';
const PRIVATE_PREFIX = 'gorclass_private_v1_';
const ATTENDANCE_PREFIX = 'gorclass_attendance_v1_';
const PRESENCE_PREFIX = 'gorclass_presence_v1_';
const TRAFFIC_PREFIX = 'gorclass_traffic_v1_';
const RESPONSES_PREFIX = 'gorclass_responses_v1_';
const TEACHER_ID_KEY = 'gorclass_local_teacher_id_v1';

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key(index: number): string | null;
  readonly length: number;
}

const memoryStore = new Map<string, string>();
const fallbackStorage: StorageLike = {
  getItem: (k) => memoryStore.get(k) ?? null,
  setItem: (k, v) => {
    memoryStore.set(k, v);
  },
  removeItem: (k) => {
    memoryStore.delete(k);
  },
  key: (i) => Array.from(memoryStore.keys())[i] ?? null,
  get length() {
    return memoryStore.size;
  },
};

function getStore(): StorageLike {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return fallbackStorage;
}

type SyncEventMessage = {
  type: 'session' | 'private' | 'attendance' | 'presence' | 'traffic' | 'responses';
  pin: string;
};

const inProcessListeners = new Set<(msg: SyncEventMessage) => void>();

let broadcastChannel: BroadcastChannel | null = null;
function getChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  if (!broadcastChannel) {
    broadcastChannel = new BroadcastChannel(CHANNEL_NAME);
  }
  return broadcastChannel;
}

function emitSyncEvent(msg: SyncEventMessage): void {
  for (const listener of inProcessListeners) {
    listener(msg);
  }
  const ch = getChannel();
  if (ch) {
    ch.postMessage(msg);
  }
}

function subscribeChannel(
  handler: (msg: SyncEventMessage) => void,
  watchedPrefixes: string[],
): UnsubscribeFn {
  inProcessListeners.add(handler);
  const ch = getChannel();
  const onChannelMsg = (ev: MessageEvent<SyncEventMessage>) => {
    if (ev.data) handler(ev.data);
  };
  ch?.addEventListener('message', onChannelMsg);

  const onStorage = (ev: StorageEvent) => {
    if (!ev.key) return;
    if (watchedPrefixes.some((p) => ev.key!.startsWith(p))) {
      const pin = ev.key.split('_').pop() ?? '';
      const type: SyncEventMessage['type'] = ev.key.startsWith(SESSION_PREFIX)
        ? 'session'
        : ev.key.startsWith(ATTENDANCE_PREFIX)
          ? 'attendance'
        : ev.key.startsWith(PRESENCE_PREFIX)
          ? 'presence'
          : ev.key.startsWith(TRAFFIC_PREFIX)
            ? 'traffic'
            : ev.key.startsWith(RESPONSES_PREFIX)
              ? 'responses'
              : 'private';
      handler({ type, pin });
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }

  return () => {
    inProcessListeners.delete(handler);
    ch?.removeEventListener('message', onChannelMsg);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

function readJson<T>(key: string): T | null {
  try {
    const raw = getStore().getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  getStore().setItem(key, JSON.stringify(value));
}

export function purgeExpiredLocalSessions(nowMs = Date.now()): void {
  const store = getStore();
  const expiredPins: string[] = [];
  for (let i = 0; i < store.length; i += 1) {
    const k = store.key(i);
    if (k && k.startsWith(SESSION_PREFIX)) {
      const session = readJson<SessionDoc>(k);
      if (session && session.expiresAt <= nowMs) {
        expiredPins.push(session.pin);
      }
    }
  }
  for (const pin of expiredPins) {
    store.removeItem(`${SESSION_PREFIX}${pin}`);
    store.removeItem(`${ATTENDANCE_PREFIX}${pin}`);
    store.removeItem(`${PRESENCE_PREFIX}${pin}`);
    store.removeItem(`${TRAFFIC_PREFIX}${pin}`);
    store.removeItem(`${RESPONSES_PREFIX}${pin}`);
    for (let i = store.length - 1; i >= 0; i -= 1) {
      const k = store.key(i);
      if (k && k.startsWith(`${PRIVATE_PREFIX}${pin}_`)) {
        store.removeItem(k);
      }
    }
  }
}

export function clearLocalSyncMemoryForTests(): void {
  memoryStore.clear();
  inProcessListeners.clear();
}

function defaultStageState(nowMs = Date.now()): StageState {
  return {
    widget: 'welcome',
    payload: {
      kind: 'welcome',
      data: {
        title: 'ยินดีต้อนรับสู่ห้องเรียน',
        subtitle: 'สแกน QR Code หรือกรอกรหัส PIN 4 หลักเพื่อเช็กชื่อและร่วมกิจกรรม',
      },
    },
    isBlackout: false,
    blackoutMessage: 'วางปากกา มองครู',
    isRevealed: false,
    trafficResetNonce: 0,
    updatedAt: nowMs,
  };
}

function getOrCreateLocalTeacherId(): string {
  const store = getStore();
  const existing = store.getItem(TEACHER_ID_KEY);
  if (existing) return existing;
  const generated = `teacher-local-${Math.random().toString(36).slice(2, 10)}`;
  store.setItem(TEACHER_ID_KEY, generated);
  return generated;
}

function computeTrafficStats(
  records: Record<string, ResponseDoc>,
  resetNonce: number,
): TrafficLightStats {
  let green = 0;
  let yellow = 0;
  let red = 0;
  const voters: TrafficLightVoter[] = [];
  for (const doc of Object.values(records)) {
    if ((doc.resetNonce ?? 0) !== resetNonce) continue;
    if (doc.answer === 'green' || doc.answer === 'yellow' || doc.answer === 'red') {
      if (doc.answer === 'green') green += 1;
      else if (doc.answer === 'yellow') yellow += 1;
      else red += 1;
      voters.push({ sid: doc.sid, vote: doc.answer, ts: doc.ts });
    }
  }
  voters.sort((a, b) => b.ts - a.ts);
  return {
    green,
    yellow,
    red,
    total: green + yellow + red,
    resetNonce,
    voters,
  };
}

function readValidSession(pin: string): SessionDoc | null {
  purgeExpiredLocalSessions();
  return readJson<SessionDoc>(`${SESSION_PREFIX}${pin}`);
}

const MINI_BOARD_DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i;
const MAX_MINI_BOARD_LENGTH = 45_000;

function normalizeActivityId(actId: string): string {
  const clean = actId.trim().slice(0, 64);
  if (!clean) {
    throw new Error('Invalid activity ID');
  }
  return clean;
}

function normalizeStudentId(sid: string): string {
  const clean = sid.trim().slice(0, 64);
  if (!clean) {
    throw new Error('Invalid student ID');
  }
  return clean;
}

function normalizeActivityAnswer(cleanActId: string, answer: string): string {
  if (cleanActId === 'mini_board') {
    const trimmed = answer.trim();
    if (!trimmed || trimmed.length > MAX_MINI_BOARD_LENGTH || !MINI_BOARD_DATA_URL_RE.test(trimmed)) {
      throw new Error('รูปภาพ Mini Board ไม่ถูกต้องหรือมีขนาดใหญ่เกินกำหนด');
    }
    return trimmed;
  }
  return answer.slice(0, 500);
}

export function createLocalControllerSync(): ControllerSyncClient {
  return {
    mode: 'local',

    async getTeacherId(): Promise<string> {
      return getOrCreateLocalTeacherId();
    },

    async createOrResumeSession(input: CreateSessionInput): Promise<SessionDoc> {
      purgeExpiredLocalSessions();
      const tid = getOrCreateLocalTeacherId();
      const existing = readJson<SessionDoc>(`${SESSION_PREFIX}${input.pin}`);
      if (existing && existing.tid === tid && existing.status === 'active') {
        return existing;
      }

      const now = Date.now();
      const durationMs = (input.durationHours ?? 4) * 60 * 60 * 1000;
      const session: SessionDoc = {
        pin: input.pin,
        cid: input.cid ?? 'default-class',
        tid,
        title: input.title,
        status: 'active',
        isLocked: false,
        createdAt: now,
        expiresAt: now + durationMs,
        stage: defaultStageState(now),
      };
      writeJson(`${SESSION_PREFIX}${input.pin}`, session);

      const privKey = `${PRIVATE_PREFIX}${input.pin}_${tid}`;
      if (!readJson<PrivateTeacherDoc>(privKey)) {
        const priv: PrivateTeacherDoc = {
          tid,
          notes: '',
          answerKey: '',
          aiSummary: '',
          trafficLightStats: { green: 0, yellow: 0, red: 0, total: 0, resetNonce: 0 },
          handQueue: [],
          updatedAt: now,
        };
        writeJson(privKey, priv);
      }

      emitSyncEvent({ type: 'session', pin: input.pin });
      return session;
    },

    async getSession(pin: string): Promise<SessionDoc | null> {
      return readValidSession(pin);
    },

    async updateStage(pin: string, stage: StageState): Promise<void> {
      const session = readValidSession(pin);
      if (!session) return;
      session.stage = sanitizeStageForPublic(stage);
      writeJson(`${SESSION_PREFIX}${pin}`, session);
      emitSyncEvent({ type: 'session', pin });
    },

    async setBlackout(pin: string, isBlackout: boolean, blackoutMessage?: string): Promise<void> {
      const session = readValidSession(pin);
      if (!session) return;
      session.stage = {
        ...session.stage,
        isBlackout,
        blackoutMessage: blackoutMessage ?? session.stage.blackoutMessage ?? 'วางปากกา มองครู',
        updatedAt: Date.now(),
      };
      writeJson(`${SESSION_PREFIX}${pin}`, session);
      emitSyncEvent({ type: 'session', pin });
    },

    async setReveal(pin: string, isRevealed: boolean, revealedAnswerPreview?: string): Promise<void> {
      const session = readValidSession(pin);
      if (!session) return;
      let nextPayload = session.stage.payload;
      if (nextPayload.kind === 'prompt') {
        nextPayload = {
          kind: 'prompt',
          data: {
            title: nextPayload.data.title,
            question: nextPayload.data.question,
            ...(isRevealed && revealedAnswerPreview ? { answerPreview: revealedAnswerPreview } : {}),
          },
        };
      }
      session.stage = {
        ...session.stage,
        isRevealed,
        payload: nextPayload,
        updatedAt: Date.now(),
      };
      writeJson(`${SESSION_PREFIX}${pin}`, session);
      emitSyncEvent({ type: 'session', pin });
    },

    async setLocked(pin: string, isLocked: boolean): Promise<void> {
      const session = readValidSession(pin);
      if (!session) return;
      session.isLocked = isLocked;
      writeJson(`${SESSION_PREFIX}${pin}`, session);
      emitSyncEvent({ type: 'session', pin });
    },

    async endSession(pin: string): Promise<void> {
      const session = readValidSession(pin);
      if (!session) return;
      session.status = 'ended';
      writeJson(`${SESSION_PREFIX}${pin}`, session);
      emitSyncEvent({ type: 'session', pin });
    },

    async savePrivateData(pin, tid, patch): Promise<void> {
      const privKey = `${PRIVATE_PREFIX}${pin}_${tid}`;
      const existing = readJson<PrivateTeacherDoc>(privKey) ?? {
        tid,
        notes: '',
        answerKey: '',
        aiSummary: '',
        trafficLightStats: { green: 0, yellow: 0, red: 0, total: 0, resetNonce: 0 },
        handQueue: [],
        updatedAt: Date.now(),
      };
      const updated: PrivateTeacherDoc = {
        ...existing,
        ...patch,
        updatedAt: Date.now(),
      };
      writeJson(privKey, updated);
      emitSyncEvent({ type: 'private', pin });
    },

    subscribeSession(pin: string, onChange: (session: SessionDoc | null) => void): UnsubscribeFn {
      onChange(readValidSession(pin));
      return subscribeChannel(
        (msg) => {
          if (msg.type === 'session' && msg.pin === pin) {
            onChange(readValidSession(pin));
          }
        },
        [SESSION_PREFIX],
      );
    },

    subscribePrivateData(pin, tid, onChange): UnsubscribeFn {
      const privKey = `${PRIVATE_PREFIX}${pin}_${tid}`;
      onChange(readJson<PrivateTeacherDoc>(privKey));
      return subscribeChannel(
        (msg) => {
          if (msg.type === 'private' && msg.pin === pin) {
            onChange(readJson<PrivateTeacherDoc>(privKey));
          }
        },
        [PRIVATE_PREFIX],
      );
    },

    subscribeAttendance(pin: string, onChange: (rows: AttendanceDoc[]) => void): UnsubscribeFn {
      const readRows = () => {
        const map = readJson<Record<string, AttendanceDoc>>(`${ATTENDANCE_PREFIX}${pin}`) ?? {};
        return Object.values(map).sort((a, b) => a.joinedAt - b.joinedAt);
      };
      onChange(readRows());
      return subscribeChannel(
        (msg) => {
          if (msg.type === 'attendance' && msg.pin === pin) {
            onChange(readRows());
          }
        },
        [ATTENDANCE_PREFIX],
      );
    },

    subscribePresence(pin: string, onChange: (rows: PresenceDoc[]) => void): UnsubscribeFn {
      const readRows = () => {
        const map = readJson<Record<string, PresenceDoc>>(`${PRESENCE_PREFIX}${pin}`) ?? {};
        return Object.values(map);
      };
      onChange(readRows());
      return subscribeChannel(
        (msg) => {
          if (msg.type === 'presence' && msg.pin === pin) {
            onChange(readRows());
          }
        },
        [PRESENCE_PREFIX],
      );
    },

    subscribeTrafficLight(pin, resetNonce, onChange): UnsubscribeFn {
      const readStats = () => {
        const map = readJson<Record<string, ResponseDoc>>(`${TRAFFIC_PREFIX}${pin}`) ?? {};
        return computeTrafficStats(map, resetNonce);
      };
      onChange(readStats());
      return subscribeChannel(
        (msg) => {
          if (msg.type === 'traffic' && msg.pin === pin) {
            onChange(readStats());
          }
        },
        [TRAFFIC_PREFIX],
      );
    },

    subscribeActivityResponses(pin: string, onChange: (rows: ResponseDoc[]) => void): UnsubscribeFn {
      const readRows = () => {
        const map = readJson<Record<string, ResponseDoc>>(`${RESPONSES_PREFIX}${pin}`) ?? {};
        return Object.values(map).sort((a, b) => a.ts - b.ts);
      };
      onChange(readRows());
      return subscribeChannel(
        (msg) => {
          if (msg.type === 'responses' && msg.pin === pin) {
            onChange(readRows());
          }
        },
        [RESPONSES_PREFIX],
      );
    },

    async clearActivityResponses(pin: string, actId: string, sid?: string): Promise<void> {
      const cleanActId = normalizeActivityId(actId);
      const cleanSid = sid !== undefined ? normalizeStudentId(sid) : undefined;
      const key = `${RESPONSES_PREFIX}${pin}`;
      const map = readJson<Record<string, ResponseDoc>>(key) ?? {};
      for (const k of Object.keys(map)) {
        const item = map[k];
        if (item.actId === cleanActId && (!cleanSid || item.sid === cleanSid)) {
          delete map[k];
        }
      }
      writeJson(key, map);
      emitSyncEvent({ type: 'responses', pin });
    },

    async resetTrafficLight(pin: string, nextNonce: number): Promise<void> {
      const session = readValidSession(pin);
      if (!session) return;
      session.stage = {
        ...session.stage,
        trafficResetNonce: nextNonce,
        updatedAt: Date.now(),
      };
      writeJson(`${SESSION_PREFIX}${pin}`, session);
      writeJson(`${TRAFFIC_PREFIX}${pin}`, {});
      emitSyncEvent({ type: 'session', pin });
      emitSyncEvent({ type: 'traffic', pin });
    },

    async sendHeartbeat(pin: string, deviceId: string): Promise<void> {
      const key = `${PRESENCE_PREFIX}${pin}`;
      const map = readJson<Record<string, PresenceDoc>>(key) ?? {};
      map[deviceId] = { deviceId, role: 'teacher', lastSeen: Date.now() };
      writeJson(key, map);
      emitSyncEvent({ type: 'presence', pin });
    },
  };
}

/**
 * Stage Display Client — STRICTLY READ-ONLY.
 * Notice: ZERO references to PRIVATE_PREFIX or TRAFFIC_PREFIX.
 */
export function createLocalStageSync(): StageSyncClient {
  return {
    mode: 'local',

    async getSession(pin: string): Promise<SessionDoc | null> {
      return readValidSession(pin);
    },

    subscribeSession(pin: string, onChange: (session: SessionDoc | null) => void): UnsubscribeFn {
      onChange(readValidSession(pin));
      return subscribeChannel(
        (msg) => {
          if (msg.type === 'session' && msg.pin === pin) {
            onChange(readValidSession(pin));
          }
        },
        [SESSION_PREFIX],
      );
    },

    subscribeAttendanceSummary(
      pin: string,
      onChange: (summary: PublicAttendanceSummary) => void,
    ): UnsubscribeFn {
      const readSummary = (): PublicAttendanceSummary => {
        const map = readJson<Record<string, AttendanceDoc>>(`${ATTENDANCE_PREFIX}${pin}`) ?? {};
        const rows = Object.values(map).sort((a, b) => b.joinedAt - a.joinedAt);
        return {
          count: rows.length,
          recentNicknames: rows.slice(0, 8).map((r) => ({
            no: r.no,
            nickname: r.nickname,
            joinedAt: r.joinedAt,
          })),
        };
      };
      onChange(readSummary());
      return subscribeChannel(
        (msg) => {
          if (msg.type === 'attendance' && msg.pin === pin) {
            onChange(readSummary());
          }
        },
        [ATTENDANCE_PREFIX],
      );
    },

    async sendStageHeartbeat(pin: string, deviceId: string): Promise<void> {
      const key = `${PRESENCE_PREFIX}${pin}`;
      const map = readJson<Record<string, PresenceDoc>>(key) ?? {};
      map[deviceId] = { deviceId, role: 'stage', lastSeen: Date.now() };
      writeJson(key, map);
      emitSyncEvent({ type: 'presence', pin });
    },
  };
}

/**
 * Student Mobile Client — Anonymous join + Traffic Light submit gated by `isLocked`.
 * Notice: ZERO access to PRIVATE_PREFIX or other students' data.
 */
export function createLocalStudentSync(): StudentSyncClient {
  return {
    mode: 'local',

    async joinSession(
      pin: string,
      profile: { sid: string; no: string; nickname: string },
    ): Promise<{ session: SessionDoc; attendance: AttendanceDoc }> {
      const session = readValidSession(pin);
      if (!session || session.status !== 'active') {
        throw new Error('ไม่พบรหัสห้องเรียนนี้ หรือครูจบคาบเรียนแล้ว');
      }

      const cleanNo = profile.no.trim().slice(0, 10);
      const cleanNick = profile.nickname.trim().slice(0, 40);
      if (!cleanNo || !cleanNick) {
        throw new Error('กรุณากรอกเลขที่และชื่อเล่นให้ครบถ้วน');
      }

      const key = `${ATTENDANCE_PREFIX}${pin}`;
      const map = readJson<Record<string, AttendanceDoc>>(key) ?? {};
      const existing = map[profile.sid];
      const attendance: AttendanceDoc = {
        sid: profile.sid,
        no: cleanNo,
        nickname: cleanNick,
        joinedAt: existing?.joinedAt ?? Date.now(),
        status: existing?.status ?? 'present',
      };
      map[profile.sid] = attendance;
      writeJson(key, map);
      emitSyncEvent({ type: 'attendance', pin });

      return { session, attendance };
    },

    subscribeSession(pin: string, onChange: (session: SessionDoc | null) => void): UnsubscribeFn {
      onChange(readValidSession(pin));
      return subscribeChannel(
        (msg) => {
          if (msg.type === 'session' && msg.pin === pin) {
            onChange(readValidSession(pin));
          }
        },
        [SESSION_PREFIX],
      );
    },

    async submitTrafficLight(
      pin: string,
      sid: string,
      vote: TrafficLightVote,
      resetNonce: number,
    ): Promise<void> {
      const session = readValidSession(pin);
      if (!session || session.status !== 'active') {
        throw new Error('เซสชันหมดอายุแล้ว');
      }
      if (session.isLocked) {
        throw new Error('ครูกำลังล็อกคำตอบอยู่');
      }

      const key = `${TRAFFIC_PREFIX}${pin}`;
      const map = readJson<Record<string, ResponseDoc>>(key) ?? {};
      map[sid] = {
        sid,
        actId: 'traffic_light',
        answer: vote,
        isApproved: true,
        resetNonce,
        ts: Date.now(),
      };
      writeJson(key, map);
      emitSyncEvent({ type: 'traffic', pin });
    },

    async submitActivityResponse(
      pin: string,
      actId: string,
      sid: string,
      answer: string,
      resetNonce = 0,
    ): Promise<void> {
      const cleanActId = normalizeActivityId(actId);
      const cleanSid = normalizeStudentId(sid);
      const session = readValidSession(pin);
      if (!session || session.status !== 'active') {
        throw new Error('เซสชันหมดอายุแล้ว');
      }
      // Hand raise remains available even when poll/answers are locked
      if (session.isLocked && cleanActId !== 'hand_raise') {
        throw new Error('ครูกำลังล็อกคำตอบอยู่');
      }
      const cleanAnswer = normalizeActivityAnswer(cleanActId, answer);
      const key = `${RESPONSES_PREFIX}${pin}`;
      const map = readJson<Record<string, ResponseDoc>>(key) ?? {};
      map[`${cleanActId}:${cleanSid}`] = {
        sid: cleanSid,
        actId: cleanActId,
        answer: cleanAnswer,
        isApproved: true,
        resetNonce: Number.isInteger(resetNonce) ? resetNonce : 0,
        ts: Date.now(),
      };
      writeJson(key, map);
      emitSyncEvent({ type: 'responses', pin });
    },

    async clearActivityResponse(pin: string, actId: string, sid: string): Promise<void> {
      const cleanActId = normalizeActivityId(actId);
      const cleanSid = normalizeStudentId(sid);
      const session = readValidSession(pin);
      if (!session || session.status !== 'active') {
        throw new Error('เซสชันหมดอายุแล้ว');
      }
      if (session.isLocked && cleanActId !== 'hand_raise') {
        throw new Error('ครูกำลังล็อกคำตอบอยู่');
      }
      const key = `${RESPONSES_PREFIX}${pin}`;
      const map = readJson<Record<string, ResponseDoc>>(key) ?? {};
      delete map[`${cleanActId}:${cleanSid}`];
      writeJson(key, map);
      emitSyncEvent({ type: 'responses', pin });
    },

    async sendStudentHeartbeat(pin: string, sid: string): Promise<void> {
      const key = `${PRESENCE_PREFIX}${pin}`;
      const map = readJson<Record<string, PresenceDoc>>(key) ?? {};
      map[sid] = { deviceId: sid, role: 'student', lastSeen: Date.now() };
      writeJson(key, map);
      emitSyncEvent({ type: 'presence', pin });
    },
  };
}
