import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { sanitizeStageForPublic } from '../../lib/canvasHelpers';
import { ensureAnonymousAuth, getFirebaseServices } from '../../lib/firebase';
import type {
  AttendanceDoc,
  PresenceDoc,
  PrivateTeacherDoc,
  PublicAttendanceSummary,
  ResponseDoc,
  SessionDoc,
  StageState,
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

function toMillis(val: unknown): number {
  if (typeof val === 'number') return val;
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  return Date.now();
}

function mapSessionData(data: DocumentData): SessionDoc {
  return {
    pin: String(data.pin ?? ''),
    cid: String(data.cid ?? 'default-class'),
    tid: String(data.tid ?? ''),
    title: String(data.title ?? 'GorClass AI'),
    status: data.status === 'ended' ? 'ended' : 'active',
    isLocked: Boolean(data.isLocked),
    createdAt: toMillis(data.createdAt),
    expiresAt: toMillis(data.expiresAt),
    stage: data.stage as StageState,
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

function requireDb() {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase ยังไม่ได้ตั้งค่าใน .env');
  }
  return services.db;
}

const STATIC_ACTIVITY_IDS = [
  'hand_raise',
  'mini_board',
  'private_qa',
  'exit_ticket',
  'presenter_cmd',
  'coboard_stroke',
] as const;

const MINI_BOARD_DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i;
const MAX_MINI_BOARD_LENGTH = 45_000;
const FIRESTORE_BATCH_LIMIT = 450;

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

function extractActiveActivityIds(stage: StageState | undefined): Set<string> {
  const ids = new Set<string>(STATIC_ACTIVITY_IDS);
  if (stage?.payload?.kind !== 'canvas') return ids;
  const pages = stage.payload.data?.pages;
  if (!Array.isArray(pages)) return ids;

  for (const page of pages) {
    if (page && typeof page.id === 'string' && page.id) {
      const pageId = page.id.slice(0, 48);
      ids.add(`sticky:${pageId}`.slice(0, 64));
      ids.add(`dotvote:${pageId}`.slice(0, 64));
    }
    if (!Array.isArray(page?.items)) continue;
    for (const item of page.items) {
      if (!item || typeof item.id !== 'string' || !item.id) continue;
      const itemType = item.type ?? item.data?.kind;
      if (itemType === 'poll') {
        ids.add(`poll:${item.id}`.slice(0, 64));
      } else if (itemType === 'comment_wall') {
        ids.add(`comment:${item.id}`.slice(0, 64));
      } else if (itemType === 'buzzer') {
        ids.add(`buzzer:${item.id}`.slice(0, 64));
      }
    }
  }
  return ids;
}

async function deleteDocsInBatches(
  db: ReturnType<typeof requireDb>,
  docs: Array<{ ref: Parameters<ReturnType<typeof writeBatch>['delete']>[0] }>,
): Promise<void> {
  for (let i = 0; i < docs.length; i += FIRESTORE_BATCH_LIMIT) {
    const batch = writeBatch(db);
    const chunk = docs.slice(i, i + FIRESTORE_BATCH_LIMIT);
    chunk.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

export function createFirestoreControllerSync(): ControllerSyncClient {
  return {
    mode: 'firebase',

    async getTeacherId(): Promise<string> {
      return ensureAnonymousAuth();
    },

    async createOrResumeSession(input: CreateSessionInput): Promise<SessionDoc> {
      const tid = await ensureAnonymousAuth();
      const db = requireDb();
      const ref = doc(db, 'sessions', input.pin);
      const snap = await getDoc(ref);

      if (snap.exists()) {
        const existing = mapSessionData(snap.data());
        if (existing.tid === tid && existing.status === 'active' && existing.expiresAt > Date.now()) {
          return existing;
        }
      }

      const now = Date.now();
      const expiresAtMs = now + (input.durationHours ?? 4) * 60 * 60 * 1000;
      const stage = defaultStageState(now);
      const payload = {
        pin: input.pin,
        cid: input.cid ?? 'default-class',
        tid,
        title: input.title,
        status: 'active',
        isLocked: false,
        createdAt: Timestamp.fromMillis(now),
        expiresAt: Timestamp.fromMillis(expiresAtMs),
        stage,
      };

      await setDoc(ref, payload);

      const privRef = doc(db, 'sessions', input.pin, 'private', tid);
      await setDoc(
        privRef,
        {
          tid,
          notes: '',
          answerKey: '',
          aiSummary: '',
          trafficLightStats: { green: 0, yellow: 0, red: 0, total: 0, resetNonce: 0 },
          handQueue: [],
          updatedAt: now,
        },
        { merge: true },
      );

      return {
        ...payload,
        status: 'active',
        createdAt: now,
        expiresAt: expiresAtMs,
      };
    },

    async getSession(pin: string): Promise<SessionDoc | null> {
      await ensureAnonymousAuth();
      const db = requireDb();
      const snap = await getDoc(doc(db, 'sessions', pin));
      if (!snap.exists()) return null;
      return mapSessionData(snap.data());
    },

    async updateStage(pin: string, stage: StageState): Promise<void> {
      await ensureAnonymousAuth();
      const db = requireDb();
      const sanitizedStage = sanitizeStageForPublic(stage);
      await updateDoc(doc(db, 'sessions', pin), { stage: sanitizedStage });
    },

    async setBlackout(pin: string, isBlackout: boolean, blackoutMessage?: string): Promise<void> {
      await ensureAnonymousAuth();
      const db = requireDb();
      if (blackoutMessage !== undefined) {
        await updateDoc(doc(db, 'sessions', pin), {
          'stage.isBlackout': isBlackout,
          'stage.blackoutMessage': blackoutMessage,
          'stage.updatedAt': Date.now(),
        });
      } else {
        await updateDoc(doc(db, 'sessions', pin), {
          'stage.isBlackout': isBlackout,
          'stage.updatedAt': Date.now(),
        });
      }
    },

    async setReveal(pin: string, isRevealed: boolean, revealedAnswerPreview?: string): Promise<void> {
      await ensureAnonymousAuth();
      const db = requireDb();
      const snap = await getDoc(doc(db, 'sessions', pin));
      if (!snap.exists()) return;
      const current = mapSessionData(snap.data());
      let nextPayload = current.stage.payload;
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
      await updateDoc(doc(db, 'sessions', pin), {
        'stage.isRevealed': isRevealed,
        'stage.payload': nextPayload,
        'stage.updatedAt': Date.now(),
      });
    },

    async setLocked(pin: string, isLocked: boolean): Promise<void> {
      await ensureAnonymousAuth();
      const db = requireDb();
      await updateDoc(doc(db, 'sessions', pin), { isLocked });
    },

    async endSession(pin: string): Promise<void> {
      await ensureAnonymousAuth();
      const db = requireDb();
      await updateDoc(doc(db, 'sessions', pin), { status: 'ended' });
    },

    async savePrivateData(pin, tid, patch): Promise<void> {
      await ensureAnonymousAuth();
      const db = requireDb();
      await setDoc(
        doc(db, 'sessions', pin, 'private', tid),
        { tid, ...patch, updatedAt: Date.now() },
        { merge: true },
      );
    },

    subscribeSession(pin: string, onChange: (session: SessionDoc | null) => void): UnsubscribeFn {
      const db = requireDb();
      let unsubInner: UnsubscribeFn = () => {};
      let cancelled = false;
      void ensureAnonymousAuth()
        .then(() => {
          if (cancelled) return;
          unsubInner = onSnapshot(
            doc(db, 'sessions', pin),
            (snap) => {
              if (cancelled) return;
              onChange(snap.exists() ? mapSessionData(snap.data()) : null);
            },
            () => {
              if (!cancelled) onChange(null);
            },
          );
        })
        .catch(() => {
          if (!cancelled) onChange(null);
        });
      return () => {
        cancelled = true;
        unsubInner();
      };
    },

    subscribePrivateData(pin, tid, onChange): UnsubscribeFn {
      const db = requireDb();
      let unsubInner: UnsubscribeFn = () => {};
      let cancelled = false;
      void ensureAnonymousAuth()
        .then(() => {
          if (cancelled) return;
          unsubInner = onSnapshot(
            doc(db, 'sessions', pin, 'private', tid),
            (snap) => {
              if (cancelled) return;
              onChange(snap.exists() ? (snap.data() as PrivateTeacherDoc) : null);
            },
            () => {
              if (!cancelled) onChange(null);
            },
          );
        })
        .catch(() => {
          if (!cancelled) onChange(null);
        });
      return () => {
        cancelled = true;
        unsubInner();
      };
    },

    subscribeAttendance(pin: string, onChange: (rows: AttendanceDoc[]) => void): UnsubscribeFn {
      const db = requireDb();
      let unsubInner: UnsubscribeFn = () => {};
      let cancelled = false;
      let lastSummaryJson = '';
      void ensureAnonymousAuth()
        .then(() => {
          if (cancelled) return;
          unsubInner = onSnapshot(
            collection(db, 'sessions', pin, 'attendance'),
            (snap) => {
              if (cancelled) return;
              const rows = snap.docs
                .map((d) => d.data() as AttendanceDoc)
                .sort((a, b) => a.joinedAt - b.joinedAt);
              onChange(rows);

              const summary: PublicAttendanceSummary = {
                count: rows.length,
                recentNicknames: rows
                  .slice(-8)
                  .reverse()
                  .map(({ no, nickname, joinedAt }) => ({ no, nickname, joinedAt })),
              };
              const summaryJson = JSON.stringify(summary);
              if (summaryJson !== lastSummaryJson) {
                lastSummaryJson = summaryJson;
                void setDoc(
                  doc(db, 'sessions', pin, 'public', 'attendanceSummary'),
                  summary,
                ).catch(() => {});
              }
            },
            () => {},
          );
        })
        .catch(() => {});
      return () => {
        cancelled = true;
        unsubInner();
      };
    },

    subscribePresence(pin: string, onChange: (rows: PresenceDoc[]) => void): UnsubscribeFn {
      const db = requireDb();
      let unsubInner: UnsubscribeFn = () => {};
      let cancelled = false;
      void ensureAnonymousAuth()
        .then(() => {
          if (cancelled) return;
          unsubInner = onSnapshot(
            collection(db, 'sessions', pin, 'presence'),
            (snap) => {
              if (cancelled) return;
              const rows = snap.docs.map((d) => {
                const raw = d.data();
                return {
                  deviceId: String(raw.deviceId ?? d.id),
                  role: raw.role as PresenceDoc['role'],
                  lastSeen: toMillis(raw.lastSeen),
                };
              });
              onChange(rows);
            },
            () => {},
          );
        })
        .catch(() => {});
      return () => {
        cancelled = true;
        unsubInner();
      };
    },

    subscribeTrafficLight(pin, resetNonce, onChange): UnsubscribeFn {
      const db = requireDb();
      let unsubInner: UnsubscribeFn = () => {};
      let cancelled = false;
      void ensureAnonymousAuth()
        .then(() => {
          if (cancelled) return;
          const col = collection(db, 'sessions', pin, 'responses', 'traffic_light', 'submissions');
          unsubInner = onSnapshot(
            col,
            (snap) => {
              if (cancelled) return;
              let green = 0;
              let yellow = 0;
              let red = 0;
              const voters: TrafficLightVoter[] = [];
              snap.docs.forEach((d) => {
                const raw = d.data();
                if ((raw.resetNonce ?? 0) !== resetNonce) return;
                if (raw.answer === 'green' || raw.answer === 'yellow' || raw.answer === 'red') {
                  if (raw.answer === 'green') green += 1;
                  else if (raw.answer === 'yellow') yellow += 1;
                  else red += 1;
                  voters.push({
                    sid: String(raw.sid ?? d.id),
                    vote: raw.answer,
                    ts: toMillis(raw.ts),
                  });
                }
              });
              voters.sort((a, b) => b.ts - a.ts);
              onChange({ green, yellow, red, total: green + yellow + red, resetNonce, voters });
            },
            () => {},
          );
        })
        .catch(() => {});
      return () => {
        cancelled = true;
        unsubInner();
      };
    },

    subscribeActivityResponses(pin: string, onChange: (rows: ResponseDoc[]) => void): UnsubscribeFn {
      const db = requireDb();
      let unsubSession: UnsubscribeFn = () => {};
      const subUnsubs = new Map<string, () => void>();
      const resultsByActId = new Map<string, ResponseDoc[]>();
      let cancelled = false;

      const emitCombined = () => {
        if (cancelled) return;
        const combined = Array.from(resultsByActId.values())
          .flat()
          .sort((a, b) => a.ts - b.ts);
        onChange(combined);
      };

      const reconcile = (targetIds: Set<string>) => {
        if (cancelled) return;
        let removedWithRows = false;
        for (const [actId, unsub] of subUnsubs.entries()) {
          if (!targetIds.has(actId)) {
            unsub();
            subUnsubs.delete(actId);
            const prev = resultsByActId.get(actId);
            resultsByActId.delete(actId);
            if (prev && prev.length > 0) {
              removedWithRows = true;
            }
          }
        }
        for (const actId of targetIds) {
          if (subUnsubs.has(actId)) continue;
          const col = collection(db, 'sessions', pin, 'responses', actId, 'submissions');
          const unsub = onSnapshot(
            col,
            (snap) => {
              if (cancelled) return;
              const rows: ResponseDoc[] = snap.docs.map((d) => {
                const raw = d.data();
                return {
                  sid: String(raw.sid ?? d.id),
                  actId: String(raw.actId ?? actId),
                  answer: String(raw.answer ?? ''),
                  isApproved: true,
                  resetNonce: Number(raw.resetNonce ?? 0),
                  ts: toMillis(raw.ts),
                };
              });
              resultsByActId.set(actId, rows);
              emitCombined();
            },
            () => {},
          );
          subUnsubs.set(actId, unsub);
        }
        if (removedWithRows) {
          emitCombined();
        }
      };

      void ensureAnonymousAuth()
        .then(() => {
          if (cancelled) return;
          reconcile(extractActiveActivityIds(undefined));
          unsubSession = onSnapshot(
            doc(db, 'sessions', pin),
            (snap) => {
              if (cancelled) return;
              const stage = snap.exists() ? (snap.data().stage as StageState | undefined) : undefined;
              reconcile(extractActiveActivityIds(stage));
            },
            () => {},
          );
        })
        .catch(() => {});

      return () => {
        cancelled = true;
        unsubSession();
        for (const unsub of subUnsubs.values()) {
          unsub();
        }
        subUnsubs.clear();
        resultsByActId.clear();
      };
    },

    async clearActivityResponses(pin: string, actId: string, sid?: string): Promise<void> {
      const cleanActId = normalizeActivityId(actId);
      const cleanSid = sid?.trim().slice(0, 64);
      await ensureAnonymousAuth();
      const db = requireDb();
      if (cleanSid) {
        await deleteDoc(doc(db, 'sessions', pin, 'responses', cleanActId, 'submissions', cleanSid));
        return;
      }
      const col = collection(db, 'sessions', pin, 'responses', cleanActId, 'submissions');
      const snap = await getDocs(col);
      if (!snap.empty) {
        await deleteDocsInBatches(db, snap.docs);
      }
    },

    async resetTrafficLight(pin: string, nextNonce: number): Promise<void> {
      await ensureAnonymousAuth();
      const db = requireDb();
      await updateDoc(doc(db, 'sessions', pin), {
        'stage.trafficResetNonce': nextNonce,
        'stage.updatedAt': Date.now(),
      });
      const col = collection(db, 'sessions', pin, 'responses', 'traffic_light', 'submissions');
      const snap = await getDocs(col);
      if (!snap.empty) {
        await deleteDocsInBatches(db, snap.docs);
      }
    },

    async sendHeartbeat(pin: string, deviceId: string): Promise<void> {
      const uid = await ensureAnonymousAuth();
      const db = requireDb();
      await setDoc(doc(db, 'sessions', pin, 'presence', uid), {
        deviceId: deviceId || uid,
        role: 'teacher',
        lastSeen: Timestamp.now(),
      });
    },
  };
}

export function createFirestoreStageSync(): StageSyncClient {
  return {
    mode: 'firebase',

    async getSession(pin: string): Promise<SessionDoc | null> {
      await ensureAnonymousAuth();
      const db = requireDb();
      const snap = await getDoc(doc(db, 'sessions', pin));
      return snap.exists() ? mapSessionData(snap.data()) : null;
    },

    subscribeSession(pin: string, onChange: (session: SessionDoc | null) => void): UnsubscribeFn {
      const db = requireDb();
      let unsubInner: UnsubscribeFn = () => {};
      let cancelled = false;
      void ensureAnonymousAuth()
        .then(() => {
          if (cancelled) return;
          unsubInner = onSnapshot(
            doc(db, 'sessions', pin),
            (snap) => {
              if (cancelled) return;
              onChange(snap.exists() ? mapSessionData(snap.data()) : null);
            },
            () => {
              if (!cancelled) onChange(null);
            },
          );
        })
        .catch(() => {
          if (!cancelled) onChange(null);
        });
      return () => {
        cancelled = true;
        unsubInner();
      };
    },

    subscribeAttendanceSummary(
      pin: string,
      onChange: (summary: PublicAttendanceSummary) => void,
    ): UnsubscribeFn {
      const db = requireDb();
      let unsubInner: UnsubscribeFn = () => {};
      let cancelled = false;
      void ensureAnonymousAuth()
        .then(() => {
          if (cancelled) return;
          unsubInner = onSnapshot(
            doc(db, 'sessions', pin, 'public', 'attendanceSummary'),
            (snap) => {
              if (cancelled) return;
              if (!snap.exists()) {
                onChange({ count: 0, recentNicknames: [] });
                return;
              }
              const raw = snap.data();
              const count =
                typeof raw?.count === 'number' && Number.isFinite(raw.count) ? raw.count : 0;
              const recentNicknames = Array.isArray(raw?.recentNicknames)
                ? raw.recentNicknames.slice(0, 8).map((item: Record<string, unknown>) => ({
                    no: String(item?.no ?? ''),
                    nickname: String(item?.nickname ?? ''),
                    joinedAt: toMillis(item?.joinedAt),
                  }))
                : [];
              onChange({ count, recentNicknames });
            },
            () => {
              if (!cancelled) onChange({ count: 0, recentNicknames: [] });
            },
          );
        })
        .catch(() => {
          if (!cancelled) onChange({ count: 0, recentNicknames: [] });
        });
      return () => {
        cancelled = true;
        unsubInner();
      };
    },

    async sendStageHeartbeat(pin: string, deviceId: string): Promise<void> {
      const uid = await ensureAnonymousAuth();
      const db = requireDb();
      await setDoc(doc(db, 'sessions', pin, 'presence', uid), {
        deviceId: deviceId || uid,
        role: 'stage',
        lastSeen: Timestamp.now(),
      });
    },
  };
}

export function createFirestoreStudentSync(): StudentSyncClient {
  return {
    mode: 'firebase',

    async joinSession(
      pin: string,
      profile: { sid: string; no: string; nickname: string },
    ): Promise<{ session: SessionDoc; attendance: AttendanceDoc }> {
      const uid = await ensureAnonymousAuth();
      const db = requireDb();
      const snap = await getDoc(doc(db, 'sessions', pin));
      if (!snap.exists()) {
        throw new Error('ไม่พบรหัสห้องเรียนนี้');
      }
      const session = mapSessionData(snap.data());
      if (session.status !== 'active' || session.expiresAt <= Date.now()) {
        throw new Error('ห้องเรียนนี้ปิดหรือหมดเวลาแล้ว');
      }

      const attendance: AttendanceDoc = {
        sid: uid,
        no: profile.no.trim().slice(0, 10),
        nickname: profile.nickname.trim().slice(0, 40),
        joinedAt: Date.now(),
        status: 'present',
      };
      await setDoc(doc(db, 'sessions', pin, 'attendance', uid), attendance);
      return { session, attendance };
    },

    subscribeSession(pin: string, onChange: (session: SessionDoc | null) => void): UnsubscribeFn {
      const db = requireDb();
      let unsubInner: UnsubscribeFn = () => {};
      let cancelled = false;
      void ensureAnonymousAuth()
        .then(() => {
          if (cancelled) return;
          unsubInner = onSnapshot(
            doc(db, 'sessions', pin),
            (snap) => {
              if (cancelled) return;
              onChange(snap.exists() ? mapSessionData(snap.data()) : null);
            },
            () => {
              if (!cancelled) onChange(null);
            },
          );
        })
        .catch(() => {
          if (!cancelled) onChange(null);
        });
      return () => {
        cancelled = true;
        unsubInner();
      };
    },

    async submitTrafficLight(
      pin: string,
      _sid: string,
      vote: TrafficLightVote,
      resetNonce: number,
    ): Promise<void> {
      const uid = await ensureAnonymousAuth();
      const db = requireDb();
      await setDoc(doc(db, 'sessions', pin, 'responses', 'traffic_light', 'submissions', uid), {
        sid: uid,
        actId: 'traffic_light',
        answer: vote,
        isApproved: true,
        resetNonce,
        ts: Date.now(),
      });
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
      const uid = await ensureAnonymousAuth();
      const db = requireDb();
      await setDoc(doc(db, 'sessions', pin, 'responses', cleanActId, 'submissions', uid), {
        sid: uid,
        actId: cleanActId,
        answer: cleanAnswer,
        isApproved: true,
        resetNonce: Number.isInteger(resetNonce) ? resetNonce : 0,
        ts: Date.now(),
      });
    },

    async clearActivityResponse(pin: string, actId: string, _sid: string): Promise<void> {
      const cleanActId = normalizeActivityId(actId);
      const uid = await ensureAnonymousAuth();
      const db = requireDb();
      await deleteDoc(doc(db, 'sessions', pin, 'responses', cleanActId, 'submissions', uid));
    },

    async sendStudentHeartbeat(pin: string, _sid: string): Promise<void> {
      const uid = await ensureAnonymousAuth();
      const db = requireDb();
      await setDoc(doc(db, 'sessions', pin, 'presence', uid), {
        deviceId: uid,
        role: 'student',
        lastSeen: Timestamp.now(),
      });
    },
  };
}
