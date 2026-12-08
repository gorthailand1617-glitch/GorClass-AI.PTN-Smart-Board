import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  type SnapshotEntry = {
    path: string;
    next: (snap: any) => void;
    error?: (err: unknown) => void;
    unsubscribed: boolean;
  };

  const firestoreState = {
    authShouldFail: false,
    uid: 'fb-uid-1',
    snapshots: [] as SnapshotEntry[],
    setDocCalls: [] as Array<{ path: string; data: unknown; opts?: unknown }>,
    updateDocCalls: [] as Array<{ path: string; data: unknown }>,
    deleteDocCalls: [] as string[],
    getDocsResults: new Map<string, Array<{ ref: { path: string }; data: () => any }>>(),
    batchCommits: [] as Array<string[]>,
  };

  const supabaseState = {
    uid: 'sb-uid-1',
    client: null as any,
  };

  return { firestoreState, supabaseState };
});

vi.mock('firebase/firestore', () => {
  const { firestoreState } = mocks;
  return {
    Timestamp: {
      fromMillis: (ms: number) => ({ toMillis: () => ms }),
      now: () => ({ toMillis: () => Date.now() }),
    },
    doc: (_db: unknown, ...segments: string[]) => ({ path: segments.join('/') }),
    collection: (_db: unknown, ...segments: string[]) => ({ path: segments.join('/') }),
    onSnapshot: (
      ref: { path: string },
      onNext: (snap: any) => void,
      onError?: (err: unknown) => void,
    ) => {
      const entry = {
        path: ref.path,
        next: onNext,
        error: onError,
        unsubscribed: false,
      };
      firestoreState.snapshots.push(entry);
      return () => {
        entry.unsubscribed = true;
      };
    },
    setDoc: async (ref: { path: string }, data: unknown, opts?: unknown) => {
      firestoreState.setDocCalls.push({ path: ref.path, data, opts });
    },
    updateDoc: async (ref: { path: string }, data: unknown) => {
      firestoreState.updateDocCalls.push({ path: ref.path, data });
    },
    deleteDoc: async (ref: { path: string }) => {
      firestoreState.deleteDocCalls.push(ref.path);
    },
    getDoc: async () => ({ exists: () => false, data: () => ({}) }),
    getDocs: async (ref: { path: string }) => {
      const docs = firestoreState.getDocsResults.get(ref.path) ?? [];
      return {
        empty: docs.length === 0,
        docs,
      };
    },
    writeBatch: () => {
      const deletes: string[] = [];
      return {
        delete: (ref: { path: string }) => {
          deletes.push(ref.path);
        },
        commit: async () => {
          firestoreState.batchCommits.push(deletes);
        },
      };
    },
  };
});

vi.mock('../lib/firebase', () => {
  const { firestoreState } = mocks;
  return {
    isFirebaseConfigured: () => true,
    getFirebaseServices: () => ({ app: {}, db: { __mockDb: true }, auth: {} }),
    ensureAnonymousAuth: async () => {
      if (firestoreState.authShouldFail) {
        throw new Error('Auth failed');
      }
      return firestoreState.uid;
    },
  };
});

vi.mock('../lib/supabase', () => {
  const { supabaseState } = mocks;
  return {
    isSupabaseConfigured: () => Boolean(supabaseState.client),
    getSupabaseClient: () => supabaseState.client,
    ensureSupabaseAnonymousAuth: async () => supabaseState.uid,
  };
});

import {
  clearLocalSyncMemoryForTests,
  createLocalControllerSync,
  createLocalStudentSync,
} from '../services/sync/localSyncAdapter';
import {
  createLanControllerSync,
  createLanStudentSync,
  getLanWsUrl,
  isLanWsConfigured,
  setLanWsUrl,
  type WebSocketCtor,
  type WebSocketLike,
} from '../services/sync/lanWsSyncAdapter';
import {
  createFirestoreControllerSync,
  createFirestoreStageSync,
  createFirestoreStudentSync,
} from '../services/sync/firestoreSyncAdapter';
import {
  createSupabaseControllerSync,
  createSupabaseStageSync,
  createSupabaseStudentSync,
} from '../services/sync/supabaseSyncAdapter';
import type {
  PrivateTeacherDoc,
  PublicAttendanceSummary,
  ResponseDoc,
  SessionDoc,
  StageState,
} from '../types';

const flushMicrotasks = async (cycles = 4) => {
  for (let i = 0; i < cycles; i += 1) {
    await Promise.resolve();
  }
};

describe('Phase 1B: localSyncAdapter parity & validation', () => {
  beforeEach(() => {
    clearLocalSyncMemoryForTests();
  });

  it('preserves valid mini_board data URLs > 500 chars and rejects invalid/oversized payloads', async () => {
    const ctrl = createLocalControllerSync();
    const stu = createLocalStudentSync();
    await ctrl.createOrResumeSession({ pin: '1234', title: 'Local Test' });
    await stu.joinSession('1234', { sid: 's1', no: '1', nickname: 'Alice' });

    const validDrawing = `data:image/png;base64,${'A'.repeat(1200)}`;
    await stu.submitActivityResponse('1234', 'mini_board', 's1', validDrawing, 2.7);

    let received: ResponseDoc[] = [];
    const unsub = ctrl.subscribeActivityResponses('1234', (rows) => {
      received = rows;
    });
    expect(received).toHaveLength(1);
    expect(received[0].answer).toBe(validDrawing);
    expect(received[0].answer.length).toBeGreaterThan(500);
    expect(received[0].resetNonce).toBe(0);

    await expect(
      stu.submitActivityResponse('1234', 'mini_board', 's1', 'data:image/svg+xml;base64,PHN2Zz4='),
    ).rejects.toThrow();

    const oversized = `data:image/webp;base64,${'B'.repeat(45_000)}`;
    await expect(stu.submitActivityResponse('1234', 'mini_board', 's1', oversized)).rejects.toThrow();
    unsub();
  });

  it('normalizes >64-char actId and sid before lock checks and map key creation, and keeps hand_raise unlocked', async () => {
    const ctrl = createLocalControllerSync();
    const stu = createLocalStudentSync();
    await ctrl.createOrResumeSession({ pin: '2222', title: 'Lock Test' });
    await stu.joinSession('2222', { sid: 's1', no: '1', nickname: 'Bob' });

    const longActId = `  ${'x'.repeat(80)}  `;
    const normalizedActId = 'x'.repeat(64);
    const longSid = `  ${'s'.repeat(70)}  `;
    const normalizedSid = 's'.repeat(64);

    await stu.submitActivityResponse('2222', longActId, longSid, 'hello', 3);

    let rows: ResponseDoc[] = [];
    const unsub = ctrl.subscribeActivityResponses('2222', (r) => {
      rows = r;
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].actId).toBe(normalizedActId);
    expect(rows[0].sid).toBe(normalizedSid);

    await ctrl.clearActivityResponses('2222', `  ${'x'.repeat(90)} `, ` ${'s'.repeat(80)} `);
    expect(rows).toHaveLength(0);

    await expect(stu.submitActivityResponse('2222', '   ', 's1', 'hi')).rejects.toThrow();
    await expect(stu.submitActivityResponse('2222', 'poll:1', '   ', 'hi')).rejects.toThrow();
    await expect(stu.clearActivityResponse('2222', '   ', 's1')).rejects.toThrow();

    // Lock session: non-hand_raise fails, hand_raise (even with whitespace) succeeds
    await ctrl.setLocked('2222', true);
    await expect(stu.submitActivityResponse('2222', 'poll:1', 's1', 'A')).rejects.toThrow();
    await stu.submitActivityResponse('2222', '  hand_raise  ', 's1', 'question');
    expect(rows).toHaveLength(1);
    expect(rows[0].actId).toBe('hand_raise');

    await stu.clearActivityResponse('2222', '  hand_raise  ', 's1');
    expect(rows).toHaveLength(0);
    unsub();
  });
});

describe('Phase 1B: lanWsSyncAdapter storage resilience, URL guard & WebSocket recovery', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('survives throwing localStorage/sessionStorage and empty window.location.host', async () => {
    const throwingStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    vi.stubGlobal('window', {
      location: { protocol: 'http:', host: '', search: '' },
      localStorage: throwingStorage,
      sessionStorage: throwingStorage,
    });

    expect(getLanWsUrl()).toBe('ws://127.0.0.1:4173/ws');
    expect(setLanWsUrl('ws://192.168.1.50:4173/ws')).toBe(false);
    expect(isLanWsConfigured()).toBe(false);

    const ctrl = createLanControllerSync('ws://127.0.0.1:4173/ws');
    await expect(ctrl.getTeacherId()).resolves.toMatch(/^teacher-lan-/);
    ctrl.closeConnection();

    // Student sync survives throwing sessionStorage during joinSession
    let sendCount = 0;
    const MockWs = class implements WebSocketLike {
      readyState = 1;
      private listeners = new Map<string, Set<(ev: any) => void>>();
      constructor(_url: string) {
        queueMicrotask(() => {
          this.listeners.get('open')?.forEach((fn) => fn({}));
        });
      }
      addEventListener(type: string, fn: (ev: any) => void) {
        let set = this.listeners.get(type);
        if (!set) {
          set = new Set();
          this.listeners.set(type, set);
        }
        set.add(fn);
      }
      removeEventListener(type: string, fn: (ev: any) => void) {
        this.listeners.get(type)?.delete(fn);
      }
      send(raw: string) {
        sendCount += 1;
        const msg = JSON.parse(raw);
        queueMicrotask(() => {
          this.listeners.get('message')?.forEach((fn) =>
            fn({
              data: JSON.stringify({
                type: 'res',
                reqId: msg.reqId,
                data: {
                  session: { pin: '4455', status: 'active' },
                  attendance: { sid: 's1', no: '1', nickname: 'N', joinedAt: 1, status: 'present' },
                  studentToken: 'tok-123',
                },
              }),
            }),
          );
        });
      }
      close() {
        this.readyState = 3;
      }
    } as unknown as WebSocketCtor;

    const stu = createLanStudentSync('ws://127.0.0.1:4173/ws', MockWs);
    const joined = await stu.joinSession('4455', { sid: 's1', no: '1', nickname: 'N' });
    expect(joined.attendance.sid).toBe('s1');
    expect(sendCount).toBe(1);
    stu.closeConnection();
  });

  it('recovers when WebSocket constructor throws synchronously and rejects pending requests on close', async () => {
    let attempt = 0;
    const RecoveringWs = class implements WebSocketLike {
      readyState = 1;
      private listeners = new Map<string, Set<(ev: any) => void>>();
      constructor(_url: string) {
        attempt += 1;
        if (attempt === 1) {
          throw new Error('Sync socket construction failed');
        }
        queueMicrotask(() => {
          this.listeners.get('open')?.forEach((fn) => fn({}));
        });
      }
      addEventListener(type: string, fn: (ev: any) => void) {
        let set = this.listeners.get(type);
        if (!set) {
          set = new Set();
          this.listeners.set(type, set);
        }
        set.add(fn);
      }
      removeEventListener(type: string, fn: (ev: any) => void) {
        this.listeners.get(type)?.delete(fn);
      }
      send(raw: string) {
        const msg = JSON.parse(raw);
        if (msg.action === 'get_session') {
          queueMicrotask(() => {
            this.listeners.get('message')?.forEach((fn) =>
              fn({
                data: JSON.stringify({
                  type: 'res',
                  reqId: msg.reqId,
                  data: { session: { pin: '9988', status: 'active' } },
                }),
              }),
            );
          });
        }
        // Leave heartbeat unresolved to test closeConnection rejecting pending requests
      }
      close() {
        this.readyState = 3;
      }
    } as unknown as WebSocketCtor;

    const ctrl = createLanControllerSync('ws://127.0.0.1:4173/ws', RecoveringWs);
    // First call fails synchronously in WebSocket constructor
    await expect(ctrl.getSession('9988')).rejects.toThrow('Sync socket construction failed');
    // Second call recovers (connectPromise was reset, not deadlocked)
    const session = await ctrl.getSession('9988');
    expect(session?.pin).toBe('9988');

    const pendingHeartbeat = ctrl.sendHeartbeat('9988', 'dev-1');
    await flushMicrotasks();
    ctrl.closeConnection();
    await expect(pendingHeartbeat).rejects.toThrow('LAN WebSocket connection closed');
  });

  it('blocks mixed-content non-loopback ws:// on https pages', async () => {
    vi.stubGlobal('window', {
      location: { protocol: 'https:', host: 'app.example.com', search: '' },
    });
    const ctrl = createLanControllerSync('ws://192.168.1.50:4173/ws');
    await expect(ctrl.getSession('1111')).rejects.toThrow(/Mixed Content/i);
    ctrl.closeConnection();
  });
});

describe('Phase 1B: firestoreSyncAdapter parity & bug fixes', () => {
  beforeEach(() => {
    mocks.firestoreState.authShouldFail = false;
    mocks.firestoreState.uid = 'fb-uid-1';
    mocks.firestoreState.snapshots = [];
    mocks.firestoreState.setDocCalls = [];
    mocks.firestoreState.updateDocCalls = [];
    mocks.firestoreState.deleteDocCalls = [];
    mocks.firestoreState.getDocsResults = new Map();
    mocks.firestoreState.batchCommits = [];
  });

  it('subscribes to static + dynamic board actIds, sorts by ts, and reconciles added/removed items', async () => {
    const ctrl = createFirestoreControllerSync();
    const received: ResponseDoc[][] = [];
    const unsub = ctrl.subscribeActivityResponses('7777', (rows) => {
      received.push(rows);
    });
    await flushMicrotasks();

    const snapPaths = mocks.firestoreState.snapshots.map((s) => s.path);
    expect(snapPaths).toContain('sessions/7777');
    expect(snapPaths).toContain('sessions/7777/responses/hand_raise/submissions');
    expect(snapPaths).toContain('sessions/7777/responses/mini_board/submissions');
    expect(snapPaths).toContain('sessions/7777/responses/exit_ticket/submissions');

    const sessionSnap = mocks.firestoreState.snapshots.find((s) => s.path === 'sessions/7777')!;
    sessionSnap.next({
      exists: () => true,
      data: () => ({
        stage: {
          widget: 'canvas',
          payload: {
            kind: 'canvas',
            data: {
              activePageIndex: 0,
              pages: [
                {
                  id: 'page-alpha',
                  items: [
                    { id: 'poll-1', type: 'poll' },
                    { id: 'cw-1', type: 'comment_wall' },
                    { id: 'buzz-1', type: 'buzzer' },
                  ],
                },
              ],
            },
          },
        },
      }),
    });

    const pollSnap = mocks.firestoreState.snapshots.find(
      (s) => s.path === 'sessions/7777/responses/poll:poll-1/submissions',
    );
    const stickySnap = mocks.firestoreState.snapshots.find(
      (s) => s.path === 'sessions/7777/responses/sticky:page-alpha/submissions',
    );
    const handSnap = mocks.firestoreState.snapshots.find(
      (s) => s.path === 'sessions/7777/responses/hand_raise/submissions',
    );
    expect(pollSnap).toBeDefined();
    expect(stickySnap).toBeDefined();
    expect(
      mocks.firestoreState.snapshots.some(
        (s) => s.path === 'sessions/7777/responses/dotvote:page-alpha/submissions',
      ),
    ).toBe(true);
    expect(
      mocks.firestoreState.snapshots.some(
        (s) => s.path === 'sessions/7777/responses/comment:cw-1/submissions',
      ),
    ).toBe(true);
    expect(
      mocks.firestoreState.snapshots.some(
        (s) => s.path === 'sessions/7777/responses/buzzer:buzz-1/submissions',
      ),
    ).toBe(true);

    pollSnap!.next({
      docs: [{ id: 'stu-2', data: () => ({ sid: 'stu-2', answer: 'B', ts: 200 }) }],
    });
    handSnap!.next({
      docs: [{ id: 'stu-1', data: () => ({ answer: 'raised', ts: 100 }) }],
    });

    const latest = received[received.length - 1];
    expect(latest.map((r) => [r.actId, r.sid, r.ts])).toEqual([
      ['hand_raise', 'stu-1', 100],
      ['poll:poll-1', 'stu-2', 200],
    ]);

    // Removing poll-1 from stage unsubscribes poll:poll-1 listener and removes its rows
    sessionSnap.next({
      exists: () => true,
      data: () => ({
        stage: {
          widget: 'canvas',
          payload: {
            kind: 'canvas',
            data: { activePageIndex: 0, pages: [{ id: 'page-alpha', items: [] }] },
          },
        },
      }),
    });
    expect(pollSnap!.unsubscribed).toBe(true);
    expect(received[received.length - 1].map((r) => r.actId)).toEqual(['hand_raise']);

    unsub();
    expect(mocks.firestoreState.snapshots.every((s) => s.unsubscribed)).toBe(true);
  });

  it('calls onChange(null) on auth/snapshot errors and mirrors attendanceSummary to Stage', async () => {
    mocks.firestoreState.authShouldFail = true;
    const ctrl = createFirestoreControllerSync();
    const stage = createFirestoreStageSync();

    let sessVal: SessionDoc | null | undefined = undefined;
    const unsubSess = ctrl.subscribeSession('8888', (s) => {
      sessVal = s;
    });
    let privVal: PrivateTeacherDoc | null | undefined = undefined;
    const unsubPriv = ctrl.subscribePrivateData('8888', 't1', (p) => {
      privVal = p;
    });
    await flushMicrotasks();
    expect(sessVal).toBeNull();
    expect(privVal).toBeNull();
    unsubSess();
    unsubPriv();

    // Snapshot error fallback
    mocks.firestoreState.authShouldFail = false;
    mocks.firestoreState.snapshots = [];
    let stageSummary: PublicAttendanceSummary | null = null;
    const unsubStageSum = stage.subscribeAttendanceSummary('8888', (sum) => {
      stageSummary = sum;
    });
    const unsubAtt = ctrl.subscribeAttendance('8888', () => {});
    await flushMicrotasks();

    const attSnap = mocks.firestoreState.snapshots.find(
      (s) => s.path === 'sessions/8888/attendance',
    )!;
    const stageSumSnap = mocks.firestoreState.snapshots.find(
      (s) => s.path === 'sessions/8888/public/attendanceSummary',
    )!;

    const rows = Array.from({ length: 10 }, (_, i) => ({
      data: () => ({ sid: `s${i}`, no: `${i + 1}`, nickname: `N${i}`, joinedAt: 1000 + i }),
    }));
    attSnap.next({ docs: rows });
    // Re-emitting identical attendance rows does not write duplicate attendanceSummary
    attSnap.next({ docs: rows });
    expect(mocks.firestoreState.setDocCalls).toHaveLength(1);
    const written = mocks.firestoreState.setDocCalls[0];
    expect(written.path).toBe('sessions/8888/public/attendanceSummary');
    expect((written.data as PublicAttendanceSummary).count).toBe(10);
    expect((written.data as PublicAttendanceSummary).recentNicknames).toHaveLength(8);
    expect((written.data as PublicAttendanceSummary).recentNicknames[0].nickname).toBe('N9');

    stageSumSnap.next({ exists: () => true, data: () => written.data });
    expect(stageSummary).toEqual(written.data);

    stageSumSnap.error?.(new Error('permission-denied'));
    expect(stageSummary).toEqual({ count: 0, recentNicknames: [] });

    unsubAtt();
    unsubStageSum();
  });

  it('validates mini_board > 500 chars and chunks clearActivityResponses in batches of 450', async () => {
    const ctrl = createFirestoreControllerSync();
    const stu = createFirestoreStudentSync();

    const bigBoard = `data:image/jpeg;base64,${'C'.repeat(900)}`;
    await stu.submitActivityResponse('9090', `  ${'z'.repeat(80)} `, 'ignored', 'abc', 1.2);
    await stu.submitActivityResponse('9090', 'mini_board', 'ignored', bigBoard, 2);

    expect(mocks.firestoreState.setDocCalls[0].path).toBe(
      `sessions/9090/responses/${'z'.repeat(64)}/submissions/fb-uid-1`,
    );
    expect((mocks.firestoreState.setDocCalls[0].data as any).resetNonce).toBe(0);
    expect((mocks.firestoreState.setDocCalls[1].data as any).answer).toBe(bigBoard);

    await expect(
      stu.submitActivityResponse('9090', 'mini_board', 'ignored', 'invalid-url'),
    ).rejects.toThrow();

    const manyDocs = Array.from({ length: 950 }, (_, i) => ({
      ref: { path: `sessions/9090/responses/hand_raise/submissions/s-${i}` },
      data: () => ({}),
    }));
    mocks.firestoreState.getDocsResults.set(
      'sessions/9090/responses/hand_raise/submissions',
      manyDocs,
    );
    await ctrl.clearActivityResponses('9090', `  hand_raise  `);
    expect(mocks.firestoreState.batchCommits.map((b) => b.length)).toEqual([450, 450, 50]);
  });
});

describe('Phase 1B: supabaseSyncAdapter parity & resilience', () => {
  afterEach(() => {
    vi.useRealTimers();
    mocks.supabaseState.client = null;
  });

  function createMockSupabase() {
    const channelHandlers: Array<{
      name: string;
      pgHandlers: Array<(payload: any) => void>;
      statusCb?: (status: string) => void;
    }> = [];
    const rpcCalls: Array<{ fn: string; args: any }> = [];
    const upsertCalls: Array<{ table: string; payload: any }> = [];
    const updateCalls: Array<{ table: string; payload: any }> = [];
    const deleteCalls: Array<{ table: string; filters: Array<[string, any]> }> = [];

    let privateSelectCount = 0;
    let privateRow: any = {
      pin: '3344',
      tid: 'sb-uid-1',
      notes: 'old',
      answer_key: 'A',
      ai_summary: '',
      traffic_light_stats: { green: 4, yellow: 2, red: 1, total: 7, resetNonce: 3 },
      hand_queue: [],
      updated_at: '2026-01-01T00:00:00.000Z',
    };
    let privateSelectErrorFirst = false;
    let rpcSessionQueue: any[] = [];
    let rpcAttSummary: any = {
      count: 3,
      recentNicknames: [{ no: '1', nickname: 'May', joinedAt: 1000 }],
    };

    const sb = {
      channel: (name: string) => {
        const rec: (typeof channelHandlers)[number] = { name, pgHandlers: [] };
        channelHandlers.push(rec);
        const ch: any = {
          on: (_type: string, _filter: any, cb: (payload: any) => void) => {
            if (_type === 'postgres_changes') rec.pgHandlers.push(cb);
            return ch;
          },
          subscribe: (cb?: (status: string) => void) => {
            rec.statusCb = cb;
            return ch;
          },
          send: async () => ({}),
        };
        return ch;
      },
      removeChannel: async () => ({}),
      rpc: async (fn: string, args: any) => {
        rpcCalls.push({ fn, args });
        if (fn === 'get_attendance_summary') {
          return { data: rpcAttSummary, error: null };
        }
        if (fn === 'lookup_session_by_pin') {
          const next = rpcSessionQueue.length > 0 ? rpcSessionQueue.shift() : null;
          return { data: next, error: null };
        }
        return { data: null, error: null };
      },
      from: (table: string) => {
        const filters: Array<[string, any]> = [];
        const makeDeleteChain = () => {
          const chain: any = {
            eq: (col: string, val: any) => {
              filters.push([col, val]);
              return chain;
            },
            then: (resolve: (v: any) => void) => {
              deleteCalls.push({ table, filters: [...filters] });
              resolve({ error: null });
            },
          };
          return chain;
        };
        return {
          select: (_cols?: string) => {
            const chain: any = {
              eq: (col: string, val: any) => {
                filters.push([col, val]);
                return chain;
              },
              neq: (col: string, val: any) => {
                filters.push([`neq:${col}`, val]);
                return chain;
              },
              order: () => chain,
              maybeSingle: async () => {
                if (table === 'session_private') {
                  privateSelectCount += 1;
                  if (privateSelectErrorFirst && privateSelectCount === 1) {
                    return { data: null, error: { message: 'transient' } };
                  }
                  return { data: privateRow, error: null };
                }
                if (table === 'sessions') {
                  return {
                    data: {
                      stage: {
                        widget: 'welcome',
                        payload: { kind: 'welcome', data: { title: 't', subtitle: 's' } },
                        isBlackout: false,
                        blackoutMessage: 'm',
                        isRevealed: false,
                        trafficResetNonce: 0,
                        updatedAt: 100,
                      },
                    },
                    error: null,
                  };
                }
                return { data: null, error: null };
              },
              then: (resolve: (v: any) => void) => {
                resolve({ data: [], error: null });
              },
            };
            return chain;
          },
          upsert: (payload: any) => {
            upsertCalls.push({ table, payload });
            if (table === 'session_private') {
              privateRow = {
                ...privateRow,
                ...payload,
                traffic_light_stats: payload.traffic_light_stats ?? privateRow.traffic_light_stats,
              };
            }
            return {
              select: () => ({
                single: async () => ({ data: privateRow, error: null }),
              }),
              then: (resolve: (v: any) => void) => resolve({ error: null }),
            };
          },
          update: (payload: any) => ({
            eq: async () => {
              updateCalls.push({ table, payload });
              return { error: null };
            },
          }),
          delete: () => makeDeleteChain(),
        };
      },
    };

    return {
      sb,
      channelHandlers,
      rpcCalls,
      upsertCalls,
      updateCalls,
      deleteCalls,
      setPrivateSelectErrorFirst: (v: boolean) => {
        privateSelectErrorFirst = v;
      },
      setRpcSessionQueue: (q: any[]) => {
        rpcSessionQueue = q;
      },
      getPrivateSelectCount: () => privateSelectCount,
    };
  }

  it('savePrivateData preserves traffic_light_stats, clamps fields/scores, and retries subscribePrivateData', async () => {
    vi.useFakeTimers();
    const mock = createMockSupabase();
    mock.setPrivateSelectErrorFirst(true);
    mocks.supabaseState.client = mock.sb;

    const ctrl = createSupabaseControllerSync();
    const received: Array<PrivateTeacherDoc | null> = [];
    const unsub = ctrl.subscribePrivateData('3344', 'sb-uid-1', (priv) => {
      received.push(priv);
    });

    // Initial fetch failed -> retry scheduled at 500ms
    await flushMicrotasks();
    expect(received).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(500);
    await flushMicrotasks();
    expect(received).toHaveLength(1);
    expect(received[0]?.trafficLightStats).toMatchObject({ green: 4, yellow: 2, red: 1, total: 7 });

    // savePrivateData uses cached stats, clamps notes/scores, and notifies listeners
    await ctrl.savePrivateData('3344', 'sb-uid-1', {
      notes: 'N'.repeat(6000),
      answerKey: 'K'.repeat(2500),
      scores: { s1: 99999, s2: -50000, s3: 12.9, bad: Number.NaN },
    });
    const lastUpsert = mock.upsertCalls[mock.upsertCalls.length - 1];
    expect(lastUpsert.payload.notes).toHaveLength(5000);
    expect(lastUpsert.payload.answer_key).toHaveLength(2000);
    expect(lastUpsert.payload.traffic_light_stats).toEqual({
      green: 4,
      yellow: 2,
      red: 1,
      total: 7,
      resetNonce: 3,
      scores: { s1: 9999, s2: -9999, s3: 12 },
    });
    expect(received).toHaveLength(2);
    expect(received[1]?.scores).toEqual({ s1: 9999, s2: -9999, s3: 12 });
    unsub();

    // Also verify cache miss queries session_private once to preserve stats
    const ctrl2 = createSupabaseControllerSync();
    await ctrl2.savePrivateData('3344', 'sb-uid-1', { scores: { s9: 5 } });
    const upsert2 = mock.upsertCalls[mock.upsertCalls.length - 1];
    expect(upsert2.payload.traffic_light_stats.green).toBe(4);
    expect(upsert2.payload.traffic_light_stats.scores).toEqual({ s9: 5 });
  });

  it('resetTrafficLight cancels pending debounced stage writes before updating DB and deleting votes', async () => {
    vi.useFakeTimers();
    const mock = createMockSupabase();
    mocks.supabaseState.client = mock.sb;
    const ctrl = createSupabaseControllerSync();

    const debouncedStage: StageState = {
      widget: 'prompt',
      payload: {
        kind: 'prompt',
        data: { title: 'Quiz', question: 'Q?', answerPreview: 'SECRET' },
      },
      isBlackout: false,
      blackoutMessage: 'Wait',
      isRevealed: false,
      trafficResetNonce: 1,
      updatedAt: 500,
    };

    await ctrl.updateStage('3344', debouncedStage);
    expect(mock.updateCalls).toHaveLength(0);

    await ctrl.resetTrafficLight('3344', 2);

    // Debounced timer was cancelled so advancing timers does NOT trigger a stale update overwrite
    await vi.advanceTimersByTimeAsync(1000);
    expect(mock.updateCalls).toHaveLength(1);
    const updatedStage = mock.updateCalls[0].payload.stage as StageState;
    expect(updatedStage.widget).toBe('prompt');
    expect(updatedStage.trafficResetNonce).toBe(2);
    // Sanitized: unrevealed answerPreview was stripped
    if (updatedStage.payload.kind === 'prompt') {
      expect(updatedStage.payload.data.answerPreview).toBeUndefined();
    }
    expect(mock.deleteCalls).toHaveLength(1);
    expect(mock.deleteCalls[0].filters).toContainEqual(['act_id', 'traffic_light']);
  });

  it('filters irrelevant realtime act_id events, polls Stage attendance summary, retries null Stage session, and validates mini_board', async () => {
    vi.useFakeTimers();
    const mock = createMockSupabase();
    mocks.supabaseState.client = mock.sb;

    const ctrl = createSupabaseControllerSync();
    const stage = createSupabaseStageSync();
    const stu = createSupabaseStudentSync();

    const unsubTraffic = ctrl.subscribeTrafficLight('3344', 0, () => {});
    const unsubActs = ctrl.subscribeActivityResponses('3344', () => {});
    await flushMicrotasks();

    const trafficCh = mock.channelHandlers.find((c) => c.name.startsWith('ctrl-traffic-'))!;
    const actsCh = mock.channelHandlers.find((c) => c.name.startsWith('ctrl-acts-'))!;

    const beforeRpc = mock.rpcCalls.length;
    // Irrelevant events ignored
    trafficCh.pgHandlers[0]({ eventType: 'INSERT', new: { act_id: 'hand_raise' } });
    actsCh.pgHandlers[0]({ eventType: 'INSERT', new: { act_id: 'traffic_light' } });
    // Relevant & DELETE without act_id trigger refresh; SUBSCRIBED triggers refresh
    trafficCh.statusCb?.('SUBSCRIBED');
    actsCh.pgHandlers[0]({ eventType: 'DELETE', old: {} });
    await flushMicrotasks();
    expect(mock.rpcCalls.length).toBe(beforeRpc);

    // Stage attendance summary polling every 4s
    const summaries: PublicAttendanceSummary[] = [];
    const unsubAttSum = stage.subscribeAttendanceSummary('3344', (s) => summaries.push(s));
    await flushMicrotasks();
    expect(summaries).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(4000);
    await flushMicrotasks();
    expect(summaries).toHaveLength(2);
    unsubAttSum();
    await vi.advanceTimersByTimeAsync(8000);
    expect(summaries).toHaveLength(2);

    // Stage session bounded retry every 3s while null
    mock.setRpcSessionQueue([
      [],
      [
        {
          pin: '3344',
          cid: 'c1',
          tid: 't1',
          title: 'Loaded',
          status: 'active',
          is_locked: false,
          stage: {
            widget: 'welcome',
            payload: { kind: 'welcome', data: { title: 'Hi', subtitle: 'Sub' } },
            isBlackout: false,
            blackoutMessage: '',
            isRevealed: false,
            trafficResetNonce: 0,
            updatedAt: 1,
          },
          created_at: '2026-01-01T00:00:00.000Z',
          expires_at: '2026-01-02T00:00:00.000Z',
        },
      ],
    ]);
    const stageSessions: Array<SessionDoc | null> = [];
    const unsubStageSess = stage.subscribeSession('3344', (s) => stageSessions.push(s));
    await flushMicrotasks();
    expect(stageSessions[stageSessions.length - 1]).toBeNull();
    await vi.advanceTimersByTimeAsync(3000);
    await flushMicrotasks();
    expect(stageSessions[stageSessions.length - 1]?.title).toBe('Loaded');
    unsubStageSess();

    // Student mini_board validation & actId normalization
    const bigBoard = `data:image/png;base64,${'D'.repeat(800)}`;
    await stu.submitActivityResponse('3344', 'mini_board', 'ignored', bigBoard, 2.5);
    const boardUpsert = mock.upsertCalls[mock.upsertCalls.length - 1];
    expect(boardUpsert.payload.answer).toBe(bigBoard);
    expect(boardUpsert.payload.reset_nonce).toBe(0);

    await expect(
      stu.submitActivityResponse('3344', 'mini_board', 'ignored', 'not-a-data-url'),
    ).rejects.toThrow();

    unsubTraffic();
    unsubActs();
  });
});
