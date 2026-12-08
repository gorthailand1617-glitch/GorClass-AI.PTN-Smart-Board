import {
  createBroadcastSigner,
  isValidBroadcastStage,
  verifySignedBroadcast,
  type BroadcastSigner,
} from '../../lib/broadcastAuth';
import { sanitizeStageForPublic } from '../../lib/canvasHelpers';
import { isSafeMediaImageSrc } from '../../lib/mediaParser';
import {
  dehydrateStageForBroadcast,
  extractMediaBlobs,
  hashMediaDataUrl,
  hydrateStageFromCache,
} from '../../lib/stageMediaCodec';
import { ensureSupabaseAnonymousAuth, getSupabaseClient } from '../../lib/supabase';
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

interface SupabaseSessionRow {
  pin: string;
  cid: string;
  tid: string;
  title: string;
  status: 'active' | 'ended';
  is_locked: boolean;
  stage: StageState;
  created_at: string;
  expires_at: string;
}

interface SupabasePrivateRow {
  pin: string;
  tid: string;
  notes: string;
  answer_key: string;
  ai_summary: string;
  traffic_light_stats: TrafficLightStats;
  hand_queue: PrivateTeacherDoc['handQueue'];
  updated_at: string;
}

interface SupabaseAttendanceRow {
  pin: string;
  sid: string;
  no: string;
  nickname: string;
  status: 'present' | 'late';
  joined_at: string;
}

interface SupabasePresenceRow {
  pin: string;
  device_id: string;
  role: PresenceDoc['role'];
  last_seen: string;
}

interface SupabaseResponseRow {
  pin: string;
  act_id: string;
  sid: string;
  answer: string;
  reset_nonce: number;
  ts: string;
}

function toMs(iso: string | number | undefined): number {
  if (typeof iso === 'number') return iso;
  if (!iso) return Date.now();
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? Date.now() : parsed;
}

function mapSessionRow(row: SupabaseSessionRow): SessionDoc {
  return {
    pin: row.pin,
    cid: row.cid ?? 'default-class',
    tid: row.tid,
    title: row.title,
    status: row.status === 'ended' ? 'ended' : 'active',
    isLocked: Boolean(row.is_locked),
    createdAt: toMs(row.created_at),
    expiresAt: toMs(row.expires_at),
    stage: row.stage,
  };
}

function mapPrivateRow(row: SupabasePrivateRow): PrivateTeacherDoc {
  const rawStats = row.traffic_light_stats as
    | (TrafficLightStats & { scores?: Record<string, number> })
    | undefined;
  return {
    tid: row.tid,
    notes: row.notes ?? '',
    answerKey: row.answer_key ?? '',
    aiSummary: row.ai_summary ?? '',
    trafficLightStats: rawStats ?? {
      green: 0,
      yellow: 0,
      red: 0,
      total: 0,
      resetNonce: 0,
    },
    handQueue: row.hand_queue ?? [],
    scores: rawStats?.scores ?? {},
    updatedAt: toMs(row.updated_at),
  };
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

function requireClient() {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase ยังไม่ได้ตั้งค่าใน .env');
  }
  return client;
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

function sanitizePrivateScores(scores: Record<string, number> | undefined): Record<string, number> {
  const sanitized: Record<string, number> = {};
  if (!scores || typeof scores !== 'object') return sanitized;
  let count = 0;
  for (const [rawKey, rawVal] of Object.entries(scores)) {
    if (count >= 200) break;
    const key = String(rawKey).trim().slice(0, 64);
    if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (typeof rawVal !== 'number' || !Number.isFinite(rawVal)) continue;
    sanitized[key] = Math.max(-9999, Math.min(9999, Math.trunc(rawVal)));
    count += 1;
  }
  return sanitized;
}

type RealtimeChannelLike = ReturnType<ReturnType<typeof requireClient>['channel']>;

/**
 * Shared signed Broadcast + Postgres WAL subscriber for Stage & Student.
 * Receives ~20-50ms WebSocket Broadcast updates cryptographically verified against the
 * Postgres-RLS-protected `teacherPubKey` (rejecting spoofed frames or stale DB WAL echoes).
 */
function attachSessionBroadcastAndDb(
  sb: ReturnType<typeof requireClient>,
  prefix: string,
  pin: string,
  initialFetch: (emit: (s: SessionDoc | null) => void) => Promise<void>,
  onChange: (session: SessionDoc | null) => void,
  options?: { retryOnNullMs?: number; maxNullRetries?: number },
): UnsubscribeFn {
  let active = true;
  let latestSession: SessionDoc | null = null;
  let lastStageUpdatedAt = 0;
  let lastVerifiedSeq = 0;
  let trustedPubKey: Record<string, unknown> | undefined;
  let trustedKeyJson = '';
  const mediaCache = new Map<string, string>();
  let pendingCompactStage: StageState | null = null;
  let missingFetchTimer: ReturnType<typeof setTimeout> | null = null;
  let nullRetryTimer: ReturnType<typeof setTimeout> | null = null;
  let nullRetryCount = 0;
  let verifyChain: Promise<void> = Promise.resolve();

  const enqueueVerify = (task: () => Promise<void>) => {
    verifyChain = verifyChain.then(task, task);
  };

  const scheduleFallbackFetch = () => {
    if (missingFetchTimer !== null) return;
    missingFetchTimer = setTimeout(() => {
      missingFetchTimer = null;
      if (active) {
        void initialFetch(emitDbSession);
      }
    }, 250);
  };

  const clearNullRetry = () => {
    if (nullRetryTimer !== null) {
      clearTimeout(nullRetryTimer);
      nullRetryTimer = null;
    }
    nullRetryCount = 0;
  };

  const scheduleNullRetry = () => {
    const retryMs = options?.retryOnNullMs;
    const maxRetries = options?.maxNullRetries ?? 10;
    if (!retryMs || !active || latestSession !== null) return;
    if (nullRetryTimer !== null || nullRetryCount >= maxRetries) return;
    nullRetryCount += 1;
    nullRetryTimer = setTimeout(() => {
      nullRetryTimer = null;
      if (active && latestSession === null) {
        void initialFetch(emitDbSession);
      }
    }, retryMs);
  };

  const emitDbSession = (next: SessionDoc | null) => {
    if (!active) return;
    if (!next) {
      latestSession = null;
      trustedPubKey = undefined;
      trustedKeyJson = '';
      pendingCompactStage = null;
      onChange(null);
      scheduleNullRetry();
      return;
    }
    clearNullRetry();
    if (next.stage?.teacherPubKey && typeof next.stage.teacherPubKey === 'object') {
      const nextJson = JSON.stringify(next.stage.teacherPubKey);
      if (nextJson !== trustedKeyJson) {
        trustedKeyJson = nextJson;
        trustedPubKey = next.stage.teacherPubKey;
        lastVerifiedSeq = 0;
      }
    }

    // Always index inline media blobs from Postgres snapshots even if geometry is older than live Broadcast
    extractMediaBlobs(next.stage, mediaCache);

    if (pendingCompactStage && pendingCompactStage.updatedAt >= next.stage.updatedAt) {
      const { hydratedStage, missingRefs } = hydrateStageFromCache(
        pendingCompactStage,
        mediaCache,
        next.stage,
      );
      if (missingRefs.length === 0) {
        pendingCompactStage = null;
      }
      lastStageUpdatedAt = Math.max(lastStageUpdatedAt, hydratedStage.updatedAt);
      latestSession = { ...next, stage: hydratedStage };
      onChange(latestSession);
      return;
    }

    if (latestSession && next.stage.updatedAt < lastStageUpdatedAt) {
      latestSession = { ...next, stage: latestSession.stage };
    } else {
      lastStageUpdatedAt = Math.max(lastStageUpdatedAt, next.stage.updatedAt);
      latestSession = next;
    }
    onChange(latestSession);
  };

  void initialFetch(emitDbSession);

  const dbChannel = sb
    .channel(`${prefix}-session-${pin}-${Math.random().toString(36).slice(2, 8)}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'sessions', filter: `pin=eq.${pin}` },
      (payload) => {
        if (!active) return;
        if (payload.eventType === 'DELETE') {
          emitDbSession(null);
        } else if (payload.new) {
          emitDbSession(mapSessionRow(payload.new as SupabaseSessionRow));
        }
      },
    )
    .subscribe();

  const liveChannel = sb
    .channel(`live-stage-${pin}`, {
      config: { broadcast: { self: false, ack: false } },
    })
    .on('broadcast', { event: 'media_blob' }, (msg) => {
      enqueueVerify(async () => {
        if (!active || !latestSession || !trustedPubKey) return;
        const verified = await verifySignedBroadcast<{ ref?: unknown; dataUrl?: unknown }>(
          msg?.payload,
          trustedPubKey,
          lastVerifiedSeq,
        );
        if (!active || !latestSession || !verified || verified.seq <= lastVerifiedSeq) return;
        const { ref, dataUrl } = verified.data ?? {};
        if (
          typeof ref !== 'string' ||
          typeof dataUrl !== 'string' ||
          !isSafeMediaImageSrc(dataUrl) ||
          hashMediaDataUrl(dataUrl) !== ref
        ) {
          return;
        }
        lastVerifiedSeq = verified.seq;
        if (mediaCache.has(ref)) mediaCache.delete(ref);
        mediaCache.set(ref, dataUrl);
        while (mediaCache.size > 60) {
          const oldest = mediaCache.keys().next().value;
          if (!oldest) break;
          mediaCache.delete(oldest);
        }

        if (pendingCompactStage) {
          const { hydratedStage, missingRefs } = hydrateStageFromCache(
            pendingCompactStage,
            mediaCache,
            latestSession.stage,
          );
          if (missingRefs.length === 0) {
            pendingCompactStage = null;
          }
          lastStageUpdatedAt = Math.max(lastStageUpdatedAt, hydratedStage.updatedAt);
          latestSession = { ...latestSession, stage: hydratedStage };
          onChange(latestSession);
        }
      });
    })
    .on('broadcast', { event: 'stage_live' }, (msg) => {
      enqueueVerify(async () => {
        if (!active || !latestSession || !trustedPubKey) return;
        const verified = await verifySignedBroadcast<{ stage?: unknown }>(
          msg?.payload,
          trustedPubKey,
          lastVerifiedSeq,
        );
        if (!active || !latestSession || !verified || verified.seq <= lastVerifiedSeq) return;
        const incoming = verified.data?.stage;
        if (!isValidBroadcastStage(incoming)) return;
        if (incoming.updatedAt < lastStageUpdatedAt) return;
        lastVerifiedSeq = verified.seq;

        extractMediaBlobs(incoming, mediaCache);
        const { hydratedStage, missingRefs } = hydrateStageFromCache(
          incoming,
          mediaCache,
          latestSession.stage,
        );
        if (missingRefs.length > 0) {
          pendingCompactStage = incoming;
          scheduleFallbackFetch();
        } else {
          pendingCompactStage = null;
        }

        lastStageUpdatedAt = hydratedStage.updatedAt;
        latestSession = { ...latestSession, stage: hydratedStage };
        onChange(latestSession);
      });
    })
    .on('broadcast', { event: 'session_meta' }, (msg) => {
      enqueueVerify(async () => {
        if (!active || !latestSession || !trustedPubKey) return;
        const verified = await verifySignedBroadcast<{
          isLocked?: boolean;
          status?: 'active' | 'ended';
          stage?: unknown;
        }>(msg?.payload, trustedPubKey, lastVerifiedSeq);
        if (!active || !latestSession || !verified || verified.seq <= lastVerifiedSeq) return;
        const meta = verified.data;
        if (!meta) return;
        lastVerifiedSeq = verified.seq;
        let nextStage = latestSession.stage;
        if (meta.stage !== undefined) {
          if (!isValidBroadcastStage(meta.stage)) return;
          if (meta.stage.updatedAt >= lastStageUpdatedAt) {
            extractMediaBlobs(meta.stage, mediaCache);
            const { hydratedStage, missingRefs } = hydrateStageFromCache(
              meta.stage,
              mediaCache,
              latestSession.stage,
            );
            if (missingRefs.length > 0) {
              pendingCompactStage = meta.stage;
              scheduleFallbackFetch();
            } else {
              pendingCompactStage = null;
            }
            lastStageUpdatedAt = hydratedStage.updatedAt;
            nextStage = hydratedStage;
          }
        }
        latestSession = {
          ...latestSession,
          ...(typeof meta.isLocked === 'boolean' ? { isLocked: meta.isLocked } : {}),
          ...(meta.status === 'active' || meta.status === 'ended' ? { status: meta.status } : {}),
          stage: nextStage,
        };
        onChange(latestSession);
      });
    })
    .subscribe();

  return () => {
    active = false;
    if (missingFetchTimer !== null) {
      clearTimeout(missingFetchTimer);
      missingFetchTimer = null;
    }
    clearNullRetry();
    void sb.removeChannel(dbChannel);
    void sb.removeChannel(liveChannel);
  };
}

export function createSupabaseControllerSync(): ControllerSyncClient {
  const signerPromise: Promise<BroadcastSigner | null> = createBroadcastSigner();
  let resolvedSigner: BroadcastSigner | null = null;
  void signerPromise.then((s) => {
    resolvedSigner = s;
  });

  const broadcastChannels = new Map<
    string,
    { channel: RealtimeChannelLike; joined: boolean }
  >();
  const broadcastQueues = new Map<string, Promise<void>>();
  const knownMediaRefsByPin = new Map<string, Set<string>>();
  const pendingStageWrites = new Map<
    string,
    {
      timer: ReturnType<typeof setTimeout> | null;
      latestStage: StageState | null;
      lastCommittedStage: StageState | null;
      inFlight: boolean;
      inFlightPromise: Promise<void> | null;
    }
  >();
  const privateStatsCache = new Map<string, TrafficLightStats>();
  const privateListeners = new Map<string, Set<(priv: PrivateTeacherDoc | null) => void>>();

  const getKnownMediaRefs = (pin: string): Set<string> => {
    let refs = knownMediaRefsByPin.get(pin);
    if (!refs) {
      refs = new Set<string>();
      knownMediaRefsByPin.set(pin, refs);
    }
    return refs;
  };

  const getWriteEntry = (pin: string) => {
    let q = pendingStageWrites.get(pin);
    if (!q) {
      q = {
        timer: null,
        latestStage: null,
        lastCommittedStage: null,
        inFlight: false,
        inFlightPromise: null,
      };
      pendingStageWrites.set(pin, q);
    }
    return q;
  };

  const withPubKey = async (stage: StageState): Promise<StageState> => {
    const signer = resolvedSigner ?? (await signerPromise);
    return signer ? { ...stage, teacherPubKey: signer.publicJwk } : stage;
  };

  const getBroadcastChannel = (sb: ReturnType<typeof requireClient>, pin: string) => {
    const existing = broadcastChannels.get(pin);
    if (existing) return existing;
    const entry = {
      channel: sb.channel(`live-stage-${pin}`, {
        config: { broadcast: { self: false, ack: false } },
      }),
      joined: false,
    };
    entry.channel.subscribe((status) => {
      entry.joined = status === 'SUBSCRIBED';
    });
    broadcastChannels.set(pin, entry);
    return entry;
  };

  const emitSignedBroadcast = async (
    sb: ReturnType<typeof requireClient>,
    pin: string,
    event: 'stage_live' | 'session_meta' | 'media_blob',
    payload: Record<string, unknown>,
  ): Promise<boolean> => {
    const entry = getBroadcastChannel(sb, pin);
    const signer = resolvedSigner ?? (await signerPromise);
    if (!entry.joined || !signer) return false;
    const signed = await signer.sign(payload);
    if (!signed || signed.raw.length > 220_000) return false;
    void entry.channel.send({ type: 'broadcast', event, payload: signed });
    return true;
  };

  const queueBroadcast = (pin: string, fn: () => Promise<void>): Promise<void> => {
    const prev = broadcastQueues.get(pin) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    broadcastQueues.set(pin, next);
    return next;
  };

  const queueCompactStageBroadcast = (
    sb: ReturnType<typeof requireClient>,
    pin: string,
    event: 'stage_live' | 'session_meta',
    sanitizedStage: StageState,
  ) => {
    const refs = getKnownMediaRefs(pin);
    const { compactStage, newBlobs } = dehydrateStageForBroadcast(sanitizedStage, refs);
    void queueBroadcast(pin, async () => {
      for (const blob of newBlobs) {
        if (blob.dataUrl.length <= 150_000) {
          const sent = await emitSignedBroadcast(sb, pin, 'media_blob', {
            ref: blob.ref,
            dataUrl: blob.dataUrl,
          });
          if (sent) {
            refs.add(blob.ref);
          }
        }
      }
      await emitSignedBroadcast(sb, pin, event, { stage: compactStage });
    });
    return newBlobs;
  };

  const flushStageDb = async (sb: ReturnType<typeof requireClient>, pin: string): Promise<void> => {
    const q = pendingStageWrites.get(pin);
    if (!q || q.inFlight || !q.latestStage) return;
    const toWrite = await withPubKey(q.latestStage);
    q.latestStage = null;
    q.inFlight = true;
    const run = (async () => {
      try {
        await ensureSupabaseAnonymousAuth();
        const { error } = await sb.from('sessions').update({ stage: toWrite }).eq('pin', pin);
        if (!error) {
          q.lastCommittedStage = toWrite;
          const refs = getKnownMediaRefs(pin);
          extractMediaBlobs(toWrite, new Map()).forEach((r) => refs.add(r));
        }
      } finally {
        q.inFlight = false;
        q.inFlightPromise = null;
        if (q.latestStage) {
          void flushStageDb(sb, pin);
        }
      }
    })();
    q.inFlightPromise = run;
    await run;
  };

  return {
    mode: 'supabase',

    async getTeacherId(): Promise<string> {
      return ensureSupabaseAnonymousAuth();
    },

    async createOrResumeSession(input: CreateSessionInput): Promise<SessionDoc> {
      const tid = await ensureSupabaseAnonymousAuth();
      const sb = requireClient();

      const { data: existingData, error: existingErr } = await sb
        .from('sessions')
        .select('*')
        .eq('pin', input.pin)
        .maybeSingle<SupabaseSessionRow>();

      if (existingErr) {
        throw new Error('ไม่สามารถตรวจสอบข้อมูลห้องเรียนได้');
      }

      if (
        existingData &&
        existingData.tid === tid &&
        existingData.status === 'active' &&
        toMs(existingData.expires_at) > Date.now()
      ) {
        getBroadcastChannel(sb, input.pin);
        const refs = getKnownMediaRefs(input.pin);
        extractMediaBlobs(existingData.stage, new Map()).forEach((r) => refs.add(r));
        const stampedStage = await withPubKey(existingData.stage);
        if (
          JSON.stringify(stampedStage.teacherPubKey) !==
          JSON.stringify(existingData.stage.teacherPubKey)
        ) {
          await sb.from('sessions').update({ stage: stampedStage }).eq('pin', input.pin);
          return { ...mapSessionRow(existingData), stage: stampedStage };
        }
        return mapSessionRow(existingData);
      }

      getBroadcastChannel(sb, input.pin);
      const now = Date.now();
      const expiresAtMs = now + (input.durationHours ?? 4) * 60 * 60 * 1000;
      const stage = await withPubKey(defaultStageState(now));

      const { data: inserted, error } = await sb
        .from('sessions')
        .insert({
          pin: input.pin,
          cid: input.cid ?? 'default-class',
          tid,
          title: input.title,
          status: 'active',
          is_locked: false,
          stage,
          created_at: new Date(now).toISOString(),
          expires_at: new Date(expiresAtMs).toISOString(),
        })
        .select('*')
        .single<SupabaseSessionRow>();

      if (error || !inserted) {
        throw new Error(error?.message ?? 'ไม่สามารถสร้างห้องเรียนบน Supabase ได้');
      }

      const { error: privErr } = await sb.from('session_private').upsert(
        {
          pin: input.pin,
          tid,
          notes: '',
          answer_key: '',
          ai_summary: '',
          traffic_light_stats: { green: 0, yellow: 0, red: 0, total: 0, resetNonce: 0 },
          hand_queue: [],
          updated_at: new Date(now).toISOString(),
        },
        { onConflict: 'pin,tid' },
      );

      if (privErr) {
        throw new Error('ไม่สามารถสร้างพื้นที่ส่วนตัวของครูได้');
      }

      return mapSessionRow(inserted);
    },

    async getSession(pin: string): Promise<SessionDoc | null> {
      await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { data, error } = await sb
        .from('sessions')
        .select('*')
        .eq('pin', pin)
        .maybeSingle<SupabaseSessionRow>();
      if (error) return null;
      return data ? mapSessionRow(data) : null;
    },

    async updateStage(pin: string, stage: StageState): Promise<void> {
      const sb = requireClient();
      const sanitized = await withPubKey(sanitizeStageForPublic(stage));
      const newBlobs = queueCompactStageBroadcast(sb, pin, 'stage_live', sanitized);

      // Persist FULL hydrated stage to PostgreSQL (immediately for new media; debounced for live transforms)
      const q = getWriteEntry(pin);
      q.latestStage = sanitized;
      if (q.timer !== null) {
        clearTimeout(q.timer);
        q.timer = null;
      }
      if (newBlobs.length > 0) {
        void flushStageDb(sb, pin);
      } else {
        q.timer = setTimeout(() => {
          q.timer = null;
          void flushStageDb(sb, pin);
        }, 350);
      }
    },

    async setBlackout(pin: string, isBlackout: boolean, blackoutMessage?: string): Promise<void> {
      await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const q = getWriteEntry(pin);
      if (q.timer !== null) {
        clearTimeout(q.timer);
        q.timer = null;
      }
      while (q.inFlightPromise) {
        await q.inFlightPromise.catch(() => {});
      }
      let baseStage = q.latestStage ?? q.lastCommittedStage;
      if (!baseStage) {
        const { data, error: readErr } = await sb
          .from('sessions')
          .select('stage')
          .eq('pin', pin)
          .maybeSingle<{ stage: StageState }>();
        if (readErr || !data) throw new Error('ไม่พบข้อมูลห้องเรียน');
        baseStage = data.stage;
      }
      const nextStage = await withPubKey(
        sanitizeStageForPublic({
          ...baseStage,
          isBlackout,
          blackoutMessage: blackoutMessage ?? baseStage.blackoutMessage ?? 'วางปากกา มองครู',
          updatedAt: Date.now(),
        }),
      );
      q.latestStage = null;
      q.lastCommittedStage = nextStage;
      queueCompactStageBroadcast(sb, pin, 'session_meta', nextStage);
      const { error } = await sb.from('sessions').update({ stage: nextStage }).eq('pin', pin);
      if (error) throw new Error('ไม่สามารถสลับสถานะ Blackout ได้');
    },

    async setReveal(pin: string, isRevealed: boolean, revealedAnswerPreview?: string): Promise<void> {
      await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const q = getWriteEntry(pin);
      if (q.timer !== null) {
        clearTimeout(q.timer);
        q.timer = null;
      }
      while (q.inFlightPromise) {
        await q.inFlightPromise.catch(() => {});
      }
      let baseStage = q.latestStage ?? q.lastCommittedStage;
      if (!baseStage) {
        const { data, error: readErr } = await sb
          .from('sessions')
          .select('stage')
          .eq('pin', pin)
          .maybeSingle<{ stage: StageState }>();
        if (readErr || !data) throw new Error('ไม่พบข้อมูลห้องเรียน');
        baseStage = data.stage;
      }
      let nextPayload = baseStage.payload;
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
      const nextStage = await withPubKey(
        sanitizeStageForPublic({
          ...baseStage,
          isRevealed,
          payload: nextPayload,
          updatedAt: Date.now(),
        }),
      );
      q.latestStage = null;
      q.lastCommittedStage = nextStage;
      queueCompactStageBroadcast(sb, pin, 'session_meta', nextStage);
      const { error } = await sb.from('sessions').update({ stage: nextStage }).eq('pin', pin);
      if (error) throw new Error('ไม่สามารถสลับสถานะเฉลยได้');
    },

    async setLocked(pin: string, isLocked: boolean): Promise<void> {
      await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      void queueBroadcast(pin, async () => {
        await emitSignedBroadcast(sb, pin, 'session_meta', { isLocked });
      });
      const { error } = await sb.from('sessions').update({ is_locked: isLocked }).eq('pin', pin);
      if (error) throw new Error('ไม่สามารถล็อก/ปลดล็อกคำตอบได้');
    },

    async endSession(pin: string): Promise<void> {
      await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const q = pendingStageWrites.get(pin);
      if (q?.timer !== null && q?.timer !== undefined) {
        clearTimeout(q.timer);
      }
      if (q?.inFlightPromise) {
        await q.inFlightPromise.catch(() => {});
      }
      pendingStageWrites.delete(pin);
      knownMediaRefsByPin.delete(pin);

      await queueBroadcast(pin, async () => {
        await emitSignedBroadcast(sb, pin, 'session_meta', { status: 'ended' });
      });
      broadcastQueues.delete(pin);
      const chEntry = broadcastChannels.get(pin);
      if (chEntry) {
        void sb.removeChannel(chEntry.channel);
        broadcastChannels.delete(pin);
      }
      const { error } = await sb.from('sessions').update({ status: 'ended' }).eq('pin', pin);
      if (error) throw new Error('ไม่สามารถปิดห้องเรียนได้');
    },

    async savePrivateData(pin, tid, patch): Promise<void> {
      await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const cacheKey = `${pin}:${tid}`;
      const updates: Record<string, unknown> = {
        pin,
        tid,
        updated_at: new Date().toISOString(),
      };
      if (patch.notes !== undefined) updates.notes = String(patch.notes).slice(0, 5000);
      if (patch.answerKey !== undefined) updates.answer_key = String(patch.answerKey).slice(0, 2000);
      if (patch.aiSummary !== undefined) updates.ai_summary = String(patch.aiSummary).slice(0, 5000);
      if (patch.scores !== undefined) {
        const sanitizedScores = sanitizePrivateScores(patch.scores);
        let baseStats = privateStatsCache.get(cacheKey);
        if (!baseStats) {
          const { data: existingRow } = await sb
            .from('session_private')
            .select('traffic_light_stats')
            .eq('pin', pin)
            .eq('tid', tid)
            .maybeSingle<{ traffic_light_stats?: TrafficLightStats }>();
          if (existingRow?.traffic_light_stats) {
            baseStats = {
              green: Number(existingRow.traffic_light_stats.green ?? 0),
              yellow: Number(existingRow.traffic_light_stats.yellow ?? 0),
              red: Number(existingRow.traffic_light_stats.red ?? 0),
              total: Number(existingRow.traffic_light_stats.total ?? 0),
              resetNonce: Number(existingRow.traffic_light_stats.resetNonce ?? 0),
            };
            privateStatsCache.set(cacheKey, baseStats);
          }
        }
        updates.traffic_light_stats = {
          green: baseStats?.green ?? 0,
          yellow: baseStats?.yellow ?? 0,
          red: baseStats?.red ?? 0,
          total: baseStats?.total ?? 0,
          resetNonce: baseStats?.resetNonce ?? 0,
          scores: sanitizedScores,
        };
      }

      const { data, error } = await sb
        .from('session_private')
        .upsert(updates, { onConflict: 'pin,tid' })
        .select('*')
        .single<SupabasePrivateRow>();
      if (error) throw new Error('ไม่สามารถบันทึกข้อมูลส่วนตัวได้');
      if (data) {
        const mapped = mapPrivateRow(data);
        privateStatsCache.set(cacheKey, {
          green: mapped.trafficLightStats.green,
          yellow: mapped.trafficLightStats.yellow,
          red: mapped.trafficLightStats.red,
          total: mapped.trafficLightStats.total,
          resetNonce: mapped.trafficLightStats.resetNonce,
        });
        privateListeners.get(cacheKey)?.forEach((fn) => fn(mapped));
      }
    },

    subscribeSession(pin: string, onChange: (session: SessionDoc | null) => void): UnsubscribeFn {
      const sb = requireClient();
      let active = true;
      const channelName = `ctrl-session-${pin}-${Math.random().toString(36).slice(2, 8)}`;

      const refresh = async () => {
        try {
          await ensureSupabaseAnonymousAuth();
          const { data, error } = await sb
            .from('sessions')
            .select('*')
            .eq('pin', pin)
            .maybeSingle<SupabaseSessionRow>();
          if (error || !active) return;
          onChange(data ? mapSessionRow(data) : null);
        } catch {
          // Ignore transient auth/network errors on initial subscription
        }
      };

      void refresh();
      const channel = sb
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'sessions', filter: `pin=eq.${pin}` },
          (payload) => {
            if (!active) return;
            if (payload.eventType === 'DELETE') {
              onChange(null);
            } else if (payload.new) {
              onChange(mapSessionRow(payload.new as SupabaseSessionRow));
            }
          },
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED' && active) {
            void refresh();
          }
        });

      return () => {
        active = false;
        void sb.removeChannel(channel);
      };
    },

    subscribePrivateData(pin, tid, onChange): UnsubscribeFn {
      const sb = requireClient();
      let active = true;
      const cacheKey = `${pin}:${tid}`;
      let listeners = privateListeners.get(cacheKey);
      if (!listeners) {
        listeners = new Set();
        privateListeners.set(cacheKey, listeners);
      }
      listeners.add(onChange);

      const retryDelays = [500, 1500, 3000];
      let retryIdx = 0;
      let retryTimer: ReturnType<typeof setTimeout> | null = null;

      const scheduleRetry = () => {
        if (!active || retryIdx >= retryDelays.length || retryTimer !== null) return;
        const delay = retryDelays[retryIdx++];
        retryTimer = setTimeout(() => {
          retryTimer = null;
          if (active) void load();
        }, delay);
      };

      const load = async () => {
        try {
          await ensureSupabaseAnonymousAuth();
          const { data, error } = await sb
            .from('session_private')
            .select('*')
            .eq('pin', pin)
            .eq('tid', tid)
            .maybeSingle<SupabasePrivateRow>();
          if (!active) return;
          if (error || !data) {
            if (retryIdx < retryDelays.length) {
              scheduleRetry();
            } else if (!error) {
              onChange(null);
            }
            return;
          }
          const mapped = mapPrivateRow(data);
          privateStatsCache.set(cacheKey, {
            green: mapped.trafficLightStats.green,
            yellow: mapped.trafficLightStats.yellow,
            red: mapped.trafficLightStats.red,
            total: mapped.trafficLightStats.total,
            resetNonce: mapped.trafficLightStats.resetNonce,
          });
          onChange(mapped);
        } catch {
          scheduleRetry();
        }
      };

      void load();
      return () => {
        active = false;
        if (retryTimer !== null) {
          clearTimeout(retryTimer);
          retryTimer = null;
        }
        const current = privateListeners.get(cacheKey);
        if (current) {
          current.delete(onChange);
          if (current.size === 0) {
            privateListeners.delete(cacheKey);
          }
        }
      };
    },

    subscribeAttendance(pin: string, onChange: (rows: AttendanceDoc[]) => void): UnsubscribeFn {
      const sb = requireClient();
      let active = true;
      const channelName = `ctrl-att-${pin}-${Math.random().toString(36).slice(2, 8)}`;

      const refresh = async () => {
        try {
          await ensureSupabaseAnonymousAuth();
          const { data, error } = await sb
            .from('session_attendance')
            .select('*')
            .eq('pin', pin)
            .order('joined_at', { ascending: true });
          if (error || !active || !data) return;
          onChange(
            (data as SupabaseAttendanceRow[]).map((r) => ({
              sid: r.sid,
              no: r.no,
              nickname: r.nickname,
              status: r.status,
              joinedAt: toMs(r.joined_at),
            })),
          );
        } catch {
          // Ignore transient auth/network errors
        }
      };

      void refresh();
      const channel = sb
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'session_attendance', filter: `pin=eq.${pin}` },
          () => {
            void refresh();
          },
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED' && active) {
            void refresh();
          }
        });

      return () => {
        active = false;
        void sb.removeChannel(channel);
      };
    },

    subscribePresence(pin: string, onChange: (rows: PresenceDoc[]) => void): UnsubscribeFn {
      const sb = requireClient();
      let active = true;
      const channelName = `ctrl-pres-${pin}-${Math.random().toString(36).slice(2, 8)}`;

      const refresh = async () => {
        try {
          await ensureSupabaseAnonymousAuth();
          const { data, error } = await sb.from('session_presence').select('*').eq('pin', pin);
          if (error || !active || !data) return;
          onChange(
            (data as SupabasePresenceRow[]).map((r) => ({
              deviceId: r.device_id,
              role: r.role,
              lastSeen: toMs(r.last_seen),
            })),
          );
        } catch {
          // Ignore transient auth/network errors
        }
      };

      void refresh();
      const channel = sb
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'session_presence', filter: `pin=eq.${pin}` },
          () => {
            void refresh();
          },
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED' && active) {
            void refresh();
          }
        });

      return () => {
        active = false;
        void sb.removeChannel(channel);
      };
    },

    subscribeTrafficLight(pin, resetNonce, onChange): UnsubscribeFn {
      const sb = requireClient();
      let active = true;
      const channelName = `ctrl-traffic-${pin}-${Math.random().toString(36).slice(2, 8)}`;

      const refresh = async () => {
        try {
          await ensureSupabaseAnonymousAuth();
          const { data, error } = await sb
            .from('session_responses')
            .select('*')
            .eq('pin', pin)
            .eq('act_id', 'traffic_light');
          if (error || !active || !data) return;
          let green = 0;
          let yellow = 0;
          let red = 0;
          const voters: TrafficLightVoter[] = [];
          (data as SupabaseResponseRow[]).forEach((row) => {
            if ((row.reset_nonce ?? 0) !== resetNonce) return;
            if (row.answer === 'green' || row.answer === 'yellow' || row.answer === 'red') {
              if (row.answer === 'green') green += 1;
              else if (row.answer === 'yellow') yellow += 1;
              else red += 1;
              voters.push({ sid: row.sid, vote: row.answer, ts: toMs(row.ts) });
            }
          });
          voters.sort((a, b) => b.ts - a.ts);
          onChange({ green, yellow, red, total: green + yellow + red, resetNonce, voters });
        } catch {
          // Ignore transient auth/network errors
        }
      };

      void refresh();
      const channel = sb
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'session_responses', filter: `pin=eq.${pin}` },
          (payload) => {
            if (!active) return;
            const newActId = (payload.new as { act_id?: unknown } | undefined)?.act_id;
            const oldActId = (payload.old as { act_id?: unknown } | undefined)?.act_id;
            if (payload.eventType === 'DELETE') {
              if (typeof oldActId === 'string' && oldActId !== 'traffic_light') return;
              void refresh();
              return;
            }
            if (typeof newActId === 'string' && newActId !== 'traffic_light') return;
            void refresh();
          },
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED' && active) {
            void refresh();
          }
        });

      return () => {
        active = false;
        void sb.removeChannel(channel);
      };
    },

    subscribeActivityResponses(pin: string, onChange: (rows: ResponseDoc[]) => void): UnsubscribeFn {
      const sb = requireClient();
      let active = true;
      const channelName = `ctrl-acts-${pin}-${Math.random().toString(36).slice(2, 8)}`;

      const refresh = async () => {
        try {
          await ensureSupabaseAnonymousAuth();
          const { data, error } = await sb
            .from('session_responses')
            .select('*')
            .eq('pin', pin)
            .neq('act_id', 'traffic_light')
            .order('ts', { ascending: true });
          if (error || !active || !data) return;
          onChange(
            (data as SupabaseResponseRow[]).map((row) => ({
              sid: row.sid,
              actId: row.act_id,
              answer: row.answer,
              isApproved: true,
              resetNonce: row.reset_nonce ?? 0,
              ts: toMs(row.ts),
            })),
          );
        } catch {
          // Ignore transient network errors
        }
      };

      void refresh();
      const channel = sb
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'session_responses', filter: `pin=eq.${pin}` },
          (payload) => {
            if (!active) return;
            const newActId = (payload.new as { act_id?: unknown } | undefined)?.act_id;
            const oldActId = (payload.old as { act_id?: unknown } | undefined)?.act_id;
            if (payload.eventType === 'DELETE') {
              if (typeof oldActId === 'string' && oldActId === 'traffic_light') return;
              void refresh();
              return;
            }
            if (typeof newActId === 'string' && newActId === 'traffic_light') return;
            void refresh();
          },
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED' && active) {
            void refresh();
          }
        });

      return () => {
        active = false;
        void sb.removeChannel(channel);
      };
    },

    async clearActivityResponses(pin: string, actId: string, sid?: string): Promise<void> {
      const cleanActId = normalizeActivityId(actId);
      const cleanSid = sid?.trim().slice(0, 64);
      await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      let q = sb.from('session_responses').delete().eq('pin', pin).eq('act_id', cleanActId);
      if (cleanSid) {
        q = q.eq('sid', cleanSid);
      }
      const { error } = await q;
      if (error) throw new Error('ไม่สามารถล้างข้อมูลกิจกรรมได้');
    },

    async resetTrafficLight(pin: string, nextNonce: number): Promise<void> {
      await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const q = getWriteEntry(pin);
      if (q.timer !== null) {
        clearTimeout(q.timer);
        q.timer = null;
      }
      while (q.inFlightPromise) {
        await q.inFlightPromise.catch(() => {});
      }
      let baseStage = q.latestStage ?? q.lastCommittedStage;
      if (!baseStage) {
        const { data, error: readErr } = await sb
          .from('sessions')
          .select('stage')
          .eq('pin', pin)
          .maybeSingle<{ stage: StageState }>();
        if (readErr) throw new Error('ไม่สามารถอ่านสถานะห้องเรียนได้');
        baseStage = data?.stage ?? null;
      }
      if (baseStage) {
        const normalizedNonce = Number.isInteger(nextNonce) ? nextNonce : 0;
        const nextStage = await withPubKey(
          sanitizeStageForPublic({
            ...baseStage,
            trafficResetNonce: normalizedNonce,
            updatedAt: Date.now(),
          }),
        );
        q.latestStage = null;
        q.lastCommittedStage = nextStage;
        queueCompactStageBroadcast(sb, pin, 'session_meta', nextStage);
        const { error: updErr } = await sb
          .from('sessions')
          .update({ stage: nextStage })
          .eq('pin', pin);
        if (updErr) throw new Error('ไม่สามารถรีเซ็ต Traffic Light ได้');
      }
      const { error: delErr } = await sb
        .from('session_responses')
        .delete()
        .eq('pin', pin)
        .eq('act_id', 'traffic_light');
      if (delErr) throw new Error('ไม่สามารถล้างคำตอบเก่าได้');
    },

    async sendHeartbeat(pin: string, _deviceId: string): Promise<void> {
      const uid = await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { error } = await sb.from('session_presence').upsert(
        {
          pin,
          device_id: uid,
          role: 'teacher',
          last_seen: new Date().toISOString(),
        },
        { onConflict: 'pin,device_id' },
      );
      if (error) throw new Error('Heartbeat failed');
    },
  };
}

/**
 * Stage Display Client — STRICTLY READ-ONLY.
 * Uses `lookup_session_by_pin` RPC + Realtime `sessions` subscription.
 * Never queries `session_private` or `session_responses`.
 */
export function createSupabaseStageSync(): StageSyncClient {
  return {
    mode: 'supabase',

    async getSession(pin: string): Promise<SessionDoc | null> {
      await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { data } = await sb.rpc('lookup_session_by_pin', { p_pin: pin });
      const row = Array.isArray(data) ? (data[0] as SupabaseSessionRow | undefined) : undefined;
      return row ? mapSessionRow(row) : null;
    },

    subscribeSession(pin: string, onChange: (session: SessionDoc | null) => void): UnsubscribeFn {
      const sb = requireClient();
      return attachSessionBroadcastAndDb(
        sb,
        'stage',
        pin,
        async (emit) => {
          try {
            const uid = await ensureSupabaseAnonymousAuth();
            // Register Stage presence first so RLS allows realtime & direct select for this PIN
            const { error: presErr } = await sb.from('session_presence').upsert(
              {
                pin,
                device_id: uid,
                role: 'stage',
                last_seen: new Date().toISOString(),
              },
              { onConflict: 'pin,device_id' },
            );
            if (presErr) {
              emit(null);
              return;
            }
            const { data, error: rpcErr } = await sb.rpc('lookup_session_by_pin', { p_pin: pin });
            if (rpcErr) {
              emit(null);
              return;
            }
            const row = Array.isArray(data) ? (data[0] as SupabaseSessionRow | undefined) : undefined;
            emit(row ? mapSessionRow(row) : null);
          } catch {
            emit(null);
          }
        },
        onChange,
        { retryOnNullMs: 3000, maxNullRetries: 10 },
      );
    },

    subscribeAttendanceSummary(
      pin: string,
      onChange: (summary: PublicAttendanceSummary) => void,
    ): UnsubscribeFn {
      const sb = requireClient();
      let active = true;

      const poll = async () => {
        try {
          await ensureSupabaseAnonymousAuth();
          const { data, error } = await sb.rpc('get_attendance_summary', { p_pin: pin });
          if (error || !active || !data) return;
          const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined;
          if (!row) return;
          const count = typeof row.count === 'number' && Number.isFinite(row.count) ? row.count : 0;
          const rawRecent = Array.isArray(row.recentNicknames)
            ? row.recentNicknames
            : Array.isArray(row.recent_nicknames)
              ? row.recent_nicknames
              : [];
          const recentNicknames = rawRecent.slice(0, 8).map((item) => {
            const r = (item ?? {}) as Record<string, unknown>;
            return {
              no: String(r.no ?? ''),
              nickname: String(r.nickname ?? ''),
              joinedAt: toMs((r.joinedAt ?? r.joined_at) as string | number | undefined),
            };
          });
          onChange({ count, recentNicknames });
        } catch {
          // Ignore transient auth/RPC errors gracefully
        }
      };

      void poll();
      const timer = setInterval(() => {
        if (active) void poll();
      }, 4000);

      return () => {
        active = false;
        clearInterval(timer);
      };
    },

    async sendStageHeartbeat(pin: string, _deviceId: string): Promise<void> {
      const uid = await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { error } = await sb.from('session_presence').upsert(
        {
          pin,
          device_id: uid,
          role: 'stage',
          last_seen: new Date().toISOString(),
        },
        { onConflict: 'pin,device_id' },
      );
      if (error) throw new Error('Stage heartbeat failed');
    },
  };
}

export function createSupabaseStudentSync(): StudentSyncClient {
  return {
    mode: 'supabase',

    async joinSession(
      pin: string,
      profile: { sid: string; no: string; nickname: string },
    ): Promise<{ session: SessionDoc; attendance: AttendanceDoc }> {
      const uid = await ensureSupabaseAnonymousAuth();
      const sb = requireClient();

      const { data: lookupData, error: lookupError } = await sb.rpc('lookup_session_by_pin', {
        p_pin: pin,
      });
      if (lookupError) {
        throw new Error('ไม่สามารถค้นหาห้องเรียนได้');
      }
      const row = Array.isArray(lookupData)
        ? (lookupData[0] as SupabaseSessionRow | undefined)
        : undefined;
      if (!row || row.status !== 'active' || toMs(row.expires_at) <= Date.now()) {
        throw new Error('ไม่พบรหัสห้องเรียนนี้ หรือครูจบคาบเรียนแล้ว');
      }

      const cleanNo = profile.no.trim().slice(0, 10);
      const cleanNick = profile.nickname.trim().slice(0, 40);
      if (!cleanNo || !cleanNick) {
        throw new Error('กรุณากรอกเลขที่และชื่อเล่นให้ครบถ้วน');
      }

      const nowIso = new Date().toISOString();
      const { error: attErr } = await sb.from('session_attendance').upsert(
        {
          pin,
          sid: uid,
          no: cleanNo,
          nickname: cleanNick,
          status: 'present',
          joined_at: nowIso,
        },
        { onConflict: 'pin,sid' },
      );

      if (attErr) {
        throw new Error('ไม่สามารถบันทึกการเช็กชื่อได้');
      }

      return {
        session: mapSessionRow(row),
        attendance: {
          sid: uid,
          no: cleanNo,
          nickname: cleanNick,
          status: 'present',
          joinedAt: Date.now(),
        },
      };
    },

    subscribeSession(pin: string, onChange: (session: SessionDoc | null) => void): UnsubscribeFn {
      const sb = requireClient();
      return attachSessionBroadcastAndDb(
        sb,
        'student',
        pin,
        async (emit) => {
          try {
            const uid = await ensureSupabaseAnonymousAuth();
            const { error: presErr } = await sb.from('session_presence').upsert(
              {
                pin,
                device_id: uid,
                role: 'student',
                last_seen: new Date().toISOString(),
              },
              { onConflict: 'pin,device_id' },
            );
            if (presErr) return;
            const { data, error: rpcErr } = await sb.rpc('lookup_session_by_pin', { p_pin: pin });
            if (rpcErr) return;
            const row = Array.isArray(data) ? (data[0] as SupabaseSessionRow | undefined) : undefined;
            emit(row ? mapSessionRow(row) : null);
          } catch {
            // Handled safely via reconnect heartbeat
          }
        },
        onChange,
      );
    },

    async submitTrafficLight(
      pin: string,
      _sid: string,
      vote: TrafficLightVote,
      resetNonce: number,
    ): Promise<void> {
      const uid = await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { error } = await sb.from('session_responses').upsert(
        {
          pin,
          act_id: 'traffic_light',
          sid: uid,
          answer: vote,
          is_approved: true,
          reset_nonce: resetNonce,
          ts: new Date().toISOString(),
        },
        { onConflict: 'pin,act_id,sid' },
      );

      if (error) {
        throw new Error('ไม่สามารถส่งสัญญาณได้ (ครูล็อกคำตอบหรือหมดเวลาแล้ว)');
      }
    },

    async submitActivityResponse(
      pin: string,
      actId: string,
      _sid: string,
      answer: string,
      resetNonce = 0,
    ): Promise<void> {
      const cleanActId = normalizeActivityId(actId);
      const cleanAnswer = normalizeActivityAnswer(cleanActId, answer);
      const uid = await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { error } = await sb.from('session_responses').upsert(
        {
          pin,
          act_id: cleanActId,
          sid: uid,
          answer: cleanAnswer,
          is_approved: true,
          reset_nonce: Number.isInteger(resetNonce) ? resetNonce : 0,
          ts: new Date().toISOString(),
        },
        { onConflict: 'pin,act_id,sid' },
      );
      if (error) {
        throw new Error('ไม่สามารถส่งคำตอบได้ (ครูล็อกคำตอบหรือหมดเวลาแล้ว)');
      }
    },

    async clearActivityResponse(pin: string, actId: string, _sid: string): Promise<void> {
      const cleanActId = normalizeActivityId(actId);
      const uid = await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { error } = await sb
        .from('session_responses')
        .delete()
        .eq('pin', pin)
        .eq('act_id', cleanActId)
        .eq('sid', uid);
      if (error) {
        throw new Error('ไม่สามารถยกเลิกสถานะได้');
      }
    },

    async sendStudentHeartbeat(pin: string, _sid: string): Promise<void> {
      const uid = await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { error } = await sb.from('session_presence').upsert(
        {
          pin,
          device_id: uid,
          role: 'student',
          last_seen: new Date().toISOString(),
        },
        { onConflict: 'pin,device_id' },
      );
      if (error) throw new Error('Student heartbeat failed');
    },
  };
}
