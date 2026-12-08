import type {
  AttendanceDoc,
  PresenceDoc,
  PublicAttendanceSummary,
  ResponseDoc,
  SessionDoc,
  StageState,
  TrafficLightVote,
} from '../../types';
import { sanitizeStageForPublic } from '../../lib/canvasHelpers';
import type {
  ControllerSyncClient,
  CreateSessionInput,
  StageSyncClient,
  StudentSyncClient,
  UnsubscribeFn,
} from './types';

const LAN_WS_URL_KEY = 'gorclass_lan_ws_url_v1';
const LAN_TEACHER_ID_KEY = 'gorclass_lan_teacher_id_v1';
const LAN_TOKEN_PREFIX = 'gorclass_lan_token_v1_';
const LAN_STUDENT_TOKEN_PREFIX = 'gorclass_lan_stu_token_v1_';

export function isValidWsUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    if (parsed.username || parsed.password) return false;
    return (parsed.protocol === 'ws:' || parsed.protocol === 'wss:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Normalizes teacher-entered LAN server addresses (e.g. `192.168.1.50`,
 * `192.168.1.50:4173`, `http://192.168.1.50:4173`, `ws://...`) into a safe
 * WebSocket URL ending at `/ws` by default. Rejects dangerous schemes and credentials.
 */
export function normalizeLanWsInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Reject any explicit dangerous/unsupported scheme even with numeric payload (e.g. javascript:123)
  if (/^(javascript|data|vbscript|file|blob|about|mailto|tel|ftp|ftps):/i.test(trimmed)) {
    return null;
  }
  // Reject any other explicit scheme besides ws/wss/http/https (preserve host:port like localhost:4173)
  if (/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed)) {
    if (!/^(ws|wss|http|https):\/\//i.test(trimmed)) return null;
  } else if (/^[a-zA-Z][a-zA-Z\d+\-.]*:(?!\d)/.test(trimmed)) {
    return null;
  }

  try {
    let parsed: URL;
    if (/^(ws|wss):\/\//i.test(trimmed)) {
      parsed = new URL(trimmed);
    } else if (/^(http|https):\/\//i.test(trimmed)) {
      parsed = new URL(trimmed);
      parsed.protocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    } else {
      parsed = new URL(`ws://${trimmed}`);
      if (!parsed.port) {
        parsed.port = '4173';
      }
    }

    if (parsed.username || parsed.password) return null;
    if (!parsed.pathname || parsed.pathname === '/') {
      parsed.pathname = '/ws';
    }

    const normalized = parsed.toString();
    return isValidWsUrl(normalized) ? normalized : null;
  } catch {
    return null;
  }
}

/**
 * Derives the HTTP/HTTPS origin (without path, query, hash, or credentials)
 * corresponding to a valid `ws://` or `wss://` LAN server URL.
 */
export function deriveLanHttpOrigin(wsUrl: string): string | null {
  if (!isValidWsUrl(wsUrl)) return null;
  try {
    const parsed = new URL(wsUrl.trim());
    if (parsed.username || parsed.password || !parsed.hostname) return null;
    const httpProto = parsed.protocol === 'wss:' ? 'https:' : 'http:';
    return `${httpProto}//${parsed.host}`;
  } catch {
    return null;
  }
}

/**
 * Returns true when an HTTPS page attempts to open an unencrypted non-loopback `ws://`
 * LAN WebSocket connection, which browsers block under Mixed Content rules.
 */
export function isMixedContentLanBlocked(wsUrl: string, pageProtocol?: string): boolean {
  const proto =
    pageProtocol ?? (typeof window !== 'undefined' ? window.location.protocol : 'http:');
  if (proto !== 'https:') return false;
  if (!isValidWsUrl(wsUrl)) return false;
  try {
    const parsed = new URL(wsUrl.trim());
    if (parsed.protocol !== 'ws:') return false;
    return (
      parsed.hostname !== 'localhost' &&
      parsed.hostname !== '127.0.0.1' &&
      parsed.hostname !== '[::1]'
    );
  } catch {
    return false;
  }
}

export function getLanWsUrl(): string {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location?.search ?? '');
    const paramWs = params.get('ws')?.trim();
    // Use ?ws= ephemerally for current tab only — never persist external URLs into localStorage
    if (paramWs && isValidWsUrl(paramWs)) {
      return paramWs;
    }
    try {
      const stored = window.localStorage?.getItem(LAN_WS_URL_KEY)?.trim();
      if (stored && isValidWsUrl(stored)) {
        return stored;
      }
    } catch {
      // Ignore storage access errors (e.g. restricted iframe / private mode)
    }
  }

  const envUrl = import.meta.env.VITE_LAN_WS_URL?.trim();
  if (envUrl && isValidWsUrl(envUrl)) {
    return envUrl;
  }

  if (
    typeof window !== 'undefined' &&
    window.location?.host &&
    (window.location.protocol === 'http:' || window.location.protocol === 'https:')
  ) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }
  return 'ws://127.0.0.1:4173/ws';
}

export function setLanWsUrl(url: string | null): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (!url || !url.trim()) {
      window.localStorage?.removeItem(LAN_WS_URL_KEY);
      return true;
    }
    if (isValidWsUrl(url)) {
      window.localStorage?.setItem(LAN_WS_URL_KEY, url.trim());
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isLanWsConfigured(): boolean {
  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage?.getItem(LAN_WS_URL_KEY)?.trim();
      if (stored && isValidWsUrl(stored)) return true;
    } catch {
      // Ignore storage access errors
    }
  }
  const envUrl = import.meta.env.VITE_LAN_WS_URL?.trim();
  return Boolean(envUrl && isValidWsUrl(envUrl));
}

export interface WebSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  addEventListener(type: 'open' | 'close' | 'error' | 'message', listener: (ev: any) => void): void;
  removeEventListener(type: 'open' | 'close' | 'error' | 'message', listener: (ev: any) => void): void;
}

export type WebSocketCtor = new (url: string) => WebSocketLike;

interface PendingReq {
  resolve: (data: any) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface SubRecord {
  pin: string;
  channel: string;
  authPayload?: Record<string, unknown>;
  handlers: Set<(data: any) => void>;
}

class LanWsConnection {
  private ws: WebSocketLike | null = null;
  private connectPromise: Promise<void> | null = null;
  private pending = new Map<string, PendingReq>();
  private subs = new Map<string, SubRecord>();
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private closedManually = false;

  constructor(
    private readonly url: string,
    private readonly WsImpl?: WebSocketCtor,
  ) {}

  private resolveWsCtor(): WebSocketCtor {
    if (this.WsImpl) return this.WsImpl;
    if (typeof WebSocket !== 'undefined') return WebSocket as unknown as WebSocketCtor;
    throw new Error('WebSocket is unavailable in this environment');
  }

  private ensureConnected(): Promise<void> {
    if (this.ws && this.ws.readyState === 1) {
      return Promise.resolve();
    }
    if (this.connectPromise) {
      return this.connectPromise;
    }

    if (isMixedContentLanBlocked(this.url)) {
      return Promise.reject(
        new Error('ไม่สามารถเชื่อมต่อ LAN แบบ ws:// บนหน้าเว็บ HTTPS ได้ (Mixed Content)'),
      );
    }

    this.closedManually = false;
    let settled = false;
    const pendingConnect = new Promise<void>((resolve, reject) => {
      let socket: WebSocketLike;
      try {
        const Ctor = this.resolveWsCtor();
        socket = new Ctor(this.url);
      } catch (err) {
        settled = true;
        this.ws = null;
        this.connectPromise = null;
        reject(
          err instanceof Error ? err : new Error('ไม่สามารถเชื่อมต่อ LAN Classroom Server ได้'),
        );
        return;
      }
      this.ws = socket;

      const onOpen = () => {
        this.reconnectAttempt = 0;
        if (!settled) {
          settled = true;
          this.connectPromise = null;
          resolve();
        }
        for (const sub of this.subs.values()) {
          void this.sendSubscribe(sub).catch(() => {});
        }
      };

      const onMessage = (ev: { data: string }) => {
        let msg: any;
        try {
          msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data));
        } catch {
          return;
        }

        if (msg.type === 'res' && msg.reqId && this.pending.has(msg.reqId)) {
          const item = this.pending.get(msg.reqId)!;
          this.pending.delete(msg.reqId);
          clearTimeout(item.timer);
          item.resolve(msg.data);
          return;
        }

        if (msg.type === 'error' && msg.reqId && this.pending.has(msg.reqId)) {
          const item = this.pending.get(msg.reqId)!;
          this.pending.delete(msg.reqId);
          clearTimeout(item.timer);
          item.reject(new Error(msg.message || msg.code || 'LAN Server Error'));
          return;
        }

        if (msg.type === 'event' && msg.pin && msg.channel) {
          const key = `${msg.pin}:${msg.channel}`;
          const sub = this.subs.get(key);
          if (sub) {
            sub.handlers.forEach((fn) => fn(msg.data));
          }
        }
      };

      const onCloseOrError = () => {
        if (this.ws === socket) {
          this.ws = null;
        }
        this.connectPromise = null;

        for (const [reqId, item] of this.pending.entries()) {
          clearTimeout(item.timer);
          item.reject(new Error('LAN WebSocket connection closed'));
          this.pending.delete(reqId);
        }

        if (!settled) {
          settled = true;
          reject(new Error('ไม่สามารถเชื่อมต่อ LAN Classroom Server ได้'));
        }

        if (!this.closedManually && this.subs.size > 0 && !this.reconnectTimer) {
          const delay = Math.min(8000, 1000 * 2 ** this.reconnectAttempt);
          this.reconnectAttempt += 1;
          this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            void this.ensureConnected().catch(() => {});
          }, delay);
        }
      };

      socket.addEventListener('open', onOpen);
      socket.addEventListener('message', onMessage);
      socket.addEventListener('close', onCloseOrError);
      socket.addEventListener('error', onCloseOrError);
    });

    if (!settled) {
      this.connectPromise = pendingConnect;
    } else {
      this.connectPromise = null;
    }
    return pendingConnect;
  }

  async request<T = any>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
    await this.ensureConnected();
    if (!this.ws || this.ws.readyState !== 1) {
      throw new Error('LAN WebSocket not connected');
    }

    const reqId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(reqId);
        reject(new Error(`LAN request timeout (${action})`));
      }, 6000);

      this.pending.set(reqId, { resolve, reject, timer });
      this.ws!.send(JSON.stringify({ reqId, action, ...payload }));
    });
  }

  private async sendSubscribe(sub: SubRecord): Promise<void> {
    const res = await this.request<{ snapshot: any }>('subscribe', {
      pin: sub.pin,
      channel: sub.channel,
      ...(sub.authPayload ?? {}),
    });
    sub.handlers.forEach((fn) => fn(res.snapshot));
  }

  subscribe(
    pin: string,
    channel: string,
    handler: (data: any) => void,
    authPayload?: Record<string, unknown>,
  ): UnsubscribeFn {
    const key = `${pin}:${channel}`;
    let sub = this.subs.get(key);
    if (!sub) {
      sub = { pin, channel, authPayload, handlers: new Set() };
      this.subs.set(key, sub);
    } else if (authPayload) {
      sub.authPayload = authPayload;
    }
    sub.handlers.add(handler);

    void this.sendSubscribe(sub).catch(() => {});

    return () => {
      const current = this.subs.get(key);
      if (!current) return;
      current.handlers.delete(handler);
      if (current.handlers.size === 0) {
        this.subs.delete(key);
        // Never open a new socket just to unsubscribe if already disconnected or closed
        if (!this.closedManually && this.ws && this.ws.readyState === 1) {
          void this.request('unsubscribe', { pin, channel }).catch(() => {});
        }
      }
    };
  }

  close(): void {
    this.closedManually = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.connectPromise = null;
    for (const [reqId, item] of this.pending.entries()) {
      clearTimeout(item.timer);
      item.reject(new Error('LAN WebSocket connection closed'));
      this.pending.delete(reqId);
    }
    try {
      this.ws?.close();
    } catch {
      // Ignore close errors
    }
    this.ws = null;
  }
}

const memoryStorage = new Map<string, string>();
function readStorage(key: string): string | null {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return memoryStorage.get(key) ?? null;
    }
  }
  return memoryStorage.get(key) ?? null;
}
function writeStorage(key: string, val: string): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(key, val);
      return;
    } catch {
      memoryStorage.set(key, val);
      return;
    }
  }
  memoryStorage.set(key, val);
}

function getOrCreateLanTeacherId(): string {
  const existing = readStorage(LAN_TEACHER_ID_KEY);
  if (existing) return existing;
  const randomId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2, 10);
  const generated = `teacher-lan-${randomId}`;
  writeStorage(LAN_TEACHER_ID_KEY, generated);
  return generated;
}

export function createLanControllerSync(
  customWsUrl?: string,
  WsImpl?: WebSocketCtor,
): ControllerSyncClient & { closeConnection: () => void } {
  const conn = new LanWsConnection(customWsUrl ?? getLanWsUrl(), WsImpl);
  const tokenMap = new Map<string, string>();

  const getToken = (pin: string): string => {
    const inMem = tokenMap.get(pin);
    if (inMem) return inMem;
    const stored = readStorage(`${LAN_TOKEN_PREFIX}${pin}`);
    if (stored) {
      tokenMap.set(pin, stored);
      return stored;
    }
    return '';
  };

  const setToken = (pin: string, token: string) => {
    tokenMap.set(pin, token);
    writeStorage(`${LAN_TOKEN_PREFIX}${pin}`, token);
  };

  return {
    mode: 'lan',
    closeConnection: () => conn.close(),

    async getTeacherId(): Promise<string> {
      return getOrCreateLanTeacherId();
    },

    async createOrResumeSession(input: CreateSessionInput): Promise<SessionDoc> {
      const tid = getOrCreateLanTeacherId();
      const res = await conn.request<{ session: SessionDoc; teacherToken: string }>(
        'create_session',
        {
          pin: input.pin,
          title: input.title,
          cid: input.cid,
          durationHours: input.durationHours ?? 4,
          tid,
          teacherToken: getToken(input.pin),
        },
      );
      setToken(input.pin, res.teacherToken);
      return res.session;
    },

    async getSession(pin: string): Promise<SessionDoc | null> {
      const res = await conn.request<{ session: SessionDoc | null }>('get_session', { pin });
      return res.session;
    },

    async updateStage(pin: string, stage: StageState): Promise<void> {
      await conn.request('update_stage', {
        pin,
        tid: getOrCreateLanTeacherId(),
        teacherToken: getToken(pin),
        stage: sanitizeStageForPublic(stage),
      });
    },

    async setBlackout(pin: string, isBlackout: boolean, blackoutMessage?: string): Promise<void> {
      await conn.request('set_blackout', {
        pin,
        tid: getOrCreateLanTeacherId(),
        teacherToken: getToken(pin),
        isBlackout,
        blackoutMessage,
      });
    },

    async setReveal(pin: string, isRevealed: boolean, revealedAnswerPreview?: string): Promise<void> {
      await conn.request('set_reveal', {
        pin,
        tid: getOrCreateLanTeacherId(),
        teacherToken: getToken(pin),
        isRevealed,
        revealedAnswerPreview,
      });
    },

    async setLocked(pin: string, isLocked: boolean): Promise<void> {
      await conn.request('set_locked', {
        pin,
        tid: getOrCreateLanTeacherId(),
        teacherToken: getToken(pin),
        isLocked,
      });
    },

    async endSession(pin: string): Promise<void> {
      await conn.request('end_session', {
        pin,
        tid: getOrCreateLanTeacherId(),
        teacherToken: getToken(pin),
      });
    },

    async savePrivateData(pin, tid, patch): Promise<void> {
      await conn.request('save_private', {
        pin,
        tid,
        teacherToken: getToken(pin),
        patch,
      });
    },

    subscribeSession(pin: string, onChange: (session: SessionDoc | null) => void): UnsubscribeFn {
      return conn.subscribe(pin, 'session', onChange);
    },

    subscribePrivateData(pin, tid, onChange): UnsubscribeFn {
      return conn.subscribe(pin, 'private', onChange, {
        tid,
        teacherToken: getToken(pin),
      });
    },

    subscribeAttendance(pin: string, onChange: (rows: AttendanceDoc[]) => void): UnsubscribeFn {
      return conn.subscribe(pin, 'attendance', (rows) => onChange(rows ?? []), {
        tid: getOrCreateLanTeacherId(),
        teacherToken: getToken(pin),
      });
    },

    subscribePresence(pin: string, onChange: (rows: PresenceDoc[]) => void): UnsubscribeFn {
      return conn.subscribe(pin, 'presence', (rows) => onChange(rows ?? []), {
        tid: getOrCreateLanTeacherId(),
        teacherToken: getToken(pin),
      });
    },

    subscribeTrafficLight(pin, _resetNonce, onChange): UnsubscribeFn {
      return conn.subscribe(
        pin,
        'traffic',
        (stats) =>
          onChange(stats ?? { green: 0, yellow: 0, red: 0, total: 0, resetNonce: 0 }),
        {
          tid: getOrCreateLanTeacherId(),
          teacherToken: getToken(pin),
        },
      );
    },

    subscribeActivityResponses(pin: string, onChange: (rows: ResponseDoc[]) => void): UnsubscribeFn {
      return conn.subscribe(pin, 'responses', (rows) => onChange(rows ?? []), {
        tid: getOrCreateLanTeacherId(),
        teacherToken: getToken(pin),
      });
    },

    async clearActivityResponses(pin: string, actId: string, sid?: string): Promise<void> {
      await conn.request('clear_activity_responses', {
        pin,
        tid: getOrCreateLanTeacherId(),
        teacherToken: getToken(pin),
        actId,
        sid,
      });
    },

    async resetTrafficLight(pin: string, nextNonce: number): Promise<void> {
      await conn.request('reset_traffic_light', {
        pin,
        tid: getOrCreateLanTeacherId(),
        teacherToken: getToken(pin),
        nextNonce,
      });
    },

    async sendHeartbeat(pin: string, deviceId: string): Promise<void> {
      await conn.request('heartbeat', {
        pin,
        role: 'teacher',
        deviceId,
        tid: getOrCreateLanTeacherId(),
        teacherToken: getToken(pin),
      });
    },
  };
}

/**
 * Stage Display Client (LAN WebSocket) — STRICTLY READ-ONLY.
 */
export function createLanStageSync(
  customWsUrl?: string,
  WsImpl?: WebSocketCtor,
): StageSyncClient & { closeConnection: () => void } {
  const conn = new LanWsConnection(customWsUrl ?? getLanWsUrl(), WsImpl);

  return {
    mode: 'lan',
    closeConnection: () => conn.close(),

    async getSession(pin: string): Promise<SessionDoc | null> {
      const res = await conn.request<{ session: SessionDoc | null }>('get_session', { pin });
      return res.session;
    },

    subscribeSession(pin: string, onChange: (session: SessionDoc | null) => void): UnsubscribeFn {
      return conn.subscribe(pin, 'session', onChange);
    },

    subscribeAttendanceSummary(
      pin: string,
      onChange: (summary: PublicAttendanceSummary) => void,
    ): UnsubscribeFn {
      return conn.subscribe(pin, 'attendance_summary', (summary) =>
        onChange(summary ?? { count: 0, recentNicknames: [] }),
      );
    },

    async sendStageHeartbeat(pin: string, deviceId: string): Promise<void> {
      await conn.request('heartbeat', { pin, role: 'stage', deviceId });
    },
  };
}

export function createLanStudentSync(
  customWsUrl?: string,
  WsImpl?: WebSocketCtor,
): StudentSyncClient & { closeConnection: () => void } {
  const conn = new LanWsConnection(customWsUrl ?? getLanWsUrl(), WsImpl);
  const studentTokens = new Map<string, string>();

  const getStudentToken = (pin: string, sid: string): string => {
    const key = `${pin}:${sid}`;
    const inMem = studentTokens.get(key);
    if (inMem) return inMem;
    if (typeof window !== 'undefined' && window.sessionStorage) {
      try {
        const stored = window.sessionStorage.getItem(`${LAN_STUDENT_TOKEN_PREFIX}${key}`);
        if (stored) {
          studentTokens.set(key, stored);
          return stored;
        }
      } catch {
        // Ignore sessionStorage access errors
      }
    }
    return '';
  };

  const setStudentToken = (pin: string, sid: string, token: string) => {
    const key = `${pin}:${sid}`;
    studentTokens.set(key, token);
    if (typeof window !== 'undefined' && window.sessionStorage) {
      try {
        window.sessionStorage.setItem(`${LAN_STUDENT_TOKEN_PREFIX}${key}`, token);
      } catch {
        // Ignore sessionStorage access errors
      }
    }
  };

  return {
    mode: 'lan',
    closeConnection: () => conn.close(),

    async joinSession(
      pin: string,
      profile: { sid: string; no: string; nickname: string },
    ): Promise<{ session: SessionDoc; attendance: AttendanceDoc }> {
      const res = await conn.request<{
        session: SessionDoc;
        attendance: AttendanceDoc;
        studentToken?: string;
      }>('join_session', {
        pin,
        profile,
        studentToken: getStudentToken(pin, profile.sid),
      });
      if (res.studentToken) {
        setStudentToken(pin, res.attendance.sid, res.studentToken);
      }
      return { session: res.session, attendance: res.attendance };
    },

    subscribeSession(pin: string, onChange: (session: SessionDoc | null) => void): UnsubscribeFn {
      return conn.subscribe(pin, 'session', onChange);
    },

    async submitTrafficLight(
      pin: string,
      sid: string,
      vote: TrafficLightVote,
      resetNonce: number,
    ): Promise<void> {
      await conn.request('submit_traffic_light', {
        pin,
        sid,
        studentToken: getStudentToken(pin, sid),
        vote,
        resetNonce,
      });
    },

    async submitActivityResponse(
      pin: string,
      actId: string,
      sid: string,
      answer: string,
      resetNonce = 0,
    ): Promise<void> {
      await conn.request('submit_activity_response', {
        pin,
        actId,
        sid,
        studentToken: getStudentToken(pin, sid),
        answer,
        resetNonce,
      });
    },

    async clearActivityResponse(pin: string, actId: string, sid: string): Promise<void> {
      await conn.request('clear_activity_response', {
        pin,
        actId,
        sid,
        studentToken: getStudentToken(pin, sid),
      });
    },

    async sendStudentHeartbeat(pin: string, sid: string): Promise<void> {
      await conn.request('heartbeat', {
        pin,
        role: 'student',
        deviceId: sid,
        studentToken: getStudentToken(pin, sid),
      });
    },
  };
}
