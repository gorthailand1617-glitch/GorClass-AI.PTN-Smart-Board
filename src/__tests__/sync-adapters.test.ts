import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error Node ws module used only in Vitest integration test
import WebSocket from 'ws';
// @ts-expect-error ESM JS server module without d.ts
import { createLanServer } from '../../server/lanServer.mjs';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  buildStageUrl,
  buildStudentJoinUrl,
  getSyncMode,
  setSyncModeOverride,
} from '../services/sync';
import {
  createLanControllerSync,
  createLanStageSync,
  createLanStudentSync,
  deriveLanHttpOrigin,
  isMixedContentLanBlocked,
  isValidWsUrl,
  normalizeLanWsInput,
  setLanWsUrl,
  type WebSocketCtor,
} from '../services/sync/lanWsSyncAdapter';
import type { PublicAttendanceSummary, SessionDoc, TrafficLightStats } from '../types';

const WsCtor = WebSocket as unknown as WebSocketCtor;

function waitFor(ms = 40): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('LAN WebSocket Classroom Server & Sync Adapter', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  it('syncs 3 screens over WebSocket, enforces Teacher-only mutations, strips unrevealed answers, and locks Traffic Light', async () => {
    const lan = createLanServer({ port: 0, host: '127.0.0.1' });
    const port = await lan.listen();
    const wsUrl = `ws://127.0.0.1:${port}/ws`;

    const controller = createLanControllerSync(wsUrl, WsCtor);
    const stage = createLanStageSync(wsUrl, WsCtor);
    const student = createLanStudentSync(wsUrl, WsCtor);

    cleanups.push(async () => {
      controller.closeConnection();
      stage.closeConnection();
      student.closeConnection();
      await lan.close();
    });

    // 1. Controller creates session & saves private notes/answerKey
    const tid = await controller.getTeacherId();
    const session = await controller.createOrResumeSession({
      pin: '5192',
      title: 'LAN Physics Lab',
      durationHours: 1,
    });
    expect(session.pin).toBe('5192');

    await controller.savePrivateData('5192', tid, {
      notes: 'โพยลับ LAN',
      answerKey: 'F = ma',
    });

    // 2. Stage subscribes Read-Only + Public Attendance Summary
    let stageSession: SessionDoc | null = null;
    const readStageSession = (): SessionDoc | null => stageSession;
    let stageSummary: PublicAttendanceSummary = { count: 0, recentNicknames: [] };
    const unsubStageSess = stage.subscribeSession('5192', (s) => {
      stageSession = s;
    });
    const unsubStageAtt = stage.subscribeAttendanceSummary('5192', (sum) => {
      stageSummary = sum;
    });
    await waitFor(60);
    expect(readStageSession()?.pin).toBe('5192');

    // 3. Unauthorized Stage/Student client trying to subscribe `private` or call `update_stage` is rejected
    const rogueWs = new WebSocket(wsUrl);
    await new Promise<void>((resolve) => rogueWs.once('open', () => resolve()));
    const rogueReply = await new Promise<any>((resolve) => {
      rogueWs.once('message', (raw: { toString(): string }) => resolve(JSON.parse(raw.toString())));
      rogueWs.send(
        JSON.stringify({
          reqId: 'rogue-1',
          action: 'subscribe',
          pin: '5192',
          channel: 'private',
          tid,
          teacherToken: 'forged-token',
        }),
      );
    });
    expect(rogueReply.type).toBe('error');
    expect(rogueReply.code).toBe('FORBIDDEN');

    const rogueMutate = await new Promise<any>((resolve) => {
      rogueWs.once('message', (raw: { toString(): string }) => resolve(JSON.parse(raw.toString())));
      rogueWs.send(
        JSON.stringify({
          reqId: 'rogue-2',
          action: 'set_blackout',
          pin: '5192',
          isBlackout: true,
        }),
      );
    });
    expect(rogueMutate.type).toBe('error');
    expect(rogueMutate.code).toBe('FORBIDDEN');
    rogueWs.close();

    // 4. Unrevealed prompt must NOT expose answerPreview to Stage; Reveal reveals it
    await controller.updateStage('5192', {
      ...session.stage,
      widget: 'prompt',
      isRevealed: false,
      payload: {
        kind: 'prompt',
        data: { title: 'Quiz', question: 'Newton 2nd Law?', answerPreview: 'LEAK' },
      },
    });
    await waitFor(60);
    const beforeReveal = readStageSession();
    expect(beforeReveal?.stage.payload.kind).toBe('prompt');
    if (beforeReveal?.stage.payload.kind === 'prompt') {
      expect(beforeReveal.stage.payload.data.answerPreview).toBeUndefined();
    }

    await controller.setReveal('5192', true, 'F = ma');
    await waitFor(60);
    const afterReveal = readStageSession();
    if (afterReveal?.stage.payload.kind === 'prompt') {
      expect(afterReveal.stage.payload.data.answerPreview).toBe('F = ma');
    }

    // 5. Student joins (Auto-Attendance) & votes Traffic Light
    let latestTraffic: TrafficLightStats | null = null;
    const unsubTraffic = controller.subscribeTrafficLight('5192', 0, (st) => {
      latestTraffic = st;
    });
    await waitFor(40);

    await student.joinSession('5192', { sid: 'stu-12', no: '12', nickname: 'ต้นข้าว' });
    await waitFor(60);
    expect(stageSummary.count).toBe(1);
    expect(stageSummary.recentNicknames[0]?.nickname).toBe('ต้นข้าว');
    expect('sid' in (stageSummary.recentNicknames[0] ?? {})).toBe(false);

    // Forged unjoined student or missing studentToken cannot vote Traffic Light
    const rogueVote = await new Promise<any>((resolve) => {
      const ws2 = new WebSocket(wsUrl);
      ws2.once('open', () => {
        ws2.once('message', (raw: { toString(): string }) => {
          ws2.close();
          resolve(JSON.parse(raw.toString()));
        });
        ws2.send(
          JSON.stringify({
            reqId: 'rogue-vote',
            action: 'submit_traffic_light',
            pin: '5192',
            sid: 'stu-12',
            studentToken: 'wrong-token',
            vote: 'red',
          }),
        );
      });
    });
    expect(rogueVote.type).toBe('error');
    expect(rogueVote.code).toBe('UNAUTHORIZED_STUDENT');

    // Spoofing teacher heartbeat without teacherToken is rejected
    const rogueBeat = await new Promise<any>((resolve) => {
      const ws3 = new WebSocket(wsUrl);
      ws3.once('open', () => {
        ws3.once('message', (raw: { toString(): string }) => {
          ws3.close();
          resolve(JSON.parse(raw.toString()));
        });
        ws3.send(
          JSON.stringify({
            reqId: 'rogue-beat',
            action: 'heartbeat',
            pin: '5192',
            role: 'teacher',
            deviceId: 'spoof',
          }),
        );
      });
    });
    expect(rogueBeat.type).toBe('error');
    expect(rogueBeat.code).toBe('FORBIDDEN');

    await student.submitTrafficLight('5192', 'stu-12', 'green', 0);
    await waitFor(60);
    expect(latestTraffic).toMatchObject({ green: 1, total: 1 });

    // 6. Lock blocks student Traffic Light vote
    await controller.setLocked('5192', true);
    await waitFor(40);
    await expect(student.submitTrafficLight('5192', 'stu-12', 'red', 0)).rejects.toThrow();

    // 7. PDPA TTL purge removes expired sessions
    expect(lan.getSessionsCount()).toBe(1);
    const purged = lan.purgeExpiredSessions(Date.now() + 2 * 60 * 60 * 1000);
    expect(purged).toBe(1);
    expect(lan.getSessionsCount()).toBe(0);

    // 8. Infinity durationHours is clamped safely so PDPA expiration cannot be bypassed
    const clampedSession = await controller.createOrResumeSession({
      pin: '6677',
      title: 'Clamp Test',
      durationHours: Number.POSITIVE_INFINITY,
    });
    expect(Number.isFinite(clampedSession.expiresAt)).toBe(true);
    expect(lan.purgeExpiredSessions(Date.now() + 5 * 60 * 60 * 1000)).toBe(1);

    unsubStageSess();
    unsubStageAtt();
    unsubTraffic();
  });

  it('serves /api/lan-info over HTTP, handles malformed URLs safely, and validates ws URLs', async () => {
    const lan = createLanServer({ port: 0, host: '127.0.0.1' });
    const port = await lan.listen();
    cleanups.push(() => lan.close());

    const res = await fetch(`http://127.0.0.1:${port}/api/lan-info`);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { mode: string; wsPath: string; port: number };
    expect(json.mode).toBe('lan');
    expect(json.wsPath).toBe('/ws');
    expect(json.port).toBe(port);

    const badEscape = await fetch(`http://127.0.0.1:${port}/%ZZ`);
    expect(badEscape.status).toBe(400);

    expect(isValidWsUrl('ws://192.168.1.50:4173/ws')).toBe(true);
    expect(isValidWsUrl('wss://school.example.com/ws')).toBe(true);
    expect(isValidWsUrl('ws://user:pass@192.168.1.50:4173/ws')).toBe(false);
    expect(isValidWsUrl('ws://foo bar')).toBe(false);
    expect(isValidWsUrl('http://bad')).toBe(false);
    expect(isSupabaseConfigured()).toBe(false);
    expect(getSyncMode()).toBe('local');
  });

  it('normalizes LAN server inputs safely, detects Mixed Content, and builds Stage/Student sync URLs', () => {
    expect(normalizeLanWsInput('192.168.1.50')).toBe('ws://192.168.1.50:4173/ws');
    expect(normalizeLanWsInput('192.168.1.50:4173')).toBe('ws://192.168.1.50:4173/ws');
    expect(normalizeLanWsInput('http://192.168.1.50:4173')).toBe('ws://192.168.1.50:4173/ws');
    expect(normalizeLanWsInput('https://board.school.ac.th/ws')).toBe(
      'wss://board.school.ac.th/ws',
    );
    expect(normalizeLanWsInput('ws://192.168.1.50:4173/ws')).toBe('ws://192.168.1.50:4173/ws');
    expect(normalizeLanWsInput('wss://board.school.ac.th')).toBe('wss://board.school.ac.th/ws');
    expect(normalizeLanWsInput('javascript:alert(1)')).toBeNull();
    expect(normalizeLanWsInput('javascript:123')).toBeNull();
    expect(normalizeLanWsInput('ftp://192.168.1.50')).toBeNull();
    expect(normalizeLanWsInput('ws://user:secret@192.168.1.50:4173/ws')).toBeNull();
    expect(normalizeLanWsInput('')).toBeNull();

    expect(deriveLanHttpOrigin('ws://192.168.1.50:4173/ws?foo=bar')).toBe(
      'http://192.168.1.50:4173',
    );
    expect(deriveLanHttpOrigin('wss://board.school.ac.th:8443/ws')).toBe(
      'https://board.school.ac.th:8443',
    );
    expect(deriveLanHttpOrigin('ws://user:pass@192.168.1.50:4173/ws')).toBeNull();
    expect(deriveLanHttpOrigin('http://invalid')).toBeNull();

    expect(isMixedContentLanBlocked('ws://192.168.1.50:4173/ws', 'https:')).toBe(true);
    expect(isMixedContentLanBlocked('ws://127.0.0.1:4173/ws', 'https:')).toBe(false);
    expect(isMixedContentLanBlocked('ws://localhost:4173/ws', 'https:')).toBe(false);
    expect(isMixedContentLanBlocked('wss://board.school.ac.th/ws', 'https:')).toBe(false);
    expect(isMixedContentLanBlocked('ws://192.168.1.50:4173/ws', 'http:')).toBe(false);

    // Default local mode without window propagates ?sync=local
    expect(buildStageUrl('1973', 'https://gor-class.vercel.app')).toBe(
      'https://gor-class.vercel.app/stage/1973?sync=local',
    );
    expect(buildStudentJoinUrl('1973', 'https://gor-class.vercel.app')).toBe(
      'https://gor-class.vercel.app/join?pin=1973&sync=local',
    );

    // LAN mode with custom WS propagates ?sync=lan&ws=...
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      location: {
        protocol: 'http:',
        host: '192.168.1.50:4173',
        origin: 'http://192.168.1.50:4173',
        search: '',
      },
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    });
    try {
      setSyncModeOverride('lan');
      setLanWsUrl('ws://192.168.1.50:4173/ws');
      expect(buildStageUrl('1973', 'https://gor-class.vercel.app')).toBe(
        'https://gor-class.vercel.app/stage/1973?sync=lan&ws=ws%3A%2F%2F192.168.1.50%3A4173%2Fws',
      );
      expect(buildStudentJoinUrl('1973', 'https://gor-class.vercel.app')).toBe(
        'https://gor-class.vercel.app/join?pin=1973&sync=lan&ws=ws%3A%2F%2F192.168.1.50%3A4173%2Fws',
      );
      // Same-origin HTTP LAN omits redundant ?ws=
      expect(buildStageUrl('1973', 'http://192.168.1.50:4173')).toBe(
        'http://192.168.1.50:4173/stage/1973?sync=lan',
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
