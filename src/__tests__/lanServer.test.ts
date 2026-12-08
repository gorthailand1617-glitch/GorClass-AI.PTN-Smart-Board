import { afterEach, describe, expect, it } from 'vitest';

const lanServerPath = '../../server/lanServer.mjs';
const wsModuleName = 'ws';
const httpModuleName = 'node:http';
const cryptoModuleName = 'node:crypto';

type WsLike = {
  readyState: number;
  OPEN: number;
  CLOSED: number;
  once: (event: string, listener: (...args: any[]) => void) => void;
  on: (event: string, listener: (...args: any[]) => void) => void;
  send: (data: string) => void;
  close: () => void;
  terminate: () => void;
};

type WsCtorLike = {
  new (url: string, options?: Record<string, unknown>): WsLike;
  OPEN: number;
  CLOSED: number;
};

function waitFor(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function loadDeps() {
  const [{ createLanServer }, wsMod, httpMod, cryptoMod] = await Promise.all([
    import(/* @vite-ignore */ lanServerPath),
    import(/* @vite-ignore */ wsModuleName),
    import(/* @vite-ignore */ httpModuleName),
    import(/* @vite-ignore */ cryptoModuleName),
  ]);
  const WebSocketCtor = (wsMod.default ?? wsMod.WebSocket ?? wsMod) as WsCtorLike;
  return {
    createLanServer: createLanServer as (options?: Record<string, unknown>) => {
      listen: () => Promise<number>;
      close: () => Promise<void>;
      wss: { clients: Set<unknown> };
    },
    WebSocket: WebSocketCtor,
    http: httpMod.default ?? httpMod,
    crypto: cryptoMod.default ?? cryptoMod,
  };
}

function openWs(WebSocketCtor: WsCtorLike, url: string, options?: Record<string, unknown>): Promise<WsLike> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocketCtor(url, options);
    ws.once('open', () => resolve(ws));
    ws.once('error', (err: unknown) => reject(err));
  });
}

function sendReq(ws: WsLike, payload: Record<string, unknown>): Promise<any> {
  return new Promise((resolve, reject) => {
    const onMessage = (raw: { toString(): string }) => {
      const msg = JSON.parse(raw.toString());
      if (msg.reqId === payload.reqId) {
        resolve(msg);
      }
    };
    ws.once('message', onMessage);
    ws.once('error', (err: unknown) => reject(err));
    ws.send(JSON.stringify(payload));
  });
}

describe('LAN Server Hardening & Scaling (server/lanServer.mjs)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  it('enforces maxConnectionsPerIp (rejects with code 1008, ignores X-Forwarded-For, frees slot on close)', async () => {
    const { createLanServer, WebSocket, http } = await loadDeps();
    const lan = createLanServer({ port: 0, host: '127.0.0.1', maxConnectionsPerIp: 2 });
    const port = await lan.listen();
    const wsUrl = `ws://127.0.0.1:${port}/ws`;

    const sockets: WsLike[] = [];
    cleanups.push(async () => {
      for (const s of sockets) {
        if (s.readyState === WebSocket.OPEN) s.terminate();
      }
      await lan.close();
    });

    // Sanity check HTTP endpoint via node:http
    const infoStatus = await new Promise<number>((resolve, reject) => {
      const req = http.get(`http://127.0.0.1:${port}/api/lan-info`, (res: { statusCode?: number; resume: () => void }) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on('error', reject);
    });
    expect(infoStatus).toBe(200);

    const ws1 = await openWs(WebSocket, wsUrl);
    const ws2 = await openWs(WebSocket, wsUrl);
    sockets.push(ws1, ws2);

    // 3rd connection from same IP must be rejected with 1008 even with spoofed X-Forwarded-For
    const rejected = await new Promise<{ code: number; reason: string }>((resolve, reject) => {
      const ws3 = new WebSocket(wsUrl, {
        headers: { 'X-Forwarded-For': '203.0.113.42' },
      });
      sockets.push(ws3);
      ws3.once('close', (code: number, reasonBuf: Buffer) => {
        resolve({ code, reason: reasonBuf.toString('utf8') });
      });
      ws3.once('error', (err: unknown) => reject(err));
    });
    expect(rejected.code).toBe(1008);
    expect(rejected.reason).toBe('Too many connections from this IP');

    // Closing one active socket frees the IP slot for a new connection
    await new Promise<void>((resolve) => {
      ws1.once('close', () => resolve());
      ws1.close();
    });
    await waitFor(30);

    const ws4 = await openWs(WebSocket, wsUrl);
    sockets.push(ws4);
    const pingRes = await sendReq(ws4, { reqId: 'ping-after-slot-free', action: 'ping' });
    expect(pingRes.ok).toBe(true);
  });

  it('rate-limits heartbeat action with RATE_LIMITED within heartbeatWindowMs and recovers after window', async () => {
    const { createLanServer, WebSocket, crypto } = await loadDeps();
    const lan = createLanServer({
      port: 0,
      host: '127.0.0.1',
      heartbeatWindowMs: 200,
      heartbeatMaxPerWindow: 3,
    });
    const port = await lan.listen();
    const wsUrl = `ws://127.0.0.1:${port}/ws`;
    const ws = await openWs(WebSocket, wsUrl);

    cleanups.push(async () => {
      if (ws.readyState === WebSocket.OPEN) ws.terminate();
      await lan.close();
    });

    const tid = `teacher-${crypto.randomUUID()}`;
    const createRes = await sendReq(ws, {
      reqId: 'create-1',
      action: 'create_session',
      pin: '4821',
      tid,
      title: 'Rate Limit Test',
    });
    expect(createRes.ok).toBe(true);
    const teacherToken = createRes.data.teacherToken as string;

    for (let i = 1; i <= 3; i += 1) {
      const hbRes = await sendReq(ws, {
        reqId: `hb-${i}`,
        action: 'heartbeat',
        pin: '4821',
        role: 'teacher',
        tid,
        teacherToken,
        deviceId: 'teacher-dev-1',
      });
      expect(hbRes.ok).toBe(true);
    }

    const limitedRes = await sendReq(ws, {
      reqId: 'hb-4',
      action: 'heartbeat',
      pin: '4821',
      role: 'teacher',
      tid,
      teacherToken,
      deviceId: 'teacher-dev-1',
    });
    expect(limitedRes.type).toBe('error');
    expect(limitedRes.code).toBe('RATE_LIMITED');

    // Wait past heartbeatWindowMs and verify heartbeats succeed again
    await waitFor(240);
    const recoveredRes = await sendReq(ws, {
      reqId: 'hb-5',
      action: 'heartbeat',
      pin: '4821',
      role: 'teacher',
      tid,
      teacherToken,
      deviceId: 'teacher-dev-1',
    });
    expect(recoveredRes.ok).toBe(true);
  });

  it('reaps dead sockets that fail to pong while keeping live sockets open and freeing IP slots', async () => {
    const { createLanServer, WebSocket } = await loadDeps();
    const lan = createLanServer({
      port: 0,
      host: '127.0.0.1',
      wsPingIntervalMs: 50,
      maxConnectionsPerIp: 2,
    });
    const port = await lan.listen();
    const wsUrl = `ws://127.0.0.1:${port}/ws`;

    const sockets: WsLike[] = [];
    cleanups.push(async () => {
      for (const s of sockets) {
        if (s.readyState === WebSocket.OPEN) s.terminate();
      }
      await lan.close();
    });

    const liveWs = await openWs(WebSocket, wsUrl);
    const deadWs = await openWs(WebSocket, wsUrl, { autoPong: false });
    sockets.push(liveWs, deadWs);

    const deadClosed = new Promise<void>((resolve) => {
      deadWs.once('close', () => resolve());
    });

    // Wait for ping/pong cycle to detect and terminate deadWs
    await deadClosed;
    await waitFor(60);

    expect(deadWs.readyState).toBe(WebSocket.CLOSED);
    expect(liveWs.readyState).toBe(WebSocket.OPEN);

    const livePing = await sendReq(liveWs, { reqId: 'live-ping', action: 'ping' });
    expect(livePing.ok).toBe(true);

    // Freed IP slot from reaped deadWs allows a new connection under maxConnectionsPerIp: 2
    const replacementWs = await openWs(WebSocket, wsUrl);
    sockets.push(replacementWs);
    const replacementPing = await sendReq(replacementWs, { reqId: 'repl-ping', action: 'ping' });
    expect(replacementPing.ok).toBe(true);
  });
});
