/**
 * GorClass AI / PTN Smart Board — Zero-Cost Classroom LAN WebSocket + Static Server
 * Runs on the teacher/stage computer inside the classroom Wi-Fi/Hotspot.
 * Enforces strict Role Isolation, token verification & PDPA expiration on the server side.
 * Dev By Kru.gorthailand
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DIST_DIR = path.resolve(__dirname, '../dist');

const MAX_SESSIONS = 500;
const MAX_STUDENTS_PER_SESSION = 200;
const STICKY_COLORS = new Set(['yellow', 'pink', 'mint', 'sky', 'lavender']);
const STEM_ELEMENT_IDS = new Set([
  'coord_xy',
  'number_line',
  'triangle_right',
  'circle_geometry',
  'beaker_lab',
  'microscope',
  'periodic_mini',
  'flowchart_decision',
  'stamp_excellent',
  'stamp_checked',
]);
const DEFAULT_PUBLIC_BROWSER_URL =
  'https://th.wikipedia.org/wiki/%E0%B8%AB%E0%B8%99%E0%B9%89%E0%B8%B2%E0%B8%AB%E0%B8%A5%E0%B8%B1%E0%B8%81';

function hashServerStudentPresenter(pin, sid) {
  const input = `gorclass-presenter:${pin}:${sid}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  return `prs-${h1.toString(36)}-${h2.toString(36)}`;
}

function sanitizeServerCoBoardConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const mode =
    raw.mode === 'all' || raw.mode === 'selected' || raw.mode === 'view_only'
      ? raw.mode
      : 'view_only';
  const allowedHashes = Array.isArray(raw.allowedHashes)
    ? Array.from(
        new Set(
          raw.allowedHashes
            .filter((h) => typeof h === 'string' && /^prs-[a-z0-9-]+$/i.test(h.trim()))
            .map((h) => h.trim().slice(0, 32)),
        ),
      ).slice(0, 60)
    : [];
  const grantedAt =
    typeof raw.grantedAt === 'number' && Number.isFinite(raw.grantedAt) && raw.grantedAt > 0
      ? raw.grantedAt
      : 0;
  return { mode, frozen: Boolean(raw.frozen), allowedHashes, grantedAt };
}

function sanitizeServerConnectors(raw, validIds) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const c of raw.slice(0, 120)) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) continue;
    const fromId = typeof c.fromId === 'string' ? c.fromId.trim().slice(0, 64) : '';
    const toId = typeof c.toId === 'string' ? c.toId.trim().slice(0, 64) : '';
    if (!fromId || !toId || fromId === toId || !validIds.has(fromId) || !validIds.has(toId)) continue;
    const id = typeof c.id === 'string' && c.id.trim() ? c.id.trim().slice(0, 64) : `conn-${out.length}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const color =
      typeof c.color === 'string' && /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(c.color.trim())
        ? c.color.trim()
        : '#38bdf8';
    const style = c.style === 'dashed' ? 'dashed' : 'solid';
    const arrow = c.arrow === 'both' || c.arrow === 'none' || c.arrow === 'end' ? c.arrow : 'end';
    const label = typeof c.label === 'string' && c.label.trim() ? c.label.trim().slice(0, 60) : undefined;
    out.push({ id, fromId, toId, color, style, arrow, ...(label ? { label } : {}) });
  }
  return out;
}

function sanitizeServerFrames(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const f of raw.slice(0, 20)) {
    if (!f || typeof f !== 'object' || Array.isArray(f)) continue;
    const id = typeof f.id === 'string' && f.id.trim() ? f.id.trim().slice(0, 64) : `frm-${out.length}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const w = typeof f.w === 'number' && Number.isFinite(f.w) ? Math.max(0.15, Math.min(1, Math.round(f.w * 1000) / 1000)) : 0.45;
    const h = typeof f.h === 'number' && Number.isFinite(f.h) ? Math.max(0.15, Math.min(1, Math.round(f.h * 1000) / 1000)) : 0.45;
    const x = typeof f.x === 'number' && Number.isFinite(f.x) ? Math.max(0, Math.min(1 - w, Math.round(f.x * 1000) / 1000)) : 0.05;
    const y = typeof f.y === 'number' && Number.isFinite(f.y) ? Math.max(0, Math.min(1 - h, Math.round(f.y * 1000) / 1000)) : 0.08;
    const title = typeof f.title === 'string' && f.title.trim() ? f.title.trim().slice(0, 60) : `เฟรม ${out.length + 1}`;
    const order = typeof f.order === 'number' && Number.isFinite(f.order) ? Math.round(f.order) : out.length;
    out.push({ id, title, x, y, w, h, order });
  }
  out.sort((a, b) => a.order - b.order);
  return out.map((f, i) => ({ ...f, order: i }));
}

function sanitizeServerBrainstormConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const maxVotesPerStudent =
    typeof raw.maxVotesPerStudent === 'number' && Number.isFinite(raw.maxVotesPerStudent)
      ? Math.max(1, Math.min(10, Math.round(raw.maxVotesPerStudent)))
      : 3;
  const voteResetNonce =
    typeof raw.voteResetNonce === 'number' &&
    Number.isInteger(raw.voteResetNonce) &&
    raw.voteResetNonce >= 0
      ? Math.min(1_000_000, raw.voteResetNonce)
      : 0;
  const submitResetNonce =
    typeof raw.submitResetNonce === 'number' &&
    Number.isInteger(raw.submitResetNonce) &&
    raw.submitResetNonce >= 0
      ? Math.min(1_000_000, raw.submitResetNonce)
      : 0;
  return {
    allowStudentStickies: Boolean(raw.allowStudentStickies),
    votingOpen: Boolean(raw.votingOpen),
    maxVotesPerStudent,
    voteResetNonce,
    submitResetNonce,
  };
}

function isSafeServerBrowserUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.home.arpa') ||
      host === '0.0.0.0' ||
      host === '::' ||
      host === '::1' ||
      /^(fe[89ab][0-9a-f]:|f[cd][0-9a-f]{2}:|64:ff9b:|2002:|::)/i.test(host)
    ) {
      return null;
    }
    if (!host.includes(':')) {
      if (
        /^127\./.test(host) ||
        /^10\./.test(host) ||
        /^192\.168\./.test(host) ||
        /^169\.254\./.test(host) ||
        /^0\./.test(host) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
        /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host) ||
        !host.includes('.')
      ) {
        return null;
      }
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function getLanIPv4Addresses() {
  const interfaces = os.networkInterfaces();
  const addresses = [];
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === 'IPv4' && !entry.internal) {
        addresses.push(entry.address);
      }
    }
  }
  return addresses;
}

function getClientIp(req) {
  const raw = req?.socket?.remoteAddress;
  if (typeof raw !== 'string' || !raw.trim()) return 'unknown';
  return raw.trim().replace(/^::ffff:/i, '') || 'unknown';
}

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length === 0 || b.length === 0) {
    return false;
  }
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function defaultStageState(now = Date.now()) {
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
    updatedAt: now,
  };
}

function sanitizeStage(stage) {
  const next = { ...stage, updatedAt: Date.now() };
  if (
    next.payload &&
    typeof next.payload === 'object' &&
    next.payload.kind === 'prompt' &&
    !next.isRevealed &&
    next.payload.data &&
    next.payload.data.answerPreview
  ) {
    next.payload = {
      kind: 'prompt',
      data: {
        title: next.payload.data.title,
        question: next.payload.data.question,
      },
    };
    return next;
  }

  if (
    next.payload &&
    typeof next.payload === 'object' &&
    next.payload.kind === 'canvas' &&
    next.payload.data &&
    Array.isArray(next.payload.data.pages)
  ) {
    const board = next.payload.data;
    const cleanPresenter =
      board.presenter && typeof board.presenter === 'object' && !Array.isArray(board.presenter)
        ? {
            presenterHash: String(board.presenter.presenterHash || '').slice(0, 64),
            no: String(board.presenter.no || '-').slice(0, 10),
            nickname: String(board.presenter.nickname || '').slice(0, 40),
            canDraw: Boolean(board.presenter.canDraw),
            grantedAt: Number(board.presenter.grantedAt) || 0,
          }
        : null;
    next.payload = {
      kind: 'canvas',
      data: {
        ...board,
        presenter: cleanPresenter,
        coBoard: sanitizeServerCoBoardConfig(board.coBoard),
        pages: board.pages.map((page) => {
          const validItemIds = new Set(
            Array.isArray(page.items) ? page.items.map((it) => it?.id).filter(Boolean) : [],
          );
          const cleanFrames = sanitizeServerFrames(page.frames);
          const cleanActiveFrameId =
            typeof page.activeFrameId === 'string' &&
            cleanFrames.some((f) => f.id === page.activeFrameId)
              ? page.activeFrameId
              : null;
          return {
            ...page,
            brainstorm: sanitizeServerBrainstormConfig(page.brainstorm),
            connectors: sanitizeServerConnectors(page.connectors, validItemIds),
            frames: cleanFrames,
            activeFrameId: cleanActiveFrameId,
            items: Array.isArray(page.items)
              ? page.items.map((item) => {
                  if (!item || typeof item !== 'object' || !item.data || typeof item.data !== 'object') {
                    return item;
                  }
                  if (item.data.kind === 'element' && item.data.data && typeof item.data.data === 'object') {
                    const el = item.data.data;
                    const elementId =
                      typeof el.elementId === 'string' && STEM_ELEMENT_IDS.has(el.elementId)
                        ? el.elementId
                        : 'coord_xy';
                    const label =
                      typeof el.label === 'string' && el.label.trim() ? el.label.trim().slice(0, 60) : undefined;
                    const accentColor =
                      typeof el.accentColor === 'string' &&
                      /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(el.accentColor.trim())
                        ? el.accentColor.trim()
                        : '#22d3ee';
                    return {
                      ...item,
                      data: {
                        kind: 'element',
                        data: { elementId, ...(label ? { label } : {}), accentColor },
                      },
                    };
                  }
                if (item.data.kind === 'note' && item.data.data && !item.data.data.isRevealed) {
                  const { answerPreview: _omit, ...restNote } = item.data.data;
                  return {
                    ...item,
                    data: { kind: 'note', data: restNote },
                  };
                }
                if (item.data.kind === 'poll' && item.data.data && !item.data.data.showResults) {
                  return {
                    ...item,
                    data: {
                      kind: 'poll',
                      data: { ...item.data.data, correctOptionId: null },
                    },
                  };
                }
                if (item.data.kind === 'buzzer' && item.data.data) {
                  return {
                    ...item,
                    data: {
                      kind: 'buzzer',
                      data: {
                        ...item.data.data,
                        winners: Array.isArray(item.data.data.winners)
                          ? item.data.data.winners.map((w) => ({
                              no: w?.no ?? '-',
                              nickname: w?.nickname ?? 'นักเรียน',
                              ts: Number(w?.ts) || 0,
                            }))
                          : [],
                      },
                    },
                  };
                }
                if (item.data.kind === 'comment_wall' && item.data.data) {
                  return {
                    ...item,
                    data: {
                      kind: 'comment_wall',
                      data: {
                        ...item.data.data,
                        comments: Array.isArray(item.data.data.comments)
                          ? item.data.data.comments.map((c) => ({
                              id: c?.id ?? '',
                              no: c?.no ?? '-',
                              nickname: c?.nickname ?? 'นักเรียน',
                              text: c?.text ?? '',
                              ts: Number(c?.ts) || 0,
                              ...(c?.pinned ? { pinned: true } : {}),
                            }))
                          : [],
                      },
                    },
                  };
                }
                if (item.data.kind === 'browser' && item.data.data && typeof item.data.data === 'object') {
                  const cleanUrl = isSafeServerBrowserUrl(item.data.data.url) || DEFAULT_PUBLIC_BROWSER_URL;
                  const cleanTitle =
                    typeof item.data.data.title === 'string' && item.data.data.title.trim()
                      ? item.data.data.title.trim().slice(0, 120)
                      : 'Wikipedia ไทย';
                  const cleanReloadNonce =
                    typeof item.data.data.reloadNonce === 'number' &&
                    Number.isInteger(item.data.data.reloadNonce) &&
                    item.data.data.reloadNonce >= 0
                      ? Math.min(1_000_000, item.data.data.reloadNonce)
                      : 0;
                  const cleanViewMode =
                    item.data.data.viewMode === 'interactive_app' ? 'interactive_app' : 'scroll_sync';
                  const cleanScrollY =
                    typeof item.data.data.scrollY === 'number' && Number.isFinite(item.data.data.scrollY)
                      ? Math.max(0, Math.min(24_000, Math.round(item.data.data.scrollY)))
                      : 0;
                  const cleanPageHeight =
                    typeof item.data.data.pageHeight === 'number' && Number.isFinite(item.data.data.pageHeight)
                      ? Math.max(900, Math.min(25_000, Math.round(item.data.data.pageHeight)))
                      : 3200;
                  return {
                    ...item,
                    data: {
                      kind: 'browser',
                      data: {
                        url: cleanUrl,
                        title: cleanTitle,
                        history: [cleanUrl],
                        historyIndex: 0,
                        reloadNonce: cleanReloadNonce,
                        viewMode: cleanViewMode,
                        scrollY: cleanScrollY,
                        pageHeight: cleanPageHeight,
                      },
                    },
                  };
                }
                if (item.data.kind === 'sticky' && item.data.data && typeof item.data.data === 'object') {
                  const raw = item.data.data;
                  const cleanColor = STICKY_COLORS.has(raw.color) ? raw.color : 'yellow';
                  const cleanText = typeof raw.text === 'string' ? raw.text.slice(0, 300) : '';
                  const cleanAuthor =
                    typeof raw.authorLabel === 'string' && raw.authorLabel.trim()
                      ? raw.authorLabel.trim().slice(0, 40)
                      : undefined;
                  const cleanVotes =
                    typeof raw.votes === 'number' && Number.isInteger(raw.votes)
                      ? Math.max(0, Math.min(9999, raw.votes))
                      : 0;
                  return {
                    ...item,
                    data: {
                      kind: 'sticky',
                      data: {
                        text: cleanText,
                        color: cleanColor,
                        ...(cleanAuthor ? { authorLabel: cleanAuthor } : {}),
                        votes: cleanVotes,
                      },
                    },
                  };
                }
                return item;
              })
            : [],
          };
        }),
      },
    };
  }
  return next;
}

function computeTrafficStats(trafficMap, resetNonce) {
  let green = 0;
  let yellow = 0;
  let red = 0;
  const voters = [];
  for (const doc of trafficMap.values()) {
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

function computeAttendanceSummary(attendanceMap) {
  const rows = Array.from(attendanceMap.values()).sort((a, b) => b.joinedAt - a.joinedAt);
  // Never expose internal student IDs (`sid`) on public Stage summaries
  return {
    count: rows.length,
    recentNicknames: rows.slice(0, 8).map((r) => ({
      no: r.no,
      nickname: r.nickname,
      joinedAt: r.joinedAt,
    })),
  };
}

export function createLanServer(options = {}) {
  const requestedPort = options.port ?? Number(process.env.PORT || 4173);
  const host = options.host ?? '0.0.0.0';
  const distDir = path.resolve(options.distDir ?? DEFAULT_DIST_DIR);
  const wsPingIntervalMs = options.wsPingIntervalMs ?? 30_000;
  const maxConnectionsPerIp = options.maxConnectionsPerIp ?? 60;
  const heartbeatWindowMs = options.heartbeatWindowMs ?? 10_000;
  const heartbeatMaxPerWindow = options.heartbeatMaxPerWindow ?? 20;

  /** @type {Map<string, { sessionDoc: any, teacherToken: string, privateDoc: any, attendanceMap: Map<string, any>, studentTokenMap: Map<string, string>, presenceMap: Map<string, any>, trafficMap: Map<string, any> }>} */
  const sessions = new Map();

  /** @type {Set<{ ws: WebSocket, ip: string, isAlive: boolean, subs: Map<string, Set<string>>, lookupTimestamps: number[], writeTimestamps: number[], heartbeatTimestamps: number[], cleanup: () => void }>} */
  const clients = new Set();

  /** @type {Map<string, number>} */
  const connectionsByIp = new Map();

  function sendJson(ws, payload) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function broadcastEvent(pin, channelKey, payload) {
    for (const client of clients) {
      const channels = client.subs.get(pin);
      if (channels && channels.has(channelKey)) {
        sendJson(client.ws, { type: 'event', pin, channel: channelKey, data: payload });
      }
    }
  }

  function purgeExpiredSessions(nowMs = Date.now()) {
    let removed = 0;
    for (const [pin, entry] of sessions.entries()) {
      if (!Number.isFinite(entry.sessionDoc.expiresAt) || entry.sessionDoc.expiresAt <= nowMs) {
        sessions.delete(pin);
        removed += 1;
        broadcastEvent(pin, 'session', null);
      }
    }
    return removed;
  }

  function getActiveEntry(pin) {
    purgeExpiredSessions();
    if (!pin || typeof pin !== 'string') return null;
    return sessions.get(pin) ?? null;
  }

  function verifyTeacher(entry, msg) {
    return Boolean(
      entry &&
        constantTimeEqual(msg.teacherToken, entry.teacherToken) &&
        typeof msg.tid === 'string' &&
        msg.tid === entry.sessionDoc.tid,
    );
  }

  const server = http.createServer((req, res) => {
    let reqUrl;
    let safeRelPath;
    try {
      reqUrl = new URL(req.url || '/', 'http://localhost');
      safeRelPath = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    if (reqUrl.pathname === '/api/lan-info') {
      const addr = server.address();
      const activePort = typeof addr === 'object' && addr ? addr.port : requestedPort;
      const ips = getLanIPv4Addresses();
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      });
      res.end(
        JSON.stringify({
          mode: 'lan',
          wsPath: '/ws',
          port: activePort,
          urls: ips.map((ip) => `http://${ip}:${activePort}`),
        }),
      );
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    if (!fs.existsSync(distDir)) {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('GorClass AI LAN WebSocket Server is running. Build frontend with npm run build.');
      return;
    }

    if (!safeRelPath) safeRelPath = 'index.html';

    let realDistDir;
    let resolvedPath;
    try {
      realDistDir = fs.realpathSync(distDir);
      let candidatePath = path.resolve(realDistDir, safeRelPath);
      if (!candidatePath.startsWith(realDistDir + path.sep) && candidatePath !== realDistDir) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      if (!fs.existsSync(candidatePath) || fs.statSync(candidatePath).isDirectory()) {
        candidatePath = path.resolve(realDistDir, 'index.html');
      }

      if (!fs.existsSync(candidatePath)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }

      resolvedPath = fs.realpathSync(candidatePath);
      if (!resolvedPath.startsWith(realDistDir + path.sep) || !fs.statSync(resolvedPath).isFile()) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(resolvedPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(resolvedPath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Read Error');
      } else {
        res.destroy();
      }
    });
    stream.pipe(res);
  });

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2 * 1024 * 1024 });

  wss.on('connection', (ws, req) => {
    const ip = getClientIp(req);
    const currentIpCount = connectionsByIp.get(ip) ?? 0;
    if (currentIpCount >= maxConnectionsPerIp) {
      ws.on('error', () => {});
      ws.close(1008, 'Too many connections from this IP');
      return;
    }
    connectionsByIp.set(ip, currentIpCount + 1);

    const clientState = {
      ws,
      ip,
      isAlive: true,
      subs: new Map(),
      lookupTimestamps: [],
      writeTimestamps: [],
      heartbeatTimestamps: [],
      cleanup: () => {},
    };

    let cleaned = false;
    const cleanupClient = () => {
      if (cleaned) return;
      cleaned = true;
      clients.delete(clientState);
      const remaining = (connectionsByIp.get(ip) ?? 0) - 1;
      if (remaining > 0) {
        connectionsByIp.set(ip, remaining);
      } else {
        connectionsByIp.delete(ip);
      }
    };
    clientState.cleanup = cleanupClient;
    clients.add(clientState);

    ws.on('pong', () => {
      clientState.isAlive = true;
    });

    const checkLookupRateLimit = () => {
      const now = Date.now();
      clientState.lookupTimestamps = clientState.lookupTimestamps.filter((t) => now - t < 10_000);
      if (clientState.lookupTimestamps.length >= 60) {
        return false;
      }
      clientState.lookupTimestamps.push(now);
      return true;
    };

    const checkWriteRateLimit = () => {
      const now = Date.now();
      clientState.writeTimestamps = clientState.writeTimestamps.filter((t) => now - t < 10_000);
      if (clientState.writeTimestamps.length >= 30) {
        return false;
      }
      clientState.writeTimestamps.push(now);
      return true;
    };

    const checkHeartbeatRateLimit = () => {
      const now = Date.now();
      clientState.heartbeatTimestamps = clientState.heartbeatTimestamps.filter(
        (t) => now - t < heartbeatWindowMs,
      );
      if (clientState.heartbeatTimestamps.length >= heartbeatMaxPerWindow) {
        return false;
      }
      clientState.heartbeatTimestamps.push(now);
      return true;
    };

    ws.on('error', cleanupClient);

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString('utf8'));
      } catch {
        sendJson(ws, { type: 'error', code: 'BAD_JSON', message: 'Invalid JSON' });
        return;
      }

      if (!msg || typeof msg.action !== 'string') {
        sendJson(ws, {
          type: 'error',
          reqId: msg?.reqId,
          code: 'BAD_REQUEST',
          message: 'Missing action',
        });
        return;
      }

      const { action, reqId, pin } = msg;

      const replyOk = (data = {}) => sendJson(ws, { type: 'res', reqId, ok: true, data });
      const replyErr = (code, message) => sendJson(ws, { type: 'error', reqId, code, message });

      if (action === 'ping') {
        replyOk({ pong: Date.now() });
        return;
      }

      if (action === 'create_session') {
        if (!pin || typeof pin !== 'string' || !/^\d{4}$/.test(pin)) {
          replyErr('INVALID_PIN', 'PIN must be 4 digits');
          return;
        }
        const existing = getActiveEntry(pin);
        if (existing) {
          if (verifyTeacher(existing, msg) && existing.sessionDoc.status === 'active') {
            replyOk({ session: existing.sessionDoc, teacherToken: existing.teacherToken });
            return;
          }
          replyErr('PIN_IN_USE', 'PIN is already active for another teacher');
          return;
        }

        if (sessions.size >= MAX_SESSIONS) {
          replyErr('CAPACITY_REACHED', 'Server session capacity reached');
          return;
        }

        const now = Date.now();
        const tid =
          typeof msg.tid === 'string' && msg.tid.trim().length > 0
            ? msg.tid.trim().slice(0, 64)
            : `teacher-lan-${crypto.randomUUID()}`;
        const teacherToken = crypto.randomBytes(24).toString('hex');

        // Clamp durationHours to finite (0..24] to prevent PDPA expiration bypass
        const rawHours = msg.durationHours;
        const durationHours =
          typeof rawHours === 'number' && Number.isFinite(rawHours) && rawHours > 0 && rawHours <= 24
            ? rawHours
            : 4;

        const sessionDoc = {
          pin,
          cid: typeof msg.cid === 'string' ? msg.cid.slice(0, 64) : 'default-class',
          tid,
          title: typeof msg.title === 'string' ? msg.title.slice(0, 100) : 'GorClass AI',
          status: 'active',
          isLocked: false,
          createdAt: now,
          expiresAt: now + durationHours * 60 * 60 * 1000,
          stage: defaultStageState(now),
        };
        const privateDoc = {
          tid,
          notes: '',
          answerKey: '',
          aiSummary: '',
          trafficLightStats: { green: 0, yellow: 0, red: 0, total: 0, resetNonce: 0 },
          handQueue: [],
          updatedAt: now,
        };
        sessions.set(pin, {
          sessionDoc,
          teacherToken,
          privateDoc,
          attendanceMap: new Map(),
          studentTokenMap: new Map(),
          presenceMap: new Map(),
          trafficMap: new Map(),
          responsesMap: new Map(),
        });
        replyOk({ session: sessionDoc, teacherToken });
        return;
      }

      if (action === 'get_session') {
        if (!checkLookupRateLimit()) {
          replyErr('RATE_LIMITED', 'คำขอถี่เกินไป กรุณารอสักครู่');
          return;
        }
        const entry = getActiveEntry(pin);
        replyOk({ session: entry ? entry.sessionDoc : null });
        return;
      }

      if (action === 'subscribe') {
        if (!checkLookupRateLimit()) {
          replyErr('RATE_LIMITED', 'คำขอถี่เกินไป กรุณารอสักครู่');
          return;
        }
        const channel = msg.channel;
        if (!pin || typeof pin !== 'string' || typeof channel !== 'string') {
          replyErr('BAD_REQUEST', 'Missing pin or channel');
          return;
        }
        const entry = getActiveEntry(pin);

        if (
          channel === 'private' ||
          channel === 'attendance' ||
          channel === 'presence' ||
          channel === 'traffic' ||
          channel === 'responses'
        ) {
          if (!verifyTeacher(entry, msg)) {
            replyErr('FORBIDDEN', 'Teacher authorization required');
            return;
          }
        } else if (channel !== 'session' && channel !== 'attendance_summary') {
          replyErr('BAD_CHANNEL', 'Unknown subscription channel');
          return;
        }

        if (!clientState.subs.has(pin)) clientState.subs.set(pin, new Set());
        clientState.subs.get(pin).add(channel);

        if (channel === 'session') {
          replyOk({ snapshot: entry ? entry.sessionDoc : null });
        } else if (channel === 'attendance_summary') {
          replyOk({
            snapshot: entry
              ? computeAttendanceSummary(entry.attendanceMap)
              : { count: 0, recentNicknames: [] },
          });
        } else if (channel === 'private') {
          replyOk({ snapshot: entry.privateDoc });
        } else if (channel === 'attendance') {
          const rows = Array.from(entry.attendanceMap.values()).sort((a, b) => a.joinedAt - b.joinedAt);
          replyOk({ snapshot: rows });
        } else if (channel === 'presence') {
          replyOk({ snapshot: Array.from(entry.presenceMap.values()) });
        } else if (channel === 'traffic') {
          const resetNonce = entry.sessionDoc.stage.trafficResetNonce ?? 0;
          replyOk({ snapshot: computeTrafficStats(entry.trafficMap, resetNonce) });
        } else if (channel === 'responses') {
          const rows = Array.from(entry.responsesMap.values()).sort((a, b) => a.ts - b.ts);
          replyOk({ snapshot: rows });
        }
        return;
      }

      if (action === 'unsubscribe') {
        if (pin && clientState.subs.has(pin)) {
          if (msg.channel) {
            clientState.subs.get(pin).delete(msg.channel);
          } else {
            clientState.subs.delete(pin);
          }
        }
        replyOk();
        return;
      }

      // Teacher-only mutations
      if (
        action === 'update_stage' ||
        action === 'set_blackout' ||
        action === 'set_reveal' ||
        action === 'set_locked' ||
        action === 'end_session' ||
        action === 'save_private' ||
        action === 'reset_traffic_light' ||
        action === 'clear_activity_responses'
      ) {
        const entry = getActiveEntry(pin);
        if (!verifyTeacher(entry, msg)) {
          replyErr('FORBIDDEN', 'Teacher authorization required');
          return;
        }

        if (action === 'update_stage') {
          if (!msg.stage || typeof msg.stage !== 'object' || Array.isArray(msg.stage)) {
            replyErr('BAD_REQUEST', 'Invalid stage payload');
            return;
          }
          entry.sessionDoc.stage = sanitizeStage(msg.stage);
          broadcastEvent(pin, 'session', entry.sessionDoc);
          replyOk();
          return;
        }

        if (action === 'set_blackout') {
          entry.sessionDoc.stage = {
            ...entry.sessionDoc.stage,
            isBlackout: Boolean(msg.isBlackout),
            blackoutMessage:
              typeof msg.blackoutMessage === 'string'
                ? msg.blackoutMessage.slice(0, 120)
                : entry.sessionDoc.stage.blackoutMessage || 'วางปากกา มองครู',
            updatedAt: Date.now(),
          };
          broadcastEvent(pin, 'session', entry.sessionDoc);
          replyOk();
          return;
        }

        if (action === 'set_reveal') {
          const isRevealed = Boolean(msg.isRevealed);
          let nextPayload = entry.sessionDoc.stage.payload;
          if (nextPayload && nextPayload.kind === 'prompt') {
            const preview =
              isRevealed && typeof msg.revealedAnswerPreview === 'string'
                ? msg.revealedAnswerPreview.slice(0, 1000)
                : '';
            nextPayload = {
              kind: 'prompt',
              data: {
                title: nextPayload.data.title,
                question: nextPayload.data.question,
                ...(preview ? { answerPreview: preview } : {}),
              },
            };
          }
          entry.sessionDoc.stage = {
            ...entry.sessionDoc.stage,
            isRevealed,
            payload: nextPayload,
            updatedAt: Date.now(),
          };
          broadcastEvent(pin, 'session', entry.sessionDoc);
          replyOk();
          return;
        }

        if (action === 'set_locked') {
          entry.sessionDoc.isLocked = Boolean(msg.isLocked);
          broadcastEvent(pin, 'session', entry.sessionDoc);
          replyOk();
          return;
        }

        if (action === 'end_session') {
          entry.sessionDoc.status = 'ended';
          broadcastEvent(pin, 'session', entry.sessionDoc);
          replyOk();
          return;
        }

        if (action === 'save_private') {
          const patch = msg.patch || {};
          let cleanScores;
          if (patch.scores && typeof patch.scores === 'object' && !Array.isArray(patch.scores)) {
            cleanScores = {};
            for (const [k, v] of Object.entries(patch.scores).slice(0, 200)) {
              const keyStr = String(k).trim().slice(0, 64);
              if (keyStr && typeof v === 'number' && Number.isFinite(v)) {
                cleanScores[keyStr] = Math.max(-9999, Math.min(9999, Math.trunc(v)));
              }
            }
          }
          entry.privateDoc = {
            ...entry.privateDoc,
            ...(typeof patch.notes === 'string' ? { notes: patch.notes.slice(0, 5000) } : {}),
            ...(typeof patch.answerKey === 'string' ? { answerKey: patch.answerKey.slice(0, 2000) } : {}),
            ...(typeof patch.aiSummary === 'string' ? { aiSummary: patch.aiSummary.slice(0, 5000) } : {}),
            ...(cleanScores !== undefined ? { scores: cleanScores } : {}),
            updatedAt: Date.now(),
          };
          broadcastEvent(pin, 'private', entry.privateDoc);
          replyOk();
          return;
        }

        if (action === 'clear_activity_responses') {
          const actId = typeof msg.actId === 'string' ? msg.actId.trim().slice(0, 64) : '';
          const targetSid = typeof msg.sid === 'string' ? msg.sid.trim().slice(0, 64) : '';
          if (!actId) {
            replyErr('BAD_REQUEST', 'Missing actId');
            return;
          }
          for (const [key, doc] of entry.responsesMap.entries()) {
            if (doc.actId === actId && (!targetSid || doc.sid === targetSid)) {
              entry.responsesMap.delete(key);
            }
          }
          const rows = Array.from(entry.responsesMap.values()).sort((a, b) => a.ts - b.ts);
          broadcastEvent(pin, 'responses', rows);
          replyOk();
          return;
        }

        if (action === 'reset_traffic_light') {
          const currentNonce = entry.sessionDoc.stage.trafficResetNonce ?? 0;
          const nextNonce =
            Number.isInteger(msg.nextNonce) && msg.nextNonce >= 0
              ? msg.nextNonce
              : currentNonce + 1;
          entry.sessionDoc.stage = {
            ...entry.sessionDoc.stage,
            trafficResetNonce: nextNonce,
            updatedAt: Date.now(),
          };
          entry.trafficMap.clear();
          broadcastEvent(pin, 'session', entry.sessionDoc);
          broadcastEvent(pin, 'traffic', computeTrafficStats(entry.trafficMap, nextNonce));
          replyOk();
          return;
        }
      }

      // Student Join (Auto-Attendance + opaque per-student token)
      if (action === 'join_session') {
        if (!checkLookupRateLimit()) {
          replyErr('RATE_LIMITED', 'คำขอถี่เกินไป กรุณารอสักครู่');
          return;
        }
        const entry = getActiveEntry(pin);
        if (!entry || entry.sessionDoc.status !== 'active') {
          replyErr('NOT_FOUND', 'ไม่พบรหัสห้องเรียนนี้ หรือครูจบคาบเรียนแล้ว');
          return;
        }
        const profile = msg.profile || {};
        const cleanNo = typeof profile.no === 'string' ? profile.no.trim().slice(0, 10) : '';
        const cleanNick =
          typeof profile.nickname === 'string' ? profile.nickname.trim().slice(0, 40) : '';
        const requestedSid =
          typeof profile.sid === 'string' && profile.sid.trim().length > 0
            ? profile.sid.trim().slice(0, 64)
            : '';

        if (!cleanNo || !cleanNick) {
          replyErr('INVALID_PROFILE', 'กรุณากรอกเลขที่และชื่อเล่นให้ครบถ้วน');
          return;
        }

        // Prevent hijacking another student's existing `sid` without their `studentToken`
        let sid = requestedSid || `stu-${crypto.randomUUID()}`;
        const existingStudentToken = entry.studentTokenMap.get(sid);
        if (existingStudentToken && !constantTimeEqual(msg.studentToken, existingStudentToken)) {
          sid = `stu-${crypto.randomUUID()}`;
        }

        if (!entry.attendanceMap.has(sid) && entry.attendanceMap.size >= MAX_STUDENTS_PER_SESSION) {
          replyErr('CLASS_FULL', 'ห้องเรียนนี้มีผู้เข้าร่วมครบจำนวนแล้ว');
          return;
        }

        const studentToken =
          entry.studentTokenMap.get(sid) ?? crypto.randomBytes(16).toString('hex');
        entry.studentTokenMap.set(sid, studentToken);

        const existingAtt = entry.attendanceMap.get(sid);
        const attendance = {
          sid,
          no: cleanNo,
          nickname: cleanNick,
          joinedAt: existingAtt?.joinedAt ?? Date.now(),
          status: existingAtt?.status ?? 'present',
        };
        entry.attendanceMap.set(sid, attendance);

        const rows = Array.from(entry.attendanceMap.values()).sort((a, b) => a.joinedAt - b.joinedAt);
        broadcastEvent(pin, 'attendance', rows);
        broadcastEvent(pin, 'attendance_summary', computeAttendanceSummary(entry.attendanceMap));
        replyOk({ session: entry.sessionDoc, attendance, studentToken });
        return;
      }

      // Student Traffic Light Vote (requires joined `sid` + valid `studentToken` + unlocked session)
      if (action === 'submit_traffic_light') {
        if (!checkWriteRateLimit()) {
          replyErr('RATE_LIMITED', 'ส่งคำตอบเร็วเกินไป กรุณารอสักครู่');
          return;
        }
        const entry = getActiveEntry(pin);
        if (!entry || entry.sessionDoc.status !== 'active') {
          replyErr('EXPIRED', 'เซสชันหมดอายุแล้ว');
          return;
        }
        if (entry.sessionDoc.isLocked) {
          replyErr('LOCKED', 'ครูกำลังล็อกคำตอบอยู่');
          return;
        }
        const vote = msg.vote;
        if (vote !== 'green' && vote !== 'yellow' && vote !== 'red') {
          replyErr('INVALID_VOTE', 'Invalid traffic light vote');
          return;
        }
        const sid = typeof msg.sid === 'string' ? msg.sid.trim().slice(0, 64) : '';
        const expectedToken = sid ? entry.studentTokenMap.get(sid) : undefined;
        if (!sid || !entry.attendanceMap.has(sid) || !constantTimeEqual(msg.studentToken, expectedToken)) {
          replyErr('UNAUTHORIZED_STUDENT', 'กรุณาเช็กชื่อเข้าห้องเรียนก่อนส่งสัญญาณ');
          return;
        }
        if (entry.trafficMap.size >= MAX_STUDENTS_PER_SESSION && !entry.trafficMap.has(sid)) {
          replyErr('CAPACITY_REACHED', 'Traffic Light capacity reached');
          return;
        }

        const resetNonce = entry.sessionDoc.stage.trafficResetNonce ?? 0;
        entry.trafficMap.set(sid, {
          sid,
          actId: 'traffic_light',
          answer: vote,
          isApproved: true,
          resetNonce,
          ts: Date.now(),
        });
        broadcastEvent(pin, 'traffic', computeTrafficStats(entry.trafficMap, resetNonce));
        replyOk();
        return;
      }

      // Generic Student Activity Response (Poll / Comment / Buzzer / Hand Raise / Sticky / DotVote)
      if (action === 'submit_activity_response') {
        if (!checkWriteRateLimit()) {
          replyErr('RATE_LIMITED', 'ส่งคำตอบเร็วเกินไป กรุณารอสักครู่');
          return;
        }
        const entry = getActiveEntry(pin);
        if (!entry || entry.sessionDoc.status !== 'active') {
          replyErr('EXPIRED', 'เซสชันหมดอายุแล้ว');
          return;
        }
        const actId = typeof msg.actId === 'string' ? msg.actId.trim().slice(0, 64) : '';
        if (!actId) {
          replyErr('BAD_REQUEST', 'Missing actId');
          return;
        }
        if (entry.sessionDoc.isLocked && actId !== 'hand_raise') {
          replyErr('LOCKED', 'ครูกำลังล็อกคำตอบอยู่');
          return;
        }
        if (actId.startsWith('sticky:') || actId.startsWith('dotvote:')) {
          const payload = entry.sessionDoc.stage?.payload;
          const board = payload?.kind === 'canvas' ? payload.data : null;
          const activePage = board?.pages?.[board?.activePageIndex ?? 0];
          const targetPagePrefix = actId.startsWith('sticky:')
            ? actId.slice('sticky:'.length)
            : actId.slice('dotvote:'.length);
          const pageMatch =
            activePage && typeof activePage.id === 'string' && activePage.id.slice(0, 48) === targetPagePrefix;
          if (actId.startsWith('sticky:') && (!pageMatch || !activePage.brainstorm?.allowStudentStickies)) {
            replyErr('CLOSED', 'ครูยังไม่เปิดรับโพสต์อิทในหน้านี้');
            return;
          }
          if (actId.startsWith('dotvote:') && (!pageMatch || !activePage.brainstorm?.votingOpen)) {
            replyErr('CLOSED', 'ครูปิดการโหวตในหน้านี้แล้ว');
            return;
          }
        }
        const sid = typeof msg.sid === 'string' ? msg.sid.trim().slice(0, 64) : '';
        const expectedToken = sid ? entry.studentTokenMap.get(sid) : undefined;
        if (!sid || !entry.attendanceMap.has(sid) || !constantTimeEqual(msg.studentToken, expectedToken)) {
          replyErr('UNAUTHORIZED_STUDENT', 'กรุณาเช็กชื่อเข้าห้องเรียนก่อนส่งคำตอบ');
          return;
        }
        if (actId === 'coboard_stroke') {
          const payload = entry.sessionDoc.stage?.payload;
          const co = payload?.kind === 'canvas' ? payload.data?.coBoard : null;
          if (!co || co.frozen || co.mode === 'view_only') {
            replyErr('CLOSED', 'ครูปิดสิทธิ์เขียนร่วมหรือแช่แข็งกระดานอยู่');
            return;
          }
          if (co.mode === 'selected') {
            const stuHash = hashServerStudentPresenter(pin, sid);
            if (!Array.isArray(co.allowedHashes) || !co.allowedHashes.includes(stuHash)) {
              replyErr('CLOSED', 'ครูยังไม่ได้อนุญาตสิทธิ์ร่วมเขียนสำหรับคุณ');
              return;
            }
          }
        }
        let answer = '';
        if (actId === 'mini_board' && typeof msg.answer === 'string') {
          const trimmed = msg.answer.trim();
          if (
            /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed) &&
            trimmed.length <= 45000
          ) {
            answer = trimmed;
          }
        } else {
          answer = typeof msg.answer === 'string' ? msg.answer.slice(0, 500) : '';
        }
        const key = `${actId}:${sid}`;
        if (entry.responsesMap.size >= MAX_STUDENTS_PER_SESSION * 10 && !entry.responsesMap.has(key)) {
          replyErr('CAPACITY_REACHED', 'Activity responses capacity reached');
          return;
        }
        entry.responsesMap.set(key, {
          sid,
          actId,
          answer,
          isApproved: true,
          resetNonce: Number.isInteger(msg.resetNonce) ? msg.resetNonce : 0,
          ts: Date.now(),
        });
        const rows = Array.from(entry.responsesMap.values()).sort((a, b) => a.ts - b.ts);
        broadcastEvent(pin, 'responses', rows);
        replyOk();
        return;
      }

      if (action === 'clear_activity_response') {
        if (!checkWriteRateLimit()) {
          replyErr('RATE_LIMITED', 'คำขอถี่เกินไป กรุณารอสักครู่');
          return;
        }
        const entry = getActiveEntry(pin);
        if (!entry || entry.sessionDoc.status !== 'active') {
          replyErr('EXPIRED', 'เซสชันหมดอายุแล้ว');
          return;
        }
        const actId = typeof msg.actId === 'string' ? msg.actId.trim().slice(0, 64) : '';
        if (!actId) {
          replyErr('BAD_REQUEST', 'Missing actId');
          return;
        }
        if (entry.sessionDoc.isLocked && actId !== 'hand_raise') {
          replyErr('LOCKED', 'ครูกำลังล็อกคำตอบอยู่');
          return;
        }
        if (actId.startsWith('sticky:') || actId.startsWith('dotvote:')) {
          const payload = entry.sessionDoc.stage?.payload;
          const board = payload?.kind === 'canvas' ? payload.data : null;
          const activePage = board?.pages?.[board?.activePageIndex ?? 0];
          const targetPagePrefix = actId.startsWith('sticky:')
            ? actId.slice('sticky:'.length)
            : actId.slice('dotvote:'.length);
          const pageMatch =
            activePage && typeof activePage.id === 'string' && activePage.id.slice(0, 48) === targetPagePrefix;
          if (actId.startsWith('sticky:') && (!pageMatch || !activePage.brainstorm?.allowStudentStickies)) {
            replyErr('CLOSED', 'ครูยังไม่เปิดรับโพสต์อิทในหน้านี้');
            return;
          }
          if (actId.startsWith('dotvote:') && (!pageMatch || !activePage.brainstorm?.votingOpen)) {
            replyErr('CLOSED', 'ครูปิดการโหวตในหน้านี้แล้ว');
            return;
          }
        }
        const sid = typeof msg.sid === 'string' ? msg.sid.trim().slice(0, 64) : '';
        const expectedToken = sid ? entry.studentTokenMap.get(sid) : undefined;
        if (!sid || !constantTimeEqual(msg.studentToken, expectedToken)) {
          replyErr('UNAUTHORIZED_STUDENT', 'Student authorization required');
          return;
        }
        entry.responsesMap.delete(`${actId}:${sid}`);
        const rows = Array.from(entry.responsesMap.values()).sort((a, b) => a.ts - b.ts);
        broadcastEvent(pin, 'responses', rows);
        replyOk();
        return;
      }

      // Heartbeat (teacher requires verifyTeacher; student/stage scoped)
      if (action === 'heartbeat') {
        if (!checkHeartbeatRateLimit()) {
          replyErr('RATE_LIMITED', 'ส่ง heartbeat ถี่เกินไป กรุณารอสักครู่');
          return;
        }
        const entry = getActiveEntry(pin);
        if (!entry) {
          replyOk();
          return;
        }
        const role = msg.role;
        if (role !== 'teacher' && role !== 'stage' && role !== 'student') {
          replyErr('INVALID_ROLE', 'Invalid heartbeat role');
          return;
        }
        if (role === 'teacher' && !verifyTeacher(entry, msg)) {
          replyErr('FORBIDDEN', 'Teacher authorization required');
          return;
        }
        const rawDeviceId =
          typeof msg.deviceId === 'string' && msg.deviceId.trim().length > 0
            ? msg.deviceId.trim().slice(0, 64)
            : 'unknown';
        if (
          role === 'student' &&
          (!entry.attendanceMap.has(rawDeviceId) ||
            !constantTimeEqual(msg.studentToken, entry.studentTokenMap.get(rawDeviceId)))
        ) {
          replyErr('FORBIDDEN', 'Student authorization required');
          return;
        }
        // Namespace presence key by role so student/stage cannot overwrite a teacher presence entry
        const presenceKey = `${role}:${rawDeviceId}`;
        if (entry.presenceMap.size >= MAX_STUDENTS_PER_SESSION + 20 && !entry.presenceMap.has(presenceKey)) {
          replyErr('CAPACITY_REACHED', 'Presence capacity reached');
          return;
        }
        entry.presenceMap.set(presenceKey, {
          deviceId: rawDeviceId,
          role,
          lastSeen: Date.now(),
        });
        broadcastEvent(pin, 'presence', Array.from(entry.presenceMap.values()));
        replyOk();
        return;
      }

      replyErr('UNKNOWN_ACTION', `Unsupported action: ${action}`);
    });

    ws.on('close', cleanupClient);
  });

  const sweepTimer = setInterval(() => {
    purgeExpiredSessions();
  }, 60_000);
  sweepTimer.unref?.();

  const wsHeartbeatTimer = setInterval(() => {
    for (const client of Array.from(clients)) {
      if (!client.isAlive) {
        client.cleanup();
        client.ws.terminate();
        continue;
      }
      client.isAlive = false;
      if (client.ws.readyState === WebSocket.OPEN) {
        try {
          client.ws.ping();
        } catch {
          // Ignore ping failure on closing socket; cleanup occurs on close/error/next reap
        }
      }
    }
  }, wsPingIntervalMs);
  wsHeartbeatTimer.unref?.();

  async function listen() {
    await new Promise((resolve) => {
      server.listen(requestedPort, host, () => resolve());
    });
    const addr = server.address();
    return typeof addr === 'object' && addr ? addr.port : requestedPort;
  }

  async function close() {
    clearInterval(sweepTimer);
    clearInterval(wsHeartbeatTimer);
    for (const client of Array.from(clients)) {
      client.cleanup();
      client.ws.terminate();
    }
    clients.clear();
    connectionsByIp.clear();
    await new Promise((resolve) => wss.close(() => resolve()));
    await new Promise((resolve) => server.close(() => resolve()));
  }

  return {
    server,
    wss,
    listen,
    close,
    purgeExpiredSessions,
    getSessionsCount: () => sessions.size,
  };
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  const lan = createLanServer();
  lan.listen().then((port) => {
    const ips = getLanIPv4Addresses();
    console.log('\n==============================================================');
    console.log(' GorClass AI / PTN Smart Board — LAN Classroom Server Ready');
    console.log(' Dev By Kru.gorthailand');
    console.log('==============================================================');
    console.log(` Local URL : http://localhost:${port}/controller?sync=lan`);
    ips.forEach((ip) => {
      console.log(` Wi-Fi LAN : http://${ip}:${port}/controller?sync=lan`);
      console.log(` Stage URL : http://${ip}:${port}/stage?sync=lan`);
      console.log(` Join URL  : http://${ip}:${port}/join?sync=lan`);
    });
    console.log('==============================================================\n');
  });
}
