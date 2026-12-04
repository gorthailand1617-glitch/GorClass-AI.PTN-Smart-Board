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
      void ensureAnonymousAuth().then(() => {
        if (cancelled) return;
        unsubInner = onSnapshot(doc(db, 'sessions', pin), (snap) => {
          onChange(snap.exists() ? mapSessionData(snap.data()) : null);
        });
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
      void ensureAnonymousAuth().then(() => {
        if (cancelled) return;
        unsubInner = onSnapshot(doc(db, 'sessions', pin, 'private', tid), (snap) => {
          onChange(snap.exists() ? (snap.data() as PrivateTeacherDoc) : null);
        });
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
      void ensureAnonymousAuth().then(() => {
        if (cancelled) return;
        unsubInner = onSnapshot(collection(db, 'sessions', pin, 'attendance'), (snap) => {
          const rows = snap.docs
            .map((d) => d.data() as AttendanceDoc)
            .sort((a, b) => a.joinedAt - b.joinedAt);
          onChange(rows);
        });
      });
      return () => {
        cancelled = true;
        unsubInner();
      };
    },

    subscribePresence(pin: string, onChange: (rows: PresenceDoc[]) => void): UnsubscribeFn {
      const db = requireDb();
      let unsubInner: UnsubscribeFn = () => {};
      let cancelled = false;
      void ensureAnonymousAuth().then(() => {
        if (cancelled) return;
        unsubInner = onSnapshot(collection(db, 'sessions', pin, 'presence'), (snap) => {
          const rows = snap.docs.map((d) => {
            const raw = d.data();
            return {
              deviceId: String(raw.deviceId ?? d.id),
              role: raw.role as PresenceDoc['role'],
              lastSeen: toMillis(raw.lastSeen),
            };
          });
          onChange(rows);
        });
      });
      return () => {
        cancelled = true;
        unsubInner();
      };
    },

    subscribeTrafficLight(pin, resetNonce, onChange): UnsubscribeFn {
      const db = requireDb();
      let unsubInner: UnsubscribeFn = () => {};
      let cancelled = false;
      void ensureAnonymousAuth().then(() => {
        if (cancelled) return;
        const col = collection(db, 'sessions', pin, 'responses', 'traffic_light', 'submissions');
        unsubInner = onSnapshot(col, (snap) => {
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
        });
      });
      return () => {
        cancelled = true;
        unsubInner();
      };
    },

    subscribeActivityResponses(pin: string, onChange: (rows: ResponseDoc[]) => void): UnsubscribeFn {
      const db = requireDb();
      let unsubInner: UnsubscribeFn = () => {};
      let cancelled = false;
      void ensureAnonymousAuth().then(() => {
        if (cancelled) return;
        const col = collection(db, 'sessions', pin, 'responses', 'hand_raise', 'submissions');
        unsubInner = onSnapshot(col, (snap) => {
          onChange(
            snap.docs.map((d) => {
              const raw = d.data();
              return {
                sid: String(raw.sid ?? d.id),
                actId: String(raw.actId ?? 'hand_raise'),
                answer: String(raw.answer ?? ''),
                isApproved: true,
                resetNonce: Number(raw.resetNonce ?? 0),
                ts: toMillis(raw.ts),
              };
            }),
          );
        });
      });
      return () => {
        cancelled = true;
        unsubInner();
      };
    },

    async clearActivityResponses(pin: string, actId: string, sid?: string): Promise<void> {
      await ensureAnonymousAuth();
      const db = requireDb();
      if (sid) {
        await deleteDoc(doc(db, 'sessions', pin, 'responses', actId, 'submissions', sid));
        return;
      }
      const col = collection(db, 'sessions', pin, 'responses', actId, 'submissions');
      const snap = await getDocs(col);
      if (!snap.empty) {
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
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
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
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
      void ensureAnonymousAuth().then(() => {
        if (cancelled) return;
        unsubInner = onSnapshot(doc(db, 'sessions', pin), (snap) => {
          onChange(snap.exists() ? mapSessionData(snap.data()) : null);
        });
      });
      return () => {
        cancelled = true;
        unsubInner();
      };
    },

    subscribeAttendanceSummary(
      _pin: string,
      onChange: (summary: PublicAttendanceSummary) => void,
    ): UnsubscribeFn {
      // Stage is read-only; under strict Firestore rules attendance rows are readable
      // only by Teacher/own student, so Stage falls back cleanly unless mirrored.
      onChange({ count: 0, recentNicknames: [] });
      return () => {};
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
      void ensureAnonymousAuth().then(() => {
        if (cancelled) return;
        unsubInner = onSnapshot(doc(db, 'sessions', pin), (snap) => {
          onChange(snap.exists() ? mapSessionData(snap.data()) : null);
        });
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
      const uid = await ensureAnonymousAuth();
      const db = requireDb();
      await setDoc(doc(db, 'sessions', pin, 'responses', actId.slice(0, 64), 'submissions', uid), {
        sid: uid,
        actId: actId.slice(0, 64),
        answer: answer.slice(0, 500),
        isApproved: true,
        resetNonce,
        ts: Date.now(),
      });
    },

    async clearActivityResponse(pin: string, actId: string, _sid: string): Promise<void> {
      const uid = await ensureAnonymousAuth();
      const db = requireDb();
      await deleteDoc(doc(db, 'sessions', pin, 'responses', actId.slice(0, 64), 'submissions', uid));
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
