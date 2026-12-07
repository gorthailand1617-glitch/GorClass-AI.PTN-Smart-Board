import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error Node ws module used only in Vitest integration test
import WebSocket from 'ws';
// @ts-expect-error ESM JS server module without d.ts
import { createLanServer } from '../../server/lanServer.mjs';
import { parseBoardProject, serializeBoardProject } from '../lib/boardStorage';
import { computeExitTicketSummary, transitionLessonPhase } from '../lib/lessonFlow';
import { computeLessonInsights } from '../lib/lessonInsights';
import { buildSheetsExportPayload, formatSheetsTsv } from '../lib/sheetsExport';
import { buildBalancedTeams } from '../lib/teamGrouping';
import {
  createBroadcastSigner,
  isValidBroadcastStage,
  verifySignedBroadcast,
} from '../lib/broadcastAuth';
import {
  aggregateDotVotes,
  clampBoardCamera,
  clampItemPan,
  clampItemZoom,
  cloneCanvasItemData,
  clusterStickyNotesByColor,
  computeBoardPinchCamera,
  computeBoardWheelCamera,
  computeFitAllBoardCamera,
  computePinchViewport,
  computeResizedItemGeometry,
  computeWheelViewport,
  convertStrokeToDrawingItem,
  createCanvasItem,
  createDefaultCanvasBoard,
  encodePresenterCommand,
  extractActiveStudentActivities,
  findNextStickySlot,
  hashStudentPresenter,
  isDarkHexColor,
  parsePresenterCommand,
  sanitizeBrainstormConfig,
  sanitizeHexColor,
  sanitizeStageForPublic,
  sanitizeStickyNoteData,
  sanitizeTextBoxData,
  sanitizeWebBrowserData,
  sortStickyNotesByVotes,
} from '../lib/canvasHelpers';
import { buildAttendanceCsv } from '../lib/csvExport';
import { generateDiagramFromOutline } from '../lib/diagramGenerator';
import {
  computeAlignmentGuides,
  findHitStrokeId,
  recognizeSmartInkStroke,
} from '../lib/smartInkEngine';
import {
  STEM_ELEMENT_CATALOG,
  computeConnectorGeometry,
  computeFrameCameraTransform,
  sanitizeCoBoardConfig,
  sanitizeConnectors,
  sanitizePresentationFrames,
  sanitizeStemElementData,
} from '../lib/connectorEngine';
import {
  buildBrainstormReportHtml,
  computeParticipationSummary,
  escapeHtml,
} from '../lib/reportExport';
import { computeVelocityWidthFactor } from '../lib/whiteboardEngine';
import {
  computeSelectionBounds,
  deleteSelection,
  duplicateSelection,
  isItemSelectedByLasso,
  isStrokeSelectedByLasso,
  pointInPolygon,
  resizeSelection,
  translateSelection,
} from '../lib/lassoEngine';
import {
  DEFAULT_BROWSER_URL,
  isInteractiveAppBrowserUrl,
  isLikelyFrameBlockedHost,
  isSafeDroppedImageUrl,
  isSafeExternalResourceUrl,
  isSafeMediaImageSrc,
  parseBrowserUrl,
  parseDroppedBoardContent,
  parseMediaUrl,
} from '../lib/mediaParser';
import {
  dehydrateStageForBroadcast,
  extractMediaBlobs,
  hashMediaDataUrl,
  hydrateStageFromCache,
  isMediaRef,
} from '../lib/stageMediaCodec';
import {
  computeTimerDisplay,
  createCustomTimerPayload,
  pauseTimerPayload,
  resetTimerPayload,
  startTimerPayload,
} from '../lib/timerEngine';
import {
  createLanControllerSync,
  createLanStageSync,
  createLanStudentSync,
  type WebSocketCtor,
} from '../services/sync/lanWsSyncAdapter';
import {
  clearLocalSyncMemoryForTests,
  createLocalControllerSync,
  createLocalStageSync,
  createLocalStudentSync,
} from '../services/sync/localSyncAdapter';
import type { ResponseDoc, WhiteboardStroke } from '../types';

const WsCtor = WebSocket as unknown as WebSocketCtor;

function waitFor(ms = 40): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('v3.0 Canvas Helpers, Media & Board Storage', () => {
  it('allows PhET / GeoGebra and validates safe HTTPS external resources', () => {
    const phet = parseMediaUrl('https://phet.colorado.edu/sims/html/balloons/latest/balloons_en.html');
    expect(phet.ok).toBe(true);
    if (phet.ok) expect(phet.mediaType).toBe('embed');

    const ggb = parseMediaUrl('https://www.geogebra.org/m/abcdef12');
    expect(ggb.ok).toBe(true);

    expect(isSafeExternalResourceUrl('https://forms.gle/abc123')).toBe(true);
    expect(isSafeExternalResourceUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeExternalResourceUrl('http://insecure.example.com')).toBe(false);
  });

  it('serializes and parses .gorclass.json while stripping unsafe media items on import', () => {
    const board = createDefaultCanvasBoard();
    const poll = createCanvasItem('poll');
    const badImage = createCanvasItem('image', {
      data: {
        kind: 'image',
        mediaType: 'image',
        title: 'Bad',
        url: 'data:image/svg+xml;base64,PHN2Zz4=',
        annotations: [],
      },
    });
    board.pages[0].items.push(poll, badImage);

    const json = serializeBoardProject({ title: 'Physics v3', board, notes: 'Note A' });
    const loaded = parseBoardProject(json);

    expect(loaded.schemaVersion).toBe(3);
    expect(loaded.board.pages[0].items).toHaveLength(1);
    expect(loaded.board.pages[0].items[0].type).toBe('poll');

    const acts = extractActiveStudentActivities(loaded.board);
    expect(acts.polls).toHaveLength(1);
  });

  it('exports cumulative student scores safely in CSV ปถ.05', () => {
    const csv = buildAttendanceCsv(
      [{ sid: 's1', no: '1', nickname: 'กอร์', joinedAt: 1_700_000_000_000, status: 'present' }],
      { pin: '1973', scores: { s1: 12 } },
    );
    expect(csv).toContain('คะแนนสะสม');
    expect(csv).toContain(',12,');
  });

  it('sanitizes canvas secrets/SIDs, rejects credential URLs, and hardens .gorclass.json imports', () => {
    // 1. Credential URL rejection
    expect(parseMediaUrl('https://user:secret@www.youtube.com/watch?v=dQw4w9WgXcQ').ok).toBe(false);
    expect(isSafeExternalResourceUrl('https://user:secret@example.com')).toBe(false);

    // 2. Canvas payload sanitization
    const board = createDefaultCanvasBoard();
    const note = createCanvasItem('note', {
      data: {
        kind: 'note',
        data: {
          title: 'Q1',
          text: '1+1=?',
          answerPreview: '2',
          isRevealed: false,
          color: 'amber',
        },
      },
    });
    const poll = createCanvasItem('poll', {
      data: {
        kind: 'poll',
        data: {
          question: 'Pick A',
          options: [{ id: 'A', label: 'A' }],
          counts: {},
          total: 0,
          showResults: false,
          correctOptionId: 'A',
          resetNonce: 0,
        },
      },
    });
    const buzzer = createCanvasItem('buzzer', {
      data: {
        kind: 'buzzer',
        data: {
          prompt: 'Fast',
          isOpen: true,
          winners: [{ no: '1', nickname: 'กอร์', ts: 100, sid: 'secret-sid' } as any],
          resetNonce: 0,
        },
      },
    });
    const commentWall = createCanvasItem('comment_wall', {
      data: {
        kind: 'comment_wall',
        data: {
          prompt: 'Discuss',
          autoApprove: false,
          comments: [{ id: 'c1', no: '1', nickname: 'กอร์', text: 'ดีมาก', ts: 100, sid: 'secret-sid' } as any],
          resetNonce: 0,
        },
      },
    });
    board.pages[0].items.push(note, poll, buzzer, commentWall);

    const sanitized = sanitizeStageForPublic({
      widget: 'canvas',
      payload: { kind: 'canvas', data: board },
      isRevealed: false,
      isBlackout: false,
      blackoutMessage: '',
      trafficResetNonce: 0,
      updatedAt: 0,
    });
    if (sanitized.payload.kind !== 'canvas') throw new Error('Expected canvas');
    const items = sanitized.payload.data.pages[0].items;
    expect((items[0].data as any).data.answerPreview).toBeUndefined();
    expect((items[1].data as any).data.correctOptionId).toBeNull();
    expect((items[2].data as any).data.winners[0].sid).toBeUndefined();
    expect((items[3].data as any).data.comments[0].sid).toBeUndefined();

    // 3. Hardened board import (including malformed timer/sound/randomizer)
    const malformedJson = JSON.stringify({
      schemaVersion: 3,
      board: {
        activePageIndex: Number.NaN,
        sharedResource: { url: 'https://forms.gle/ok', title: { bad: true }, pushedAt: 1 },
        pages: [
          {
            id: 'p1',
            title: 'Test',
            background: 'dark',
            items: [
              { id: 'x', type: 'poll', data: 'bad' },
              { id: 't1', type: 'timer', data: { kind: 'timer', data: {} } },
              { id: 's1', type: 'sound', data: { kind: 'sound', data: { thresholdDb: 999 } } },
              { id: 'r1', type: 'randomizer', data: { kind: 'randomizer', data: {} } },
            ],
            strokes: [
              { id: 's1', tool: 'pen', color: '#fff', width: 4, points: [[Number.NaN, 0.5]] },
            ],
          },
        ],
      },
      roster: [{ bad: true }, { sid: 's1', no: '1', nickname: 'โอเค' }],
    });
    const parsed = parseBoardProject(malformedJson);
    expect(parsed.board.activePageIndex).toBe(0);
    expect(parsed.board.sharedResource).toBeNull();
    // Broken `poll` & empty-phases `timer` are dropped; `sound` & `randomizer` are safely defaulted
    expect(parsed.board.pages[0].items).toHaveLength(2);
    const parsedSound = parsed.board.pages[0].items[0].data;
    const parsedRand = parsed.board.pages[0].items[1].data;
    expect(parsedSound.kind === 'sound' && parsedSound.data.thresholdDb).toBe(95);
    expect(parsedRand.kind === 'randomizer' && Array.isArray(parsedRand.data.customOptions)).toBe(true);
    expect(parsed.board.pages[0].strokes).toHaveLength(0);
    expect(parsed.roster).toHaveLength(1);
  });

  it('supports v3.1 stopwatch/custom timer, per-item zoom, customRoles, displayMode, and 8 poll options', () => {
    // 1. Stopwatch & Custom Countdown math
    const sw0 = createCustomTimerPayload('stopwatch', 0, 'Count Up', true, 1000);
    expect(computeTimerDisplay(sw0, 1000).remainingSec).toBe(0);
    const swRun = startTimerPayload(sw0, 1000);
    expect(computeTimerDisplay(swRun, 6000).remainingSec).toBe(5);
    const swPause = pauseTimerPayload(swRun, 6000);
    expect(swPause.isRunning).toBe(false);
    expect(swPause.remainingSec).toBe(5);
    expect(resetTimerPayload(swPause, 7000).remainingSec).toBe(0);

    // 2. Import/sanitize zoom, stopwatch mode, customRoles, displayMode, and 8 poll options
    const board = createDefaultCanvasBoard();
    const timer = createCanvasItem('timer', {
      zoom: 1.75,
      data: { kind: 'timer', data: sw0 },
    });
    const rand = createCanvasItem('randomizer', {
      data: {
        kind: 'randomizer',
        data: {
          mode: 'roles',
          customOptions: ['A'],
          customRoles: ['หัวหน้า', 'คนจด'],
          selectedText: null,
          spinNonce: 0,
          remainingCount: 0,
          totalCount: 0,
          ttsEnabled: true,
        },
      },
    });
    const cw = createCanvasItem('comment_wall', {
      data: {
        kind: 'comment_wall',
        data: { prompt: 'ถาม', autoApprove: true, displayMode: 'popup', comments: [], resetNonce: 0 },
      },
    });
    const poll8 = createCanvasItem('poll', {
      data: {
        kind: 'poll',
        data: {
          question: 'Q',
          options: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((id) => ({ id, label: id })),
          counts: {},
          total: 0,
          showResults: true,
          resetNonce: 0,
        },
      },
    });
    board.pages[0].items.push(timer, rand, cw, poll8);

    const json = serializeBoardProject({ title: 'v3.1', board });
    const parsed = parseBoardProject(json);
    const items = parsed.board.pages[0].items;
    expect(items[0].zoom).toBe(1.75);
    expect(items[0].data.kind === 'timer' && items[0].data.data.mode).toBe('stopwatch');
    expect(items[1].data.kind === 'randomizer' && items[1].data.data.customRoles).toEqual([
      'หัวหน้า',
      'คนจด',
    ]);
    expect(items[2].data.kind === 'comment_wall' && items[2].data.data.displayMode).toBe('popup');
    expect(items[3].data.kind === 'poll' && items[3].data.data.options).toHaveLength(8);

    // sanitizeStageForPublic keeps displayMode while preserving strict stage sanitization
    const sanitized = sanitizeStageForPublic({
      widget: 'canvas',
      payload: { kind: 'canvas', data: parsed.board },
      isRevealed: false,
      isBlackout: false,
      blackoutMessage: '',
      trafficResetNonce: 0,
      updatedAt: 0,
    });
    if (sanitized.payload.kind !== 'canvas') throw new Error('Expected canvas');
    const scw = sanitized.payload.data.pages[0].items[2].data;
    expect(scw.kind === 'comment_wall' && scw.data.displayMode).toBe('popup');

    // NaN timer values never produce NaN remainingSec
    const nanTimer = computeTimerDisplay({
      mode: 'countdown',
      phases: [{ id: 'p', label: 'P', durationSec: Number.NaN, color: 'cyan' }],
      currentPhaseIndex: 0,
      remainingSec: Number.NaN,
      isRunning: true,
      startedAtMs: Number.NaN,
      updatedAtMs: 0,
      ttsEnabled: false,
    });
    expect(Number.isFinite(nanTimer.remainingSec)).toBe(true);
  });

  it('signs and verifies ECDSA P-256 Broadcast frames and rejects forged/spoofed payloads', async () => {
    const teacherSigner = await createBroadcastSigner();
    const attackerSigner = await createBroadcastSigner();
    expect(teacherSigner).not.toBeNull();
    expect(attackerSigner).not.toBeNull();
    if (!teacherSigner || !attackerSigner) return;

    const board = createDefaultCanvasBoard();
    const validStage = {
      widget: 'canvas' as const,
      payload: { kind: 'canvas' as const, data: board },
      isRevealed: false,
      isBlackout: false,
      blackoutMessage: '',
      trafficResetNonce: 0,
      updatedAt: Date.now(),
    };

    const envelope = await teacherSigner.sign({ stage: validStage });
    expect(envelope).not.toBeNull();

    // Valid teacher frame passes
    const verified = await verifySignedBroadcast<{ stage: unknown }>(
      envelope,
      teacherSigner.publicJwk,
      0,
    );
    expect(verified).not.toBeNull();
    expect(verified?.seq).toBe(1);
    expect(isValidBroadcastStage(verified?.data.stage)).toBe(true);

    // Replay with same/lower seq fails
    const replay = await verifySignedBroadcast<{ stage: unknown }>(
      envelope,
      teacherSigner.publicJwk,
      1,
    );
    expect(replay).toBeNull();

    // Attacker signature fails against teacher public key
    const spoofed = await attackerSigner.sign({ stage: validStage });
    const rejected = await verifySignedBroadcast<{ stage: unknown }>(
      spoofed,
      teacherSigner.publicJwk,
      0,
    );
    expect(rejected).toBeNull();

    // Tampered raw payload fails signature check
    const tampered = { ...envelope!, raw: envelope!.raw.replace('canvas', 'tamper') };
    expect(await verifySignedBroadcast(tampered, teacherSigner.publicJwk, 0)).toBeNull();

    // Structural validator rejects malformed canvas & extreme future timestamps
    expect(isValidBroadcastStage({ updatedAt: Date.now() })).toBe(false);
    expect(
      isValidBroadcastStage({
        ...validStage,
        updatedAt: Number.MAX_SAFE_INTEGER,
      }),
    ).toBe(false);
    expect(
      isValidBroadcastStage({
        ...validStage,
        payload: { kind: 'canvas', data: { pages: [], activePageIndex: 0 } },
      }),
    ).toBe(false);
  });

  it('supports v3.2 student presenter hashes, <=500 char commands, and panX/panY/liveMeter sanitization', () => {
    // 1. Presenter hash never exposes raw sid
    const hash = hashStudentPresenter('1973', 'secret-student-uuid');
    expect(hash.startsWith('prs-')).toBe(true);
    expect(hash).not.toContain('secret-student-uuid');
    expect(hash).toBe(hashStudentPresenter('1973', 'secret-student-uuid'));

    // 2. Encode long 100-point stroke into <= 480 chars and parse back safely
    const longStroke = Array.from({ length: 100 }, (_, i) => [i / 100, (i % 10) / 10] as [number, number]);
    const encoded = encodePresenterCommand({
      kind: 'stroke',
      stroke: { id: 's1', tool: 'pen', color: '#22d3ee', width: 4, points: longStroke },
      nonce: 42,
    });
    expect(encoded.length).toBeLessThanOrEqual(480);
    const decoded = parsePresenterCommand(encoded);
    expect(decoded?.kind).toBe('stroke');
    if (decoded?.kind === 'stroke') {
      expect(decoded.stroke.points.length).toBeGreaterThan(5);
      expect(decoded.stroke.color).toBe('#22d3ee');
    }

    // Malformed / oversized / invalid presenter command rejected
    expect(parsePresenterCommand('not json')).toBeNull();
    expect(parsePresenterCommand(JSON.stringify({ k: 'p', d: 99, n: 1 }))).toBeNull();

    // 3. sanitizeStageForPublic strips accidental `sid` on presenter, and boardStorage sanitizes pan & resets presenter/liveMeter
    const board = createDefaultCanvasBoard();
    const imgItem = createCanvasItem('image', {
      panX: 5,
      panY: -5,
      zoom: 1.8,
      data: {
        kind: 'image',
        mediaType: 'image',
        title: 'Slide 1',
        url: 'https://cdn.example.com/slide.png',
        annotations: [],
      },
    });
    const soundItem = createCanvasItem('sound', {
      data: {
        kind: 'sound',
        data: {
          thresholdDb: 70,
          sensitivity: 'normal',
          label: 'Lab',
          alertSound: true,
          liveMeter: { db: 80, peakDb: 82, bars: [10], ts: 1234 },
        },
      },
    });
    board.pages[0].items.push(imgItem, soundItem);
    board.presenter = {
      presenterHash: hash,
      no: '5',
      nickname: 'กอร์',
      canDraw: true,
      grantedAt: 100,
      sid: 'leak-sid',
    } as any;

    const sanitized = sanitizeStageForPublic({
      widget: 'canvas',
      payload: { kind: 'canvas', data: board },
      isRevealed: false,
      isBlackout: false,
      blackoutMessage: '',
      trafficResetNonce: 0,
      updatedAt: 0,
    });
    if (sanitized.payload.kind !== 'canvas') throw new Error('Expected canvas');
    expect((sanitized.payload.data.presenter as any)?.sid).toBeUndefined();

    const imported = parseBoardProject(serializeBoardProject({ title: 'v3.2', board }));
    expect(imported.board.presenter).toBeNull();
    expect(imported.board.pages[0].items[0].panX).toBe(1.5);
    expect(imported.board.pages[0].items[0].panY).toBe(-1.5);
    const impSound = imported.board.pages[0].items[1].data;
    expect(impSound.kind === 'sound' && impSound.data.liveMeter).toBeNull();
  });
});

describe('v3.0 Generic Activity Sync & Role Isolation', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('syncs hand_raise, poll, comment, and buzzer locally with lock enforcement', async () => {
    clearLocalSyncMemoryForTests();
    const ctrl = createLocalControllerSync();
    const stage = createLocalStageSync();
    const stu = createLocalStudentSync();

    await ctrl.createOrResumeSession({ pin: '3344', title: 'v3 Local' });
    await stu.joinSession('3344', { sid: 's1', no: '1', nickname: 'กอร์' });

    let responses: ResponseDoc[] = [];
    const readResponses = () => responses;
    const unsub = ctrl.subscribeActivityResponses('3344', (r) => {
      responses = r;
    });

    await stu.submitActivityResponse('3344', 'poll:p1', 's1', 'A', 0);
    await stu.submitActivityResponse('3344', 'hand_raise', 's1', 'raised', 0);
    expect(readResponses()).toHaveLength(2);

    // When locked, poll submit & clear are blocked, but hand_raise remains allowed
    await ctrl.setLocked('3344', true);
    await expect(stu.submitActivityResponse('3344', 'poll:p1', 's1', 'B', 0)).rejects.toThrow();
    await expect(stu.clearActivityResponse('3344', 'poll:p1', 's1')).rejects.toThrow();
    await stu.clearActivityResponse('3344', 'hand_raise', 's1');
    expect(readResponses().filter((r) => r.actId === 'hand_raise')).toHaveLength(0);

    expect('subscribeActivityResponses' in stage).toBe(false);
    unsub();
  });

  it('syncs activity responses over LAN WebSocket and blocks unauthorized Stage access', async () => {
    const lan = createLanServer({ port: 0, host: '127.0.0.1' });
    const port = await lan.listen();
    const wsUrl = `ws://127.0.0.1:${port}/ws`;

    const ctrl = createLanControllerSync(wsUrl, WsCtor);
    const stage = createLanStageSync(wsUrl, WsCtor);
    const stu = createLanStudentSync(wsUrl, WsCtor);

    cleanups.push(async () => {
      ctrl.closeConnection();
      stage.closeConnection();
      stu.closeConnection();
      await lan.close();
    });

    await ctrl.createOrResumeSession({ pin: '9012', title: 'LAN v3' });
    await stu.joinSession('9012', { sid: 's9', no: '9', nickname: 'มะลิ' });

    let responses: ResponseDoc[] = [];
    const readResponses = () => responses;
    const unsub = ctrl.subscribeActivityResponses('9012', (r) => {
      responses = r;
    });
    await waitFor(50);

    await stu.submitActivityResponse('9012', 'comment:c1', 's9', 'เข้าใจแล้วครับ', 0);
    await waitFor(50);
    expect(readResponses()).toHaveLength(1);
    expect(readResponses()[0]?.answer).toBe('เข้าใจแล้วครับ');

    // Locked session must also block student clearActivityResponse on LAN
    await ctrl.setLocked('9012', true);
    await expect(stu.clearActivityResponse('9012', 'comment:c1', 's9')).rejects.toThrow();
    await ctrl.setLocked('9012', false);

    await ctrl.clearActivityResponses('9012', 'comment:c1', 's9');
    await waitFor(50);
    expect(readResponses()).toHaveLength(0);

    // Stage cannot subscribe to raw `responses` channel
    const rogue = new WebSocket(wsUrl);
    await new Promise<void>((resolve) => rogue.once('open', () => resolve()));
    const reply = await new Promise<any>((resolve) => {
      rogue.once('message', (raw: { toString(): string }) => resolve(JSON.parse(raw.toString())));
      rogue.send(
        JSON.stringify({ reqId: 'r1', action: 'subscribe', pin: '9012', channel: 'responses' }),
      );
    });
    expect(reply.type).toBe('error');
    expect(reply.code).toBe('FORBIDDEN');
    rogue.close();
    unsub();
  });

  it('creates, serializes, and sanitizes formatted T text box items safely', () => {
    const defaultText = createCanvasItem('text');
    expect(defaultText.type).toBe('text');
    expect(defaultText.data.kind).toBe('text');
    if (defaultText.data.kind !== 'text') throw new Error('Expected text item');
    expect(defaultText.data.data).toMatchObject({
      text: '',
      fontSize: 32,
      fontFamily: 'sans',
      color: '#ffffff',
      bold: false,
      italic: false,
      underline: false,
      align: 'left',
      bgStyle: 'none',
    });

    const board = createDefaultCanvasBoard();
    const styledText = createCanvasItem('text', {
      data: {
        kind: 'text',
        data: {
          text: 'สรุปสมการ E = mc^2',
          fontSize: 48,
          fontFamily: 'serif',
          color: '#22d3ee',
          bold: true,
          italic: true,
          underline: true,
          align: 'center',
          bgStyle: 'dark',
        },
      },
    });
    const maliciousText = createCanvasItem('text', {
      data: {
        kind: 'text',
        data: {
          text: 'ทดสอบ',
          fontSize: 999,
          fontFamily: 'comic' as unknown as 'sans',
          color: 'javascript:alert(1)',
          bold: true,
          italic: false,
          underline: false,
          align: 'justify' as unknown as 'left',
          bgStyle: 'neon' as unknown as 'none',
        },
      },
    });
    board.pages[0].items.push(styledText, maliciousText);

    const json = serializeBoardProject({ title: 'Text Test', board });
    const parsed = parseBoardProject(json);
    expect(parsed.board.pages[0].items).toHaveLength(2);
    const p1 = parsed.board.pages[0].items[0].data;
    const p2 = parsed.board.pages[0].items[1].data;
    expect(p1.kind === 'text' && p1.data).toMatchObject({
      text: 'สรุปสมการ E = mc^2',
      fontSize: 48,
      fontFamily: 'serif',
      color: '#22d3ee',
      bold: true,
      italic: true,
      underline: true,
      align: 'center',
      bgStyle: 'dark',
    });
    expect(p2.kind === 'text' && p2.data).toMatchObject({
      text: 'ทดสอบ',
      fontSize: 96,
      fontFamily: 'sans',
      color: '#ffffff',
      align: 'left',
      bgStyle: 'none',
    });

    const sanitized = sanitizeStageForPublic({
      widget: 'canvas',
      payload: { kind: 'canvas', data: board },
      isRevealed: false,
      isBlackout: false,
      blackoutMessage: '',
      trafficResetNonce: 0,
      updatedAt: 0,
    });
    if (sanitized.payload.kind !== 'canvas') throw new Error('Expected canvas');
    const pubMal = sanitized.payload.data.pages[0].items[1].data;
    expect(pubMal.kind === 'text' && pubMal.data.color).toBe('#ffffff');
    expect(sanitizeTextBoxData({ fontSize: 4 }).fontSize).toBe(16);
  });

  it('validates and round-trips custom board backgroundColor, backgroundImage, and backgroundFit safely', () => {
    expect(isDarkHexColor('#090D16')).toBe(true);
    expect(isDarkHexColor('#14532d')).toBe(true);
    expect(isDarkHexColor('#f8fafc')).toBe(false);
    expect(isDarkHexColor('#fefce8')).toBe(false);

    expect(sanitizeHexColor(' #fff ')).toBe('#fff');
    expect(sanitizeHexColor('#14532d')).toBe('#14532d');
    expect(sanitizeHexColor('red; background:url(javascript:alert(1))')).toBeUndefined();

    const safeImg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    const board = createDefaultCanvasBoard();
    board.pages[0].background = 'grid';
    board.pages[0].backgroundColor = '#14532d';
    board.pages[0].backgroundImage = safeImg;
    board.pages[0].backgroundFit = 'contain';

    board.pages.push({
      ...board.pages[0],
      id: 'page-2-bad',
      backgroundColor: 'expression(alert(1))',
      backgroundImage: 'data:image/svg+xml;base64,PHN2Zy8+',
      backgroundFit: 'contain',
    });

    const json = serializeBoardProject({ title: 'BG Test', board });
    const parsed = parseBoardProject(json);
    expect(parsed.board.pages[0].background).toBe('grid');
    expect(parsed.board.pages[0].backgroundColor).toBe('#14532d');
    expect(parsed.board.pages[0].backgroundImage).toBe(safeImg);
    expect(parsed.board.pages[0].backgroundFit).toBe('contain');

    expect(parsed.board.pages[1].backgroundColor).toBeUndefined();
    expect(parsed.board.pages[1].backgroundImage).toBeUndefined();

    // Unsafe SVG or JS data URL on page background is also stripped before public Stage sync
    board.pages[1].backgroundImage = 'javascript:alert(1)';
    const pub = sanitizeStageForPublic({
      widget: 'canvas',
      payload: { kind: 'canvas', data: board },
      isRevealed: false,
      isBlackout: false,
      blackoutMessage: '',
      trafficResetNonce: 0,
      updatedAt: 0,
    });
    if (pub.payload.kind !== 'canvas') throw new Error('Expected canvas');
    expect(pub.payload.data.pages[0].backgroundColor).toBe('#14532d');
    expect(pub.payload.data.pages[0].backgroundImage).toBe(safeImg);
    expect(pub.payload.data.pages[1].backgroundColor).toBeUndefined();
    expect(pub.payload.data.pages[1].backgroundImage).toBeUndefined();
  });

  it('selects, translates, resizes, duplicates, and deletes strokes + items via Lasso engine safely', () => {
    const poly: Array<[number, number]> = [
      [0.1, 0.1],
      [0.5, 0.1],
      [0.5, 0.5],
      [0.1, 0.5],
    ];
    expect(pointInPolygon([0.25, 0.25], poly)).toBe(true);
    expect(pointInPolygon([0.8, 0.8], poly)).toBe(false);

    const strokeIn: WhiteboardStroke = {
      id: 'st-in',
      tool: 'pen',
      color: '#22d3ee',
      width: 4,
      points: [
        [0.2, 0.2],
        [0.3, 0.3],
      ],
    };
    const strokeOut: WhiteboardStroke = {
      id: 'st-out',
      tool: 'pen',
      color: '#facc15',
      width: 4,
      points: [
        [0.8, 0.8],
        [0.9, 0.9],
      ],
    };
    expect(isStrokeSelectedByLasso(strokeIn, poly)).toBe(true);
    expect(isStrokeSelectedByLasso(strokeOut, poly)).toBe(false);

    const textIn = createCanvasItem('text', {
      x: 0.2,
      y: 0.2,
      w: 0.2,
      h: 0.1,
      data: {
        kind: 'text',
        data: {
          text: 'Lasso',
          fontSize: 32,
          fontFamily: 'sans',
          color: '#ffffff',
          bold: false,
          italic: false,
          underline: false,
          align: 'left',
          bgStyle: 'none',
        },
      },
    });
    const lockedIn = createCanvasItem('note', {
      x: 0.2,
      y: 0.2,
      w: 0.2,
      h: 0.2,
      locked: true,
    });
    expect(isItemSelectedByLasso(textIn, poly)).toBe(true);
    expect(isItemSelectedByLasso(lockedIn, poly)).toBe(false);

    const bounds = computeSelectionBounds([strokeIn], [textIn])!;
    expect(bounds.x).toBeCloseTo(0.2, 5);
    expect(bounds.y).toBeCloseTo(0.2, 5);
    expect(bounds.w).toBeCloseTo(0.2, 5);
    expect(bounds.h).toBeCloseTo(0.1, 5);

    // Translate rigidly with wall clamping
    const moved = translateSelection(
      [strokeIn, strokeOut],
      [textIn, lockedIn],
      new Set(['st-in']),
      new Set([textIn.id]),
      bounds,
      2,
      0.1,
    );
    expect(moved.bounds.x).toBeCloseTo(0.8, 5);
    expect(moved.bounds.y).toBeCloseTo(0.3, 5);
    expect(moved.strokes[0].points[0][0]).toBeCloseTo(0.8, 5);
    expect(moved.strokes[1].points[0]).toEqual([0.8, 0.8]); // unselected unchanged
    expect(moved.items[0].x).toBeCloseTo(0.8, 5);

    // Resize 2x scales stroke points, width, item size, and text fontSize (clamped <= 96)
    const resized = resizeSelection(
      [strokeIn],
      [textIn],
      new Set(['st-in']),
      new Set([textIn.id]),
      bounds,
      { x: 0.2, y: 0.2, w: 0.4, h: 0.2 },
    );
    expect(resized.strokes[0].width).toBe(8);
    expect(resized.strokes[0].points[1][0]).toBeCloseTo(0.4, 5);
    expect(resized.strokes[0].points[1][1]).toBeCloseTo(0.4, 5);
    expect(resized.items[0].w).toBeCloseTo(0.4, 5);
    expect(resized.items[0].data.kind === 'text' && resized.items[0].data.data.fontSize).toBe(64);

    // Duplicate generates fresh IDs & shifts selection
    const dup = duplicateSelection(
      [strokeIn],
      [textIn],
      new Set(['st-in']),
      new Set([textIn.id]),
      bounds,
      12,
    );
    expect(dup.nextStrokes).toHaveLength(2);
    expect(dup.nextItems).toHaveLength(2);
    expect(dup.newSelection.strokeIds[0]).not.toBe('st-in');
    expect(dup.newSelection.itemIds[0]).not.toBe(textIn.id);

    // Delete removes only selected items/strokes
    const deleted = deleteSelection(
      [strokeIn, strokeOut],
      [textIn, lockedIn],
      new Set(['st-in']),
      new Set([textIn.id]),
    );
    expect(deleted.strokes.map((s) => s.id)).toEqual(['st-out']);
    expect(deleted.items.map((it) => it.id)).toEqual([lockedIn.id]);
  });

  it('deduplicates large base64 images via mref hashes for fast Broadcast frames and re-hydrates safely on Stage', () => {
    const bigImgA = `data:image/jpeg;base64,${'A'.repeat(4096)}`;
    const bigImgB = `data:image/png;base64,${'B'.repeat(4096)}`;
    const refA = hashMediaDataUrl(bigImgA);
    const refB = hashMediaDataUrl(bigImgB);
    expect(isMediaRef(refA)).toBe(true);
    expect(refA).not.toBe(refB);
    expect(hashMediaDataUrl(bigImgA)).toBe(refA);

    const board = createDefaultCanvasBoard();
    board.pages[0].backgroundImage = bigImgB;
    const imgItem = createCanvasItem('image', {
      x: 0.1,
      y: 0.1,
      w: 0.4,
      h: 0.5,
      zoom: 1.68,
      panX: 0.12,
      panY: -0.05,
      data: {
        kind: 'image',
        mediaType: 'image',
        title: 'Photo',
        url: bigImgA,
        annotations: [],
      },
    });
    board.pages[0].items.push(imgItem);

    const stage = {
      widget: 'canvas' as const,
      payload: { kind: 'canvas' as const, data: board },
      isRevealed: false,
      isBlackout: false,
      blackoutMessage: '',
      trafficResetNonce: 0,
      updatedAt: 1000,
    };

    const knownRefs = new Set<string>();
    const { compactStage, newBlobs } = dehydrateStageForBroadcast(stage, knownRefs);
    expect(newBlobs).toHaveLength(2);
    expect(compactStage.payload.kind === 'canvas' && compactStage.payload.data.pages[0].backgroundImage).toBe(refB);
    expect(
      compactStage.payload.kind === 'canvas' &&
        compactStage.payload.data.pages[0].items[0].data.kind === 'image' &&
        compactStage.payload.data.pages[0].items[0].data.url,
    ).toBe(refA);
    // Original stage remains completely intact for Postgres durability
    expect(
      stage.payload.kind === 'canvas' &&
        stage.payload.data.pages[0].items[0].data.kind === 'image' &&
        stage.payload.data.pages[0].items[0].data.url,
    ).toBe(bigImgA);

    // Subsequent resize frames emit 0 duplicate media blobs
    knownRefs.add(refA);
    knownRefs.add(refB);
    const frame2 = dehydrateStageForBroadcast(stage, knownRefs);
    expect(frame2.newBlobs).toHaveLength(0);
    expect(JSON.stringify(frame2.compactStage).length).toBeLessThan(1200);

    // Empty Stage cache reports missingRefs and strips raw mref: strings cleanly
    const emptyCache = new Map<string, string>();
    const missingRes = hydrateStageFromCache(compactStage, emptyCache, null);
    expect(missingRes.missingRefs).toHaveLength(2);
    expect(
      missingRes.hydratedStage.payload.kind === 'canvas' &&
        missingRes.hydratedStage.payload.data.pages[0].items[0].data.kind === 'image' &&
        missingRes.hydratedStage.payload.data.pages[0].items[0].data.url,
    ).toBe('');

    // Extracting DB blobs or receiving media_blob populates Stage cache and restores full images + zoom/geometry
    const stageCache = new Map<string, string>();
    extractMediaBlobs(stage, stageCache);
    const hydrated = hydrateStageFromCache(compactStage, stageCache, null);
    expect(hydrated.missingRefs).toHaveLength(0);
    if (hydrated.hydratedStage.payload.kind !== 'canvas') throw new Error('Expected canvas');
    expect(hydrated.hydratedStage.payload.data.pages[0].backgroundImage).toBe(bigImgB);
    expect(
      hydrated.hydratedStage.payload.data.pages[0].items[0].data.kind === 'image' &&
        hydrated.hydratedStage.payload.data.pages[0].items[0].data.url,
    ).toBe(bigImgA);
    expect(hydrated.hydratedStage.payload.data.pages[0].items[0].zoom).toBe(1.68);
  });

  it('computes 8-point edge and corner resizing with opposite-edge anchoring and clamps', () => {
    const orig = { x: 0.3, y: 0.25, w: 0.4, h: 0.3 };

    // Edges keep opposite edge anchored
    const north = computeResizedItemGeometry(orig, 'n', 0.05, -0.1);
    expect(north.x).toBeCloseTo(0.3, 6);
    expect(north.w).toBeCloseTo(0.4, 6);
    expect(north.y).toBeCloseTo(0.15, 6);
    expect(north.y + north.h).toBeCloseTo(orig.y + orig.h, 6);

    const south = computeResizedItemGeometry(orig, 's', 0.05, 0.15);
    expect(south.x).toBeCloseTo(0.3, 6);
    expect(south.y).toBeCloseTo(0.25, 6);
    expect(south.h).toBeCloseTo(0.45, 6);

    const west = computeResizedItemGeometry(orig, 'w', -0.1, 0.05);
    expect(west.y).toBeCloseTo(0.25, 6);
    expect(west.h).toBeCloseTo(0.3, 6);
    expect(west.x).toBeCloseTo(0.2, 6);
    expect(west.x + west.w).toBeCloseTo(orig.x + orig.w, 6);

    const east = computeResizedItemGeometry(orig, 'e', 0.1, 0.05);
    expect(east.x).toBeCloseTo(0.3, 6);
    expect(east.y).toBeCloseTo(0.25, 6);
    expect(east.w).toBeCloseTo(0.5, 6);

    // Corners resize both axes cleanly with opposite corner anchored
    const nw = computeResizedItemGeometry(orig, 'nw', -0.1, -0.05);
    expect(nw.x).toBeCloseTo(0.2, 6);
    expect(nw.y).toBeCloseTo(0.2, 6);
    expect(nw.x + nw.w).toBeCloseTo(orig.x + orig.w, 6);
    expect(nw.y + nw.h).toBeCloseTo(orig.y + orig.h, 6);

    const ne = computeResizedItemGeometry(orig, 'ne', 0.1, -0.05);
    expect(ne.x).toBeCloseTo(0.3, 6);
    expect(ne.w).toBeCloseTo(0.5, 6);
    expect(ne.y).toBeCloseTo(0.2, 6);
    expect(ne.y + ne.h).toBeCloseTo(orig.y + orig.h, 6);

    const sw = computeResizedItemGeometry(orig, 'sw', -0.1, 0.1);
    expect(sw.x).toBeCloseTo(0.2, 6);
    expect(sw.x + sw.w).toBeCloseTo(orig.x + orig.w, 6);
    expect(sw.y).toBeCloseTo(0.25, 6);
    expect(sw.h).toBeCloseTo(0.4, 6);

    const se = computeResizedItemGeometry(orig, 'se', 0.15, 0.15);
    expect(se.x).toBeCloseTo(0.3, 6);
    expect(se.y).toBeCloseTo(0.25, 6);
    expect(se.w).toBeCloseTo(0.55, 6);
    expect(se.h).toBeCloseTo(0.45, 6);

    // Clamping to [0, 1] canvas edges
    const clampNW = computeResizedItemGeometry(orig, 'nw', -1, -1);
    expect(clampNW.x).toBe(0);
    expect(clampNW.y).toBe(0);
    expect(clampNW.x + clampNW.w).toBeCloseTo(orig.x + orig.w, 6);
    expect(clampNW.y + clampNW.h).toBeCloseTo(orig.y + orig.h, 6);

    const clampSE = computeResizedItemGeometry(orig, 'se', 2, 2);
    expect(clampSE.x + clampSE.w).toBeCloseTo(1, 6);
    expect(clampSE.y + clampSE.h).toBeCloseTo(1, 6);

    // Respects custom minimum size for text boxes without shifting opposite corner
    const minNW = computeResizedItemGeometry(orig, 'nw', 0.9, 0.9, { minW: 0.1, minH: 0.07 });
    expect(minNW.w).toBeCloseTo(0.1, 6);
    expect(minNW.h).toBeCloseTo(0.07, 6);
    expect(minNW.x + minNW.w).toBeCloseTo(orig.x + orig.w, 6);
    expect(minNW.y + minNW.h).toBeCloseTo(orig.y + orig.h, 6);
  });

  it('computes scroll-wheel and 2-finger pinch zoom with focal-point anchoring and [0.5, 4] bounds', () => {
    // 1. Clamping helpers
    expect(clampItemZoom(undefined)).toBe(1);
    expect(clampItemZoom(0.1)).toBe(0.5);
    expect(clampItemZoom(6.5)).toBe(4);
    expect(clampItemZoom(3.25)).toBe(3.25);
    expect(clampItemPan(Number.NaN)).toBe(0);
    expect(clampItemPan(-3)).toBe(-1.5);
    expect(clampItemPan(2.4)).toBe(1.5);

    // 2. Standard mouse wheel zoom in/out, deltaMode=1, trackpad ctrlKey, micro-delta anti-stall
    const wheelIn = computeWheelViewport({ zoom: 1, panX: 0, panY: 0 }, -100);
    expect(wheelIn.zoom).toBeGreaterThan(1);
    const wheelOut = computeWheelViewport({ zoom: 1.5, panX: 0, panY: 0 }, 100);
    expect(wheelOut.zoom).toBeLessThan(1.5);

    const lineModeIn = computeWheelViewport({ zoom: 1, panX: 0, panY: 0 }, -3, { deltaMode: 1 });
    expect(lineModeIn.zoom).toBeGreaterThan(1);

    const trackpadPinchIn = computeWheelViewport({ zoom: 1, panX: 0, panY: 0 }, -40, {
      ctrlKey: true,
    });
    expect(trackpadPinchIn.zoom).toBeGreaterThan(1.25);

    const microUp = computeWheelViewport({ zoom: 1, panX: 0, panY: 0 }, -1);
    expect(microUp.zoom).toBe(1.01);
    const microDown = computeWheelViewport({ zoom: 1, panX: 0, panY: 0 }, 1);
    expect(microDown.zoom).toBe(0.99);

    const clampedMax = computeWheelViewport({ zoom: 3.9, panX: 0, panY: 0 }, -200, {
      ctrlKey: true,
    });
    expect(clampedMax.zoom).toBe(4);
    const clampedMin = computeWheelViewport({ zoom: 0.55, panX: 0, panY: 0 }, 200, {
      ctrlKey: true,
    });
    expect(clampedMin.zoom).toBe(0.5);

    // 3. Off-center cursor focal anchoring & clean return when zooming back out
    const zoomedAtCursor = computeWheelViewport({ zoom: 1, panX: 0, panY: 0 }, -500, {
      focalNormX: 0.25,
      focalNormY: -0.25,
    });
    const ratioIn = zoomedAtCursor.zoom / 1;
    expect(zoomedAtCursor.panX).toBeCloseTo(0.25 - ratioIn * 0.25, 5);
    expect(zoomedAtCursor.panY).toBeCloseTo(-0.25 - ratioIn * -0.25, 5);

    const zoomedBack = computeWheelViewport(zoomedAtCursor, 240, {
      ctrlKey: true,
      focalNormX: 0.25,
      focalNormY: -0.25,
    });
    // Point under cursor stays consistent across zoom steps
    const expectedLocalX = (0.25 - zoomedAtCursor.panX) / zoomedAtCursor.zoom;
    const actualLocalX = (0.25 - zoomedBack.panX) / zoomedBack.zoom;
    expect(actualLocalX).toBeCloseTo(expectedLocalX, 4);

    // 4. 2-finger pinch-to-zoom math
    const box = { left: 100, top: 50, width: 400, height: 300 };

    // Doubling centered finger spread doubles zoom from 1 -> 2
    const pinchDouble = computePinchViewport(
      { zoom: 1, panX: 0, panY: 0 },
      { x: 250, y: 200 },
      { x: 350, y: 200 },
      { x: 200, y: 200 },
      { x: 400, y: 200 },
      box
    );
    expect(pinchDouble.zoom).toBe(2);
    expect(pinchDouble.panX).toBeCloseTo(0, 6);
    expect(pinchDouble.panY).toBeCloseTo(0, 6);

    // Halving finger spread halves zoom from 2 -> 1
    const pinchHalf = computePinchViewport(
      { zoom: 2, panX: 0, panY: 0 },
      { x: 200, y: 200 },
      { x: 400, y: 200 },
      { x: 250, y: 200 },
      { x: 350, y: 200 },
      box
    );
    expect(pinchHalf.zoom).toBe(1);

    // Off-center spread keeps midpoint locked under fingers
    const pinchOffCenter = computePinchViewport(
      { zoom: 1, panX: 0, panY: 0 },
      { x: 380, y: 125 },
      { x: 420, y: 125 },
      { x: 360, y: 125 },
      { x: 440, y: 125 },
      box
    );
    // Midpoint (400, 125) relative to center (300, 200) is (+0.25, -0.25)
    expect(pinchOffCenter.zoom).toBe(2);
    expect(pinchOffCenter.panX).toBeCloseTo(-0.25, 5);
    expect(pinchOffCenter.panY).toBeCloseTo(0.25, 5);

    // Equal-distance 2-finger pan moves content 1:1
    const pinchPanOnly = computePinchViewport(
      { zoom: 2, panX: 0, panY: 0 },
      { x: 250, y: 200 },
      { x: 350, y: 200 },
      { x: 330, y: 260 },
      { x: 430, y: 260 },
      box
    );
    expect(pinchPanOnly.zoom).toBe(2);
    expect(pinchPanOnly.panX).toBeCloseTo(80 / 400, 5);
    expect(pinchPanOnly.panY).toBeCloseTo(60 / 300, 5);

    // Tiny finger distance (< 8px) safely returns clamped original viewport
    const tinyPinch = computePinchViewport(
      { zoom: 1.5, panX: 0.2, panY: -0.1 },
      { x: 300, y: 200 },
      { x: 304, y: 200 },
      { x: 200, y: 200 },
      { x: 400, y: 200 },
      box
    );
    expect(tinyPinch).toEqual({ zoom: 1.5, panX: 0.2, panY: -0.1 });

    // Clamps zoom to 4 and pan to [-1.5, 1.5]
    const pinchClamped = computePinchViewport(
      { zoom: 2, panX: 0, panY: 0 },
      { x: 290, y: 200 },
      { x: 310, y: 200 },
      { x: 1000, y: 800 },
      { x: 1600, y: 800 },
      box
    );
    expect(pinchClamped.zoom).toBe(4);
    expect(pinchClamped.panX).toBe(1.5);
    expect(pinchClamped.panY).toBe(1.5);
  });

  it('validates browser URLs, blocks unsafe/SSRF hosts, auto-embeds media, and strips browser history on Stage', () => {
    // 1. Valid HTTPS, domain shorthand, and Thai search query
    const direct = parseBrowserUrl('https://www.desmos.com/calculator');
    expect(direct.ok).toBe(true);
    if (direct.ok) {
      expect(direct.url).toBe('https://www.desmos.com/calculator');
      expect(direct.title).toBe('desmos.com');
    }

    const domainOnly = parseBrowserUrl('desmos.com/calculator');
    expect(domainOnly.ok).toBe(true);
    if (domainOnly.ok) {
      expect(domainOnly.url).toBe('https://desmos.com/calculator');
    }

    const thaiQuery = parseBrowserUrl('กฎของนิวตัน ฟิสิกส์');
    expect(thaiQuery.ok).toBe(true);
    if (thaiQuery.ok) {
      expect(thaiQuery.url).toContain('https://th.wikipedia.org/w/index.php?search=');
      expect(thaiQuery.title).toContain('ค้นหา:');
    }

    const numericQuery = parseBrowserUrl('3.14');
    expect(numericQuery.ok).toBe(true);
    if (numericQuery.ok) {
      expect(numericQuery.url).toContain('https://th.wikipedia.org/w/index.php?search=3.14');
    }

    // 2. Auto-upgrade YouTube / Google Slides / Canva into embeddable URLs
    const yt = parseBrowserUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(yt.ok).toBe(true);
    if (yt.ok) {
      expect(yt.url).toContain('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
      expect(yt.upgradedFromEmbed).toBe(true);
    }

    const slides = parseBrowserUrl('https://docs.google.com/presentation/d/abcDEF12345/edit');
    expect(slides.ok).toBe(true);
    if (slides.ok) {
      expect(slides.url).toContain('https://docs.google.com/presentation/d/abcDEF12345/embed');
      expect(slides.upgradedFromEmbed).toBe(true);
    }

    // 3. Reject dangerous schemes, credentials, localhost, private/link-local IPs, and .local hostnames
    const unsafeInputs = [
      '',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'http://example.com',
      'https://user:pass@example.com',
      'https://localhost:3000',
      'https://localhost..',
      'https://127.0.0.1/admin',
      'https://192.168.1.1/router',
      'https://10.0.0.5',
      'https://172.16.0.1',
      'https://100.64.0.1',
      'https://[::1]/test',
      'https://[::127.0.0.1]/test',
      'https://[fe90::1]/test',
      'https://[64:ff9b::7f00:1]/test',
      'https://[2002:7f00:1::]/test',
      'https://printer.local',
      'https://intranet',
      `https://example.com/${'a'.repeat(2050)}`,
    ];
    for (const bad of unsafeInputs) {
      expect(parseBrowserUrl(bad).ok).toBe(false);
    }

    // 4. Frame-blocked detection
    expect(isLikelyFrameBlockedHost('https://www.google.com/search?q=science')).toBe(true);
    expect(isLikelyFrameBlockedHost('https://github.com/openai')).toBe(true);
    expect(isLikelyFrameBlockedHost('https://th.wikipedia.org/wiki/หน้าหลัก')).toBe(false);
    expect(isLikelyFrameBlockedHost('https://www.desmos.com/calculator')).toBe(false);

    // 5. sanitizeWebBrowserData & Stage isolation + .gorclass.json storage round-trip
    const clean = sanitizeWebBrowserData({
      url: 'https://www.desmos.com/calculator',
      title: 'Desmos Graph',
      history: [
        'https://th.wikipedia.org/wiki/หน้าหลัก',
        'javascript:alert(1)',
        'https://www.desmos.com/calculator',
      ],
      historyIndex: 1,
      reloadNonce: 3,
    });
    expect(clean.url).toBe('https://www.desmos.com/calculator');
    expect(clean.history).toEqual([
      'https://th.wikipedia.org/wiki/%E0%B8%AB%E0%B8%99%E0%B9%89%E0%B8%B2%E0%B8%AB%E0%B8%A5%E0%B8%B1%E0%B8%81',
      'https://www.desmos.com/calculator',
    ]);
    expect(clean.historyIndex).toBe(1);
    expect(clean.reloadNonce).toBe(3);

    const fallbackClean = sanitizeWebBrowserData({
      url: 'javascript:alert(1)',
      title: '',
      history: ['http://192.168.1.1'],
      historyIndex: 99,
      reloadNonce: -5,
    });
    expect(fallbackClean.url).toBe(DEFAULT_BROWSER_URL);
    expect(fallbackClean.history).toEqual([DEFAULT_BROWSER_URL]);
    expect(fallbackClean.historyIndex).toBe(0);
    expect(fallbackClean.reloadNonce).toBe(0);

    const board = createDefaultCanvasBoard();
    const browserItem = createCanvasItem('browser', {
      data: {
        kind: 'browser',
        data: clean,
      },
    });
    board.pages[0].items.push(browserItem);

    // Stage sanitization strips teacher browsing history down to active URL only
    const publicStage = sanitizeStageForPublic({
      widget: 'canvas',
      isBlackout: false,
      blackoutMessage: '',
      isRevealed: false,
      trafficResetNonce: 0,
      updatedAt: 1,
      payload: { kind: 'canvas', data: board },
    });
    const stageBrowser =
      publicStage.payload.kind === 'canvas' && publicStage.payload.data.pages[0].items[0];
    expect(stageBrowser && stageBrowser.data.kind === 'browser').toBe(true);
    if (stageBrowser && stageBrowser.data.kind === 'browser') {
      expect(stageBrowser.data.data.url).toBe('https://www.desmos.com/calculator');
      expect(stageBrowser.data.data.history).toEqual(['https://www.desmos.com/calculator']);
      expect(stageBrowser.data.data.historyIndex).toBe(0);
      expect(stageBrowser.data.data.reloadNonce).toBe(3);
    }

    // Storage round-trip preserves valid browser widget and sanitizes malicious payload on import
    const saved = serializeBoardProject({ title: 'วิชาคณิตศาสตร์', board });
    const loaded = parseBoardProject(saved);
    const loadedItem = loaded.board.pages[0].items[0];
    expect(loadedItem.data.kind).toBe('browser');
    if (loadedItem.data.kind === 'browser') {
      expect(loadedItem.data.data.url).toBe('https://www.desmos.com/calculator');
    }

    const maliciousJson = JSON.stringify({
      schemaVersion: 3,
      appName: 'GorClass AI • PTN Smart Board',
      savedAt: Date.now(),
      title: 'XSS Test',
      board: {
        ...board,
        pages: [
          {
            ...board.pages[0],
            items: [
              {
                ...browserItem,
                data: {
                  kind: 'browser',
                  data: {
                    url: 'javascript:alert(1)',
                    title: 'Bad',
                    history: ['http://localhost:3000'],
                    historyIndex: 0,
                  },
                },
              },
            ],
          },
        ],
      },
    });
    const loadedMalicious = parseBoardProject(maliciousJson);
    const sanitizedItem = loadedMalicious.board.pages[0].items[0];
    expect(sanitizedItem.data.kind).toBe('browser');
    if (sanitizedItem.data.kind === 'browser') {
      expect(sanitizedItem.data.data.url).toBe(DEFAULT_BROWSER_URL);
    }
  });

  it('supports Phase 2 sticky notes, anonymous dot voting, auto-cluster, sort, templates, and Stage isolation', () => {
    // 1. Sticky note & brainstorm config sanitization
    const cleanSticky = sanitizeStickyNoteData({
      color: 'invalid' as unknown as 'yellow',
      text: 'A'.repeat(400),
      authorLabel: '   #12 นนท์   ',
      votes: -5,
      teacherVotes: 2,
      sourceSubmissionKey: 'cmt-1-secret',
    });
    expect(cleanSticky.color).toBe('yellow');
    expect(cleanSticky.text.length).toBe(300);
    expect(cleanSticky.authorLabel).toBe('#12 นนท์');
    expect(cleanSticky.votes).toBe(0);
    expect(cleanSticky.teacherVotes).toBe(2);
    expect(cleanSticky.sourceSubmissionKey).toBe('cmt-1-secret');

    const cleanCfg = sanitizeBrainstormConfig({
      allowStudentStickies: true,
      votingOpen: true,
      maxVotesPerStudent: 99,
      voteResetNonce: 2,
      submitResetNonce: -1,
    });
    expect(cleanCfg).toEqual({
      allowStudentStickies: true,
      votingOpen: true,
      maxVotesPerStudent: 10,
      voteResetNonce: 2,
      submitResetNonce: 0,
    });

    // 2. Auto-cluster by color & sort by votes leave non-sticky / locked stickies untouched
    const textItem = createCanvasItem('text', { id: 'txt-1', x: 0.7, y: 0.7 });
    const sPink = createCanvasItem('sticky', {
      id: 'st-pink',
      data: { kind: 'sticky', data: { text: 'ไอเดียชมพู', color: 'pink', votes: 5 } },
    });
    const sYellow = createCanvasItem('sticky', {
      id: 'st-yellow',
      data: { kind: 'sticky', data: { text: 'ไอเดียเหลือง', color: 'yellow', votes: 1 } },
    });
    const sMint = createCanvasItem('sticky', {
      id: 'st-mint',
      data: { kind: 'sticky', data: { text: 'ไอเดียมินต์', color: 'mint', votes: 8 } },
    });
    const sLocked = createCanvasItem('sticky', {
      id: 'st-locked',
      x: 0.81,
      y: 0.72,
      locked: true,
      data: { kind: 'sticky', data: { text: 'ตรึงไว้', color: 'lavender', votes: 99 } },
    });

    const clustered = clusterStickyNotesByColor([textItem, sPink, sYellow, sMint, sLocked]);
    expect(clustered.find((i) => i.id === 'txt-1')?.x).toBe(0.7);
    expect(clustered.find((i) => i.id === 'st-locked')?.x).toBe(0.81);
    const cy = clustered.find((i) => i.id === 'st-yellow')!;
    const cp = clustered.find((i) => i.id === 'st-pink')!;
    const cm = clustered.find((i) => i.id === 'st-mint')!;
    // Canonical order: yellow < pink < mint on X axis, bounded inside [0, 1]
    expect(cy.x).toBeLessThan(cp.x);
    expect(cp.x).toBeLessThan(cm.x);
    for (const c of [cy, cp, cm]) {
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.x + c.w).toBeLessThanOrEqual(1);
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.y + c.h).toBeLessThanOrEqual(1);
    }

    const sorted = sortStickyNotesByVotes([textItem, sYellow, sPink, sMint, sLocked]);
    const sm = sorted.find((i) => i.id === 'st-mint')!;
    const sp = sorted.find((i) => i.id === 'st-pink')!;
    const sy = sorted.find((i) => i.id === 'st-yellow')!;
    // Votes: mint (8) top-left -> pink (5) top-right -> yellow (1) next row (2-column grid for 3 cards)
    expect(sm.y).toBe(sp.y);
    expect(sm.x).toBeLessThan(sp.x);
    expect(sy.y).toBeGreaterThan(sp.y);
    expect(sorted.find((i) => i.id === 'st-locked')?.x).toBe(0.81);

    // 3. findNextStickySlot finds open slot avoiding occupied card
    const nextSlot = findNextStickySlot([sYellow]);
    expect(nextSlot.x).toBeGreaterThanOrEqual(0);
    expect(nextSlot.y).toBeGreaterThanOrEqual(0);

    // 4. Dot-vote aggregation enforces quota, deduplicates per student, ignores unknown IDs & old nonces
    const validIds = new Set(['st-pink', 'st-yellow', 'st-mint']);
    const dotResponses: ResponseDoc[] = [
      // Duplicate + exceeds quota (max 2) + unknown ID -> counts only ['st-pink', 'st-mint']
      {
        sid: 'stu-1',
        actId: 'dotvote:page-1',
        answer: JSON.stringify(['st-pink', 'st-pink', 'unknown-id', 'st-mint', 'st-yellow']),
        ts: 100,
        isApproved: true,
        resetNonce: 1,
      },
      // Old resetNonce -> ignored
      {
        sid: 'stu-2',
        actId: 'dotvote:page-1',
        answer: JSON.stringify(['st-yellow']),
        ts: 101,
        isApproved: true,
        resetNonce: 0,
      },
      // Valid single vote
      {
        sid: 'stu-3',
        actId: 'dotvote:page-1',
        answer: JSON.stringify(['st-mint']),
        ts: 102,
        isApproved: true,
        resetNonce: 1,
      },
      // Malformed JSON -> safely skipped
      {
        sid: 'stu-4',
        actId: 'dotvote:page-1',
        answer: '{bad-json',
        ts: 103,
        isApproved: true,
        resetNonce: 1,
      },
    ];
    const counts = aggregateDotVotes(dotResponses, 'page-1', 1, validIds, 2);
    expect(counts).toEqual({ 'st-pink': 1, 'st-mint': 2 });

    // 5. extractActiveStudentActivities & Stage stripping of private sticky metadata + Brainstorm templates round-trip
    const board = createDefaultCanvasBoard();
    board.pages[0].background = 'swot';
    board.pages[0].brainstorm = cleanCfg;
    board.pages[0].items.push({
      ...sPink,
      data: {
        kind: 'sticky',
        data: {
          text: 'แนวคิดเด่น',
          color: 'pink',
          votes: 4,
          teacherVotes: 1,
          sourceSubmissionKey: 'internal-key',
        },
      },
    });

    const acts = extractActiveStudentActivities(board);
    expect(acts.brainstorm).not.toBeNull();
    expect(acts.brainstorm?.config.allowStudentStickies).toBe(true);
    expect(acts.brainstorm?.stickies).toHaveLength(1);

    const publicStage = sanitizeStageForPublic({
      widget: 'canvas',
      isBlackout: false,
      blackoutMessage: '',
      isRevealed: false,
      trafficResetNonce: 0,
      updatedAt: 1,
      payload: { kind: 'canvas', data: board },
    });
    const publicSticky =
      publicStage.payload.kind === 'canvas' && publicStage.payload.data.pages[0].items[0];
    expect(publicSticky && publicSticky.data.kind === 'sticky').toBe(true);
    if (publicSticky && publicSticky.data.kind === 'sticky') {
      expect(publicSticky.data.data.votes).toBe(4);
      expect(publicSticky.data.data.teacherVotes).toBeUndefined();
      expect(publicSticky.data.data.sourceSubmissionKey).toBeUndefined();
    }

    for (const tpl of ['swot', 'fishbone', 'empathy', 'exit_ticket'] as const) {
      board.pages[0].background = tpl;
      const saved = serializeBoardProject({ title: `Template ${tpl}`, board });
      const loaded = parseBoardProject(saved);
      expect(loaded.board.pages[0].background).toBe(tpl);
      expect(loaded.board.pages[0].brainstorm).toEqual(cleanCfg);
      expect(loaded.board.pages[0].items[0].data.kind).toBe('sticky');
    }

    // cloneCanvasItemData resets votes, teacherVotes, and sourceSubmissionKey on cloned stickies
    const clonedStickyData = cloneCanvasItemData(board.pages[0].items[0].data);
    expect(clonedStickyData.kind).toBe('sticky');
    if (clonedStickyData.kind === 'sticky') {
      expect(clonedStickyData.data.text).toBe('แนวคิดเด่น');
      expect(clonedStickyData.data.color).toBe('pink');
      expect(clonedStickyData.data.votes).toBe(0);
      expect(clonedStickyData.data.teacherVotes).toBeUndefined();
      expect(clonedStickyData.data.sourceSubmissionKey).toBeUndefined();
    }
  });

  it('enforces Brainstorm allowStudentStickies/votingOpen over LAN WebSocket and strips sticky secrets on Stage', async () => {
    const lan = createLanServer({ port: 0, host: '127.0.0.1' });
    const port = await lan.listen();
    const wsUrl = `ws://127.0.0.1:${port}/ws`;

    const ctrl = createLanControllerSync(wsUrl, WsCtor);
    const stage = createLanStageSync(wsUrl, WsCtor);
    const stu = createLanStudentSync(wsUrl, WsCtor);

    cleanups.push(async () => {
      ctrl.closeConnection();
      stage.closeConnection();
      stu.closeConnection();
      await lan.close();
    });

    await ctrl.createOrResumeSession({ pin: '8821', title: 'Brainstorm LAN' });
    await stu.joinSession('8821', { sid: 's1', no: '1', nickname: 'ต้นกล้า' });

    const board = createDefaultCanvasBoard();
    const pageId = board.pages[0].id;
    const stickyItem = createCanvasItem('sticky', {
      id: 'st-lan-1',
      data: {
        kind: 'sticky',
        data: {
          text: 'ไอเดียเริ่มต้น',
          color: 'mint',
          votes: 2,
          teacherVotes: 2,
          sourceSubmissionKey: 'private-teacher-key',
        },
      },
    });
    board.pages[0].items.push(stickyItem);
    board.pages[0].brainstorm = {
      allowStudentStickies: false,
      votingOpen: false,
      maxVotesPerStudent: 3,
      voteResetNonce: 0,
      submitResetNonce: 0,
    };

    let stageSnapshot: any = null;
    const unsubStage = stage.subscribeSession('8821', (doc) => {
      stageSnapshot = doc;
    });
    let teacherResponses: ResponseDoc[] = [];
    const unsubResp = ctrl.subscribeActivityResponses('8821', (rows) => {
      teacherResponses = rows;
    });

    await ctrl.updateStage('8821', {
      widget: 'canvas',
      isBlackout: false,
      blackoutMessage: '',
      isRevealed: false,
      trafficResetNonce: 0,
      updatedAt: Date.now(),
      payload: { kind: 'canvas', data: board },
    });
    await waitFor(60);

    // Stage receives sticky item without teacherVotes / sourceSubmissionKey
    const stageSticky = stageSnapshot?.stage?.payload?.data?.pages?.[0]?.items?.[0];
    expect(stageSticky?.data?.kind).toBe('sticky');
    expect(stageSticky?.data?.data?.votes).toBe(2);
    expect(stageSticky?.data?.data?.teacherVotes).toBeUndefined();
    expect(stageSticky?.data?.data?.sourceSubmissionKey).toBeUndefined();

    // Closed sticky submission & closed dotvote must be rejected by LAN server
    await expect(
      stu.submitActivityResponse(
        '8821',
        `sticky:${pageId.slice(0, 48)}`,
        's1',
        JSON.stringify({ n: 1, c: 'sky', t: 'แอบส่ง', anon: true }),
        0
      )
    ).rejects.toThrow();

    await expect(
      stu.submitActivityResponse(
        '8821',
        `dotvote:${pageId.slice(0, 48)}`,
        's1',
        JSON.stringify(['st-lan-1']),
        0
      )
    ).rejects.toThrow();

    // Open both flags -> submissions succeed
    board.pages[0].brainstorm = {
      allowStudentStickies: true,
      votingOpen: true,
      maxVotesPerStudent: 3,
      voteResetNonce: 0,
      submitResetNonce: 0,
    };
    await ctrl.updateStage('8821', {
      widget: 'canvas',
      isBlackout: false,
      blackoutMessage: '',
      isRevealed: false,
      trafficResetNonce: 0,
      updatedAt: Date.now(),
      payload: { kind: 'canvas', data: board },
    });
    await waitFor(50);

    await stu.submitActivityResponse(
      '8821',
      `sticky:${pageId.slice(0, 48)}`,
      's1',
      JSON.stringify({ n: 2, c: 'sky', t: 'ไอเดียจากมือถือ', anon: true }),
      0
    );
    await stu.submitActivityResponse(
      '8821',
      `dotvote:${pageId.slice(0, 48)}`,
      's1',
      JSON.stringify(['st-lan-1']),
      0
    );
    await waitFor(60);

    expect(teacherResponses.some((r) => r.actId === `sticky:${pageId.slice(0, 48)}`)).toBe(true);
    expect(teacherResponses.some((r) => r.actId === `dotvote:${pageId.slice(0, 48)}`)).toBe(true);

    unsubStage();
    unsubResp();
  });

  it('parses dropped images, YouTube/embed links, article text, and rejects unsafe schemes safely', () => {
    const wikiImg = parseDroppedBoardContent({
      html: '<img src="//upload.wikimedia.org/wikipedia/commons/thumb/3/32/EscherichiaColi_NIAID.jpg/320px-EscherichiaColi_NIAID.jpg" alt="Bacteria">',
    });
    expect(wikiImg).toEqual({
      kind: 'image',
      src: 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/32/EscherichiaColi_NIAID.jpg/320px-EscherichiaColi_NIAID.jpg',
      title: 'Bacteria',
    });

    const ytDrop = parseDroppedBoardContent({
      uriList: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    });
    expect(ytDrop?.kind).toBe('media');
    if (ytDrop?.kind === 'media') {
      expect(ytDrop.parsed.mediaType).toBe('youtube');
      expect(ytDrop.parsed.videoId).toBe('dQw4w9WgXcQ');
    }

    const articleDrop = parseDroppedBoardContent({
      text: 'แบคทีเรีย (Bacteria) เป็นสิ่งมีชีวิตเซลล์เดียวที่ไม่มีเยื่อหุ้มนิวเคลียส',
    });
    expect(articleDrop).toEqual({
      kind: 'text',
      text: 'แบคทีเรีย (Bacteria) เป็นสิ่งมีชีวิตเซลล์เดียวที่ไม่มีเยื่อหุ้มนิวเคลียส',
    });

    const urlDrop = parseDroppedBoardContent({
      uriList: 'https://th.wikipedia.org/wiki/%E0%B9%81%E0%B8%9A%E0%B8%84%E0%B8%97%E0%B8%B5%E0%B9%80%E0%B8%A3%E0%B8%B5%E0%B8%A2',
    });
    expect(urlDrop?.kind).toBe('browser');

    expect(isSafeDroppedImageUrl('http://upload.wikimedia.org/test.jpg')).toBe(false);
    expect(isSafeDroppedImageUrl('https://127.0.0.1/secret.png')).toBe(false);
    expect(isSafeMediaImageSrc('https://127.0.0.1/secret.png')).toBe(false);
    expect(isSafeMediaImageSrc('https://localhost/a.png')).toBe(false);
    expect(parseMediaUrl('https://192.168.1.1/a.png').ok).toBe(false);
    expect(
      parseDroppedBoardContent({
        html: '<img src="javascript:alert(1)">',
        uriList: 'http://localhost:3000/test',
      }),
    ).toBeNull();
    expect(
      parseDroppedBoardContent({
        html: '<img src="https://127.0.0.1/internal.png">',
      }),
    ).toBeNull();
  });

  it('auto-detects browser viewMode, sanitizes scrollY/pageHeight, and preserves brush & fill strokes', () => {
    expect(isInteractiveAppBrowserUrl('https://th.wikipedia.org/wiki/Main_Page')).toBe(false);
    expect(isInteractiveAppBrowserUrl('https://phet.colorado.edu/th/simulations/filter')).toBe(true);
    expect(isInteractiveAppBrowserUrl('https://www.geogebra.org/calculator')).toBe(true);

    const sanitizedWiki = sanitizeWebBrowserData({
      url: 'https://th.wikipedia.org/wiki/Cell',
      scrollY: 1450.7,
      pageHeight: 999999,
    });
    expect(sanitizedWiki.viewMode).toBe('scroll_sync');
    expect(sanitizedWiki.scrollY).toBe(1451);
    expect(sanitizedWiki.pageHeight).toBe(25000);

    const baseBoard = createDefaultCanvasBoard();
    baseBoard.pages[0] = {
      ...baseBoard.pages[0],
      items: [
        createCanvasItem('browser', {
          data: {
            kind: 'browser',
            data: {
              url: 'https://th.wikipedia.org/wiki/Cell',
              title: 'Cell',
              history: ['https://google.com', 'https://th.wikipedia.org/wiki/Cell'],
              historyIndex: 1,
              reloadNonce: 2,
              viewMode: 'scroll_sync',
              scrollY: 820,
              pageHeight: 4800,
            },
          },
        }),
      ],
      strokes: [
        {
          id: 'st-brush',
          tool: 'brush',
          color: '#facc15',
          width: 8,
          points: [
            [0.1, 0.2],
            [0.3, 0.4],
          ],
        },
        {
          id: 'st-fill',
          tool: 'fill',
          color: '#22d3ee',
          width: 4,
          points: [[0.5, 0.5]],
        },
      ],
    };

    const stage = sanitizeStageForPublic({
      widget: 'canvas',
      isBlackout: false,
      blackoutMessage: '',
      isRevealed: false,
      trafficResetNonce: 0,
      updatedAt: 1,
      payload: {
        kind: 'canvas',
        data: baseBoard,
      },
    });
    expect(stage.payload.kind).toBe('canvas');
    if (stage.payload.kind === 'canvas') {
      const brItem = stage.payload.data.pages[0].items[0];
      expect(brItem.data.kind).toBe('browser');
      if (brItem.data.kind === 'browser') {
        expect(brItem.data.data.history).toEqual(['https://th.wikipedia.org/wiki/Cell']);
        expect(brItem.data.data.scrollY).toBe(820);
        expect(brItem.data.data.pageHeight).toBe(4800);
        expect(brItem.data.data.viewMode).toBe('scroll_sync');
      }
      const roundTripped = parseBoardProject(
        serializeBoardProject({ title: 'Test Board', board: stage.payload.data }),
      );
      expect(roundTripped.board.pages[0].strokes.map((s) => s.tool)).toEqual(['brush', 'fill']);
    }
  });

  it('supports Phase 3 STEM elements, Smart Connectors, and storage round-trip cleanly', () => {
    const elItem = createCanvasItem('element', {
      id: 'el-1',
      x: 0.1,
      y: 0.2,
      w: 0.2,
      h: 0.25,
      data: { kind: 'element', data: sanitizeStemElementData({ elementId: 'microscope', label: 'เซลล์พืช' }) },
    });
    const noteItem = createCanvasItem('sticky', {
      id: 'st-2',
      x: 0.55,
      y: 0.2,
      w: 0.2,
      h: 0.25,
    });
    expect(elItem.data.kind).toBe('element');

    const geom = computeConnectorGeometry(elItem, noteItem, 1280, 720);
    expect(geom.sx).toBeCloseTo((0.1 + 0.2) * 1280, 1);
    expect(geom.ex).toBeCloseTo(0.55 * 1280, 1);
    expect(geom.pathD.startsWith('M ')).toBe(true);

    const cleanedConns = sanitizeConnectors(
      [
        { id: 'c1', fromId: 'el-1', toId: 'st-2', color: '#38bdf8', style: 'dashed', arrow: 'both', label: 'เชื่อม' },
        { id: 'orphan', fromId: 'el-1', toId: 'missing', color: '#fff', style: 'solid', arrow: 'end' },
        { id: 'self', fromId: 'el-1', toId: 'el-1', color: '#fff', style: 'solid', arrow: 'end' },
      ],
      new Set(['el-1', 'st-2']),
    );
    expect(cleanedConns).toHaveLength(1);
    expect(cleanedConns[0]).toMatchObject({ id: 'c1', style: 'dashed', arrow: 'both', label: 'เชื่อม' });

    const board = createDefaultCanvasBoard();
    board.pages[0] = {
      ...board.pages[0],
      items: [elItem, noteItem],
      connectors: cleanedConns,
      strokes: [
        {
          id: 'vel-1',
          tool: 'pen',
          color: '#22d3ee',
          width: 4,
          points: [
            [0.1, 0.1],
            [0.2, 0.2],
          ],
          widths: [1, 0.72],
        },
      ],
      frames: sanitizePresentationFrames([
        { id: 'f1', title: 'บทนำ', x: 0.05, y: 0.1, w: 0.45, h: 0.45, order: 0 },
      ]),
      activeFrameId: 'f1',
    };
    const parsed = parseBoardProject(serializeBoardProject({ title: 'Phase 3-5', board }));
    expect(parsed.board.pages[0].items[0].data.kind).toBe('element');
    expect(parsed.board.pages[0].connectors).toHaveLength(1);
    expect(parsed.board.pages[0].frames).toHaveLength(1);
    expect(parsed.board.pages[0].activeFrameId).toBe('f1');
    expect(parsed.board.pages[0].strokes[0].widths).toEqual([1, 0.72]);
  });

  it('computes Phase 4 velocity width & sanitizes Co-Board configs and enforces server LAN permissions', async () => {
    const slowFactor = computeVelocityWidthFactor(0.002, 40, 1.0);
    const fastFactor = computeVelocityWidthFactor(0.12, 12, 1.0);
    expect(slowFactor).toBeGreaterThan(fastFactor);
    expect(slowFactor).toBeLessThanOrEqual(1.65);
    expect(fastFactor).toBeGreaterThanOrEqual(0.45);

    const cleanCo = sanitizeCoBoardConfig({
      mode: 'selected',
      frozen: false,
      allowedHashes: ['prs-abc123-def', 'invalid-sid-hack', 'prs-xyz999'],
      grantedAt: 1000,
    });
    expect(cleanCo?.allowedHashes).toEqual(['prs-abc123-def', 'prs-xyz999']);

    const server = createLanServer({ port: 0, host: '127.0.0.1' });
    const port = await server.listen();
    const serverUrl = `ws://127.0.0.1:${port}/ws`;
    const ctrl = createLanControllerSync(serverUrl, WsCtor);
    const stu1 = createLanStudentSync(serverUrl, WsCtor);
    const stu2 = createLanStudentSync(serverUrl, WsCtor);
    try {
      const created = await ctrl.createOrResumeSession({ pin: '8842', title: 'CoBoard LAN' });
      const board = createDefaultCanvasBoard();
      const s1Hash = hashStudentPresenter('8842', 's1');
      board.coBoard = {
        mode: 'view_only',
        frozen: false,
        allowedHashes: [],
        grantedAt: Date.now(),
      };
      await ctrl.updateStage('8842', {
        widget: 'canvas',
        isBlackout: false,
        blackoutMessage: '',
        isRevealed: false,
        trafficResetNonce: 0,
        updatedAt: Date.now(),
        payload: { kind: 'canvas', data: board },
      });

      await stu1.joinSession('8842', { sid: 's1', no: '1', nickname: 'ต้นกล้า' });
      await stu2.joinSession('8842', { sid: 's2', no: '2', nickname: 'มะลิ' });

      const sampleStroke = encodePresenterCommand({
        kind: 'stroke',
        stroke: {
          id: 'st-co',
          tool: 'pen',
          color: '#22d3ee',
          width: 4,
          points: [
            [0.2, 0.2],
            [0.4, 0.4],
          ],
        },
        nonce: 1,
      });

      // view_only -> reject
      await expect(
        stu1.submitActivityResponse('8842', 'coboard_stroke', 's1', sampleStroke, 0),
      ).rejects.toThrow();

      // selected mode allowing only s1
      board.coBoard = {
        mode: 'selected',
        frozen: false,
        allowedHashes: [s1Hash],
        grantedAt: Date.now(),
      };
      await ctrl.updateStage('8842', {
        widget: 'canvas',
        isBlackout: false,
        blackoutMessage: '',
        isRevealed: false,
        trafficResetNonce: 0,
        updatedAt: Date.now(),
        payload: { kind: 'canvas', data: board },
      });
      await expect(
        stu1.submitActivityResponse('8842', 'coboard_stroke', 's1', sampleStroke, 0),
      ).resolves.toBeUndefined();
      await expect(
        stu2.submitActivityResponse('8842', 'coboard_stroke', 's2', sampleStroke, 0),
      ).rejects.toThrow();

      // freeze emergency -> reject everyone
      board.coBoard = { ...board.coBoard, frozen: true };
      await ctrl.updateStage('8842', {
        widget: 'canvas',
        isBlackout: false,
        blackoutMessage: '',
        isRevealed: false,
        trafficResetNonce: 0,
        updatedAt: Date.now(),
        payload: { kind: 'canvas', data: board },
      });
      await expect(
        stu1.submitActivityResponse('8842', 'coboard_stroke', 's1', sampleStroke, 0),
      ).rejects.toThrow();
      expect(created.pin).toBe('8842');
    } finally {
      ctrl.closeConnection();
      stu1.closeConnection();
      stu2.closeConnection();
      await server.close();
    }
  });

  it('computes Phase 5 frame camera transforms, safe HTML report export (XSS defense), and ปถ.05 CSV columns', () => {
    const cam = computeFrameCameraTransform({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 }, 1280, 720);
    expect(cam.scale).toBeCloseTo(1.88, 2);
    expect(cam.tx).toBeLessThan(0);
    expect(cam.ty).toBeLessThan(0);

    const board = createDefaultCanvasBoard();
    board.pages[0].items.push(
      createCanvasItem('sticky', {
        data: { kind: 'sticky', data: { text: '<script>alert(1)</script> ไอเดียดี', color: 'yellow', votes: 3 } },
      }),
    );
    const attendance = [{ sid: 's1', no: '1', nickname: '<img src=x onerror=alert(1)>', status: 'present' as const, joinedAt: 1000 }];
    const responses: ResponseDoc[] = [
      { sid: 's1', actId: 'poll:p1', answer: 'A', isApproved: true, resetNonce: 0, ts: 2000 },
      { sid: 's1', actId: 'hand_raise', answer: 'raised', isApproved: true, resetNonce: 0, ts: 2500 },
    ];
    const summary = computeParticipationSummary(board, attendance, responses);
    expect(summary.totalResponses).toBe(1);
    expect(summary.bonusBySid['s1']).toBe(1);

    const html = buildBrainstormReportHtml({
      pin: '1234',
      title: '<b>Lesson</b>',
      board,
      attendance,
      scores: { s1: 5 },
      participationBonus: summary.bonusBySid,
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(escapeHtml('<img src=x>')).toBe('&lt;img src=x&gt;');

    const csvWithBonus = buildAttendanceCsv(attendance, {
      pin: '1234',
      title: 'Test',
      scores: { s1: 5 },
      participationBonus: { s1: 2 },
    });
    expect(csvWithBonus).toContain('คะแนนมีส่วนร่วม,รวมคะแนน ปถ.05');
    expect(csvWithBonus).toContain(',5,2,7,1234,Test');
  });

  it('supports all Thinking School templates and 8-subject element catalog entries across storage', () => {
    const thinkingTemplates = [
      'circle_map',
      'bubble_map',
      'double_bubble',
      'tree_map',
      'brace_map',
      'flow_map',
      'multi_flow',
      'bridge_map',
      'six_hats',
      'pmi',
      'frayer',
      'story_map',
    ] as const;

    for (const bg of thinkingTemplates) {
      const board = createDefaultCanvasBoard();
      board.pages[0].background = bg;
      const json = serializeBoardProject({
        title: 'Thinking Test',
        board,
        notes: '',
        answerKey: '',
        roster: [],
      });
      const parsed = parseBoardProject(json);
      expect(parsed?.board.pages[0].background).toBe(bg);
    }

    const categories = new Set(STEM_ELEMENT_CATALOG.map((e) => e.category));
    expect(categories).toEqual(
      new Set([
        'thinking',
        'math',
        'science',
        'flowchart',
        'language',
        'humanities',
        'shapes',
        'sticker',
        'stamp',
      ]),
    );
    expect(STEM_ELEMENT_CATALOG.length).toBe(60);

    const decision = sanitizeStemElementData({
      elementId: 'flowchart_decision',
      label: 'คะแนน >= 50?',
      yesLabel: 'ผ่าน',
      noLabel: 'ไม่ผ่าน',
    });
    expect(decision.label).toBe('คะแนน >= 50?');
    expect(decision.yesLabel).toBe('ผ่าน');
    expect(decision.noLabel).toBe('ไม่ผ่าน');

    const brace = sanitizeStemElementData({
      elementId: 'thinking_brace_map',
      slots: { whole: 'พืชดอก', p1: 'ราก', p2: 'ลำต้น', p3: 'ใบและดอก' },
    });
    expect(brace.slots).toEqual({
      whole: 'พืชดอก',
      p1: 'ราก',
      p2: 'ลำต้น',
      p3: 'ใบและดอก',
    });

    for (const entry of STEM_ELEMENT_CATALOG) {
      const sanitized = sanitizeStemElementData({
        elementId: entry.id,
        accentColor: entry.defaultAccent,
      });
      expect(sanitized.elementId).toBe(entry.id);
      expect(sanitized.accentColor).toBe(entry.defaultAccent);
    }
  });

  it('computes infinite board camera wheel zoom, pinch pan/zoom, fit-all, and preserves out-of-frame coords', () => {
    expect(clampBoardCamera({ zoom: 0.05, panX: -9, panY: 8 })).toEqual({
      zoom: 0.25,
      panX: -5,
      panY: 5,
      syncToStage: true,
    });

    const zoomedIn = computeBoardWheelCamera(
      { zoom: 1, panX: 0, panY: 0, syncToStage: true },
      -120,
      0.25,
      0.75,
    );
    expect(zoomedIn.zoom).toBeGreaterThan(1);
    // Focal point (0.25, 0.75) in world coords stays pinned at screen (0.25, 0.75)
    expect(0.25 * zoomedIn.zoom + zoomedIn.panX).toBeCloseTo(0.25, 4);
    expect(0.75 * zoomedIn.zoom + zoomedIn.panY).toBeCloseTo(0.75, 4);

    const pinched = computeBoardPinchCamera(
      { zoom: 1, panX: 0, panY: 0, syncToStage: false },
      { x: 100, y: 100 },
      { x: 200, y: 100 },
      { x: 100, y: 100 },
      { x: 300, y: 100 },
      1000,
      500,
    );
    expect(pinched.zoom).toBeCloseTo(2, 4);
    expect(pinched.syncToStage).toBe(false);

    const board = createDefaultCanvasBoard();
    board.pages[0].items.push({
      ...createCanvasItem('sticky'),
      x: 1.6,
      y: -0.4,
      w: 0.2,
      h: 0.2,
    });
    board.pages[0].strokes.push({
      id: 'st-inf',
      tool: 'pen',
      color: '#22d3ee',
      width: 4,
      points: [
        [-0.3, 0.2],
        [1.8, 1.3],
      ],
    });
    board.pages[0].camera = { zoom: 0.6, panX: 0.15, panY: -0.05, syncToStage: true };

    const fitCam = computeFitAllBoardCamera(board.pages[0]);
    expect(fitCam.zoom).toBeLessThan(1);
    expect(fitCam.zoom).toBeGreaterThanOrEqual(0.25);

    const json = serializeBoardProject({
      title: 'Infinite Board',
      board,
      notes: '',
      answerKey: '',
      roster: [],
    });
    const parsed = parseBoardProject(json);
    expect(parsed?.board.pages[0].camera).toEqual({
      zoom: 0.6,
      panX: 0.15,
      panY: -0.05,
      syncToStage: true,
    });
    expect(parsed?.board.pages[0].items[0].x).toBeCloseTo(1.6, 4);
    expect(parsed?.board.pages[0].items[0].y).toBeCloseTo(-0.4, 4);
    expect(parsed?.board.pages[0].strokes[0].points[0][0]).toBeCloseTo(-0.3, 4);
    expect(parsed?.board.pages[0].strokes[0].points[1][0]).toBeCloseTo(1.8, 4);

    // Movable & resizable Screen Shade state
    board.pages[0].shade = {
      enabled: true,
      heightRatio: 0.35,
      x: 0.25,
      y: 0.15,
      w: 0.5,
      h: 0.35,
    };
    const shadeParsed = parseBoardProject(
      serializeBoardProject({
        title: 'Shade Test',
        board,
        notes: '',
        answerKey: '',
        roster: [],
      }),
    );
    expect(shadeParsed?.board.pages[0].shade).toEqual({
      enabled: true,
      heightRatio: 0.35,
      x: 0.25,
      y: 0.15,
      w: 0.5,
      h: 0.35,
    });
    const resizedShade = computeResizedItemGeometry(
      { x: 0.25, y: 0.15, w: 0.5, h: 0.35 },
      'nw',
      -0.35,
      -0.2,
      { minW: 0.08, minH: 0.06, minX: -4, minY: -4, maxX: 5, maxY: 5 },
    );
    expect(resizedShade.x).toBeCloseTo(-0.1, 4);
    expect(resizedShade.y).toBeCloseTo(-0.05, 4);
    expect(resizedShade.w).toBeCloseTo(0.85, 4);
    expect(resizedShade.h).toBeCloseTo(0.55, 4);
  });

  it('supports Phase 6-8 Smart Ink, Alignment Guides, Stroke Eraser, Outline-to-Diagram, and Table/Geometry/Spotlight storage', () => {
    // 1. Smart Ink: straight line, circle, diamond
    const lineRes = recognizeSmartInkStroke([
      [0.1, 0.2],
      [0.2, 0.2],
      [0.3, 0.205],
      [0.45, 0.2],
    ]);
    expect(lineRes?.kind).toBe('line');

    const circlePts: Array<[number, number]> = Array.from({ length: 16 }, (_, i) => {
      const a = (i / 15) * Math.PI * 2;
      return [0.5 + Math.cos(a) * 0.12, 0.5 + Math.sin(a) * 0.12];
    });
    expect(recognizeSmartInkStroke(circlePts)?.kind).toBe('circle');

    const diamondPts: Array<[number, number]> = [
      [0.5, 0.2],
      [0.6, 0.3],
      [0.7, 0.4],
      [0.6, 0.5],
      [0.5, 0.6],
      [0.4, 0.5],
      [0.3, 0.4],
      [0.4, 0.3],
      [0.5, 0.2],
    ];
    expect(recognizeSmartInkStroke(diamondPts)?.kind).toBe('diamond');

    // 2. Magnetic Alignment Guides
    const snap = computeAlignmentGuides(
      { id: 'a', x: 0.205, y: 0.3, w: 0.2, h: 0.2 },
      [{ id: 'b', x: 0.2, y: 0.1, w: 0.2, h: 0.1 }],
    );
    expect(snap.x).toBeCloseTo(0.2, 4);
    expect(snap.guides.some((g) => g.axis === 'x')).toBe(true);

    // 3. Stroke Eraser hit detection
    const hitId = findHitStrokeId(
      [
        {
          id: 'st-hit',
          tool: 'pen',
          color: '#22d3ee',
          width: 4,
          points: [
            [0.1, 0.1],
            [0.4, 0.1],
          ],
        },
      ],
      [0.25, 0.105],
    );
    expect(hitId).toBe('st-hit');

    // 4. Outline-to-Diagram (Flowchart, Tree, Brace)
    const flow = generateDiagramFromOutline('เริ่มต้น\nเงื่อนไข?\nจบ', 'flowchart');
    expect(flow.items.length).toBe(3);
    expect(flow.connectors.length).toBe(2);
    expect(flow.items[1].data.kind === 'element' && flow.items[1].data.data.elementId).toBe(
      'flowchart_decision',
    );

    const braceDiag = generateDiagramFromOutline('พืชดอก\n  - ราก\n  - ลำต้น\n  - ใบ', 'brace');
    expect(braceDiag.items.length).toBe(1);

    // 5. Storage round-trip for Table, Geometry, Calculator, Spotlight, allowStudentTakeaway
    const board = createDefaultCanvasBoard();
    board.allowStudentTakeaway = true;
    board.pages[0].spotlight = {
      enabled: true,
      shape: 'circle',
      x: 0.3,
      y: 0.25,
      w: 0.35,
      h: 0.4,
    };
    board.pages[0].items.push(
      createCanvasItem('table'),
      createCanvasItem('geometry', {
        data: { kind: 'geometry', data: { tool: 'set_square_45', angleDeg: 30, radius: 0.16 } },
      }),
      createCanvasItem('calculator'),
      createCanvasItem('formula'),
    );
    const parsed = parseBoardProject(
      serializeBoardProject({
        title: 'Phases 6-8',
        board,
        notes: '',
        answerKey: '',
        roster: [],
      }),
    );
    expect(parsed?.board.allowStudentTakeaway).toBe(true);
    expect(parsed?.board.pages[0].spotlight?.shape).toBe('circle');
    expect(parsed?.board.pages[0].items.map((i) => i.type)).toEqual([
      'table',
      'geometry',
      'calculator',
      'formula',
    ]);
  });

  it('supports Phase 9 facecam widget creation and camera settings round-trip', () => {
    const board = createDefaultCanvasBoard();
    const cam = createCanvasItem('facecam', {
      data: {
        kind: 'facecam',
        data: {
          shape: 'rounded',
          mirrored: false,
          resolution: 'hd',
          brightness: 120,
          contrast: 110,
          zoom: 1.4,
          borderColor: 'emerald',
          label: 'ครูกอล์ฟ',
        },
      },
    });
    expect(cam.type).toBe('facecam');
    board.pages[0].items.push(cam);

    const parsed = parseBoardProject(
      serializeBoardProject({
        title: 'Phase 9 FaceCam',
        board,
        notes: '',
        answerKey: '',
        roster: [],
      }),
    );
    expect(parsed?.board.pages[0].items.map((i) => i.type)).toEqual(['facecam']);
    expect(parsed?.board.pages[0].items[0]?.data).toEqual({
      kind: 'facecam',
      data: {
        shape: 'rounded',
        mirrored: false,
        resolution: 'hd',
        brightness: 120,
        contrast: 110,
        zoom: 1.4,
        borderColor: 'emerald',
        label: 'ครูกอล์ฟ',
      },
    });
  });

  it('converts finished strokes into movable/resizable drawing objects & preserves handwriting fonts', () => {
    const drawingItem = convertStrokeToDrawingItem(
      {
        id: 'st-demo-1',
        tool: 'arrow',
        color: '#38bdf8',
        width: 5,
        points: [
          [0.2, 0.3],
          [0.5, 0.45],
        ],
      },
      12,
    );
    expect(drawingItem.type).toBe('drawing');
    expect(drawingItem.w).toBeGreaterThan(0.25);
    expect(drawingItem.h).toBeGreaterThan(0.1);
    expect(drawingItem.data.kind).toBe('drawing');
    if (drawingItem.data.kind === 'drawing') {
      expect(drawingItem.data.data.strokes).toHaveLength(1);
      expect(drawingItem.data.data.strokes[0].tool).toBe('arrow');
    }

    const txt = sanitizeTextBoxData({
      text: 'สวัสดีฟ้อนท์ลายมือ',
      fontFamily: 'mali',
      fontSize: 36,
      color: '#fde047',
    });
    expect(txt.fontFamily).toBe('mali');

    const board = createDefaultCanvasBoard();
    board.pages[0].items.push(drawingItem);
    const parsed = parseBoardProject(
      serializeBoardProject({
        title: 'Drawing Object & Fonts',
        board,
        notes: '',
        answerKey: '',
        roster: [],
      }),
    );
    expect(parsed?.board.pages[0].items[0]?.type).toBe('drawing');
  });

  it('tracks Lesson Flow durations, strips unrevealed Exit Ticket correctIndex, and computes team/sheets exports', () => {
    const flow1 = transitionLessonPhase(undefined, 'teach', 10000);
    expect(flow1.activePhase).toBe('teach');
    const flow2 = transitionLessonPhase(flow1, 'practice', 45000);
    expect(flow2.activePhase).toBe('practice');
    expect(flow2.durationsSec.teach).toBe(35);

    const board = createDefaultCanvasBoard();
    board.exitTicket = {
      active: true,
      title: 'Quiz 1',
      question: '2 + 2 = ?',
      options: ['3', '4', '5'],
      correctIndex: 1,
      isRevealed: false,
      nonce: 1,
    };

    const hiddenStage = sanitizeStageForPublic({
      widget: 'canvas',
      isBlackout: false,
      blackoutMessage: '',
      isRevealed: false,
      trafficResetNonce: 0,
      updatedAt: 0,
      payload: { kind: 'canvas', data: board },
    });
    if (hiddenStage.payload.kind === 'canvas') {
      expect(hiddenStage.payload.data.exitTicket?.correctIndex).toBeUndefined();
    }

    board.exitTicket.isRevealed = true;
    const revealedStage = sanitizeStageForPublic({
      widget: 'canvas',
      isBlackout: false,
      blackoutMessage: '',
      isRevealed: true,
      trafficResetNonce: 0,
      updatedAt: 0,
      payload: { kind: 'canvas', data: board },
    });
    if (revealedStage.payload.kind === 'canvas') {
      expect(revealedStage.payload.data.exitTicket?.correctIndex).toBe(1);
    }

    const summary = computeExitTicketSummary(board.exitTicket, [
      { actId: 'exit_ticket', sid: 's1', answer: '1', isApproved: true, resetNonce: 1, ts: 100 },
      { actId: 'exit_ticket', sid: 's2', answer: '0', isApproved: true, resetNonce: 1, ts: 101 },
    ]);
    expect(summary.totalResponses).toBe(2);
    expect(summary.optionCounts).toEqual([1, 1, 0]);
    expect(summary.correctCount).toBe(1);

    const teams = buildBalancedTeams(
      [
        { sid: 's1', no: '1', nickname: 'ต้น' },
        { sid: 's2', no: '2', nickname: 'น้ำ' },
        { sid: 's3', no: '3', nickname: 'ฟ้า' },
        { sid: 's4', no: '4', nickname: 'ดิน' },
      ],
      [],
      2,
      () => 0.5,
    );
    expect(teams).toHaveLength(2);
    expect(teams[0].members.length + teams[1].members.length).toBe(4);

    const payload = buildSheetsExportPayload(
      '1234',
      'คาบ 1',
      [{ sid: 's1', no: '1', nickname: 'ต้น', joinedAt: 1000, status: 'present' }],
      { s1: 3 },
      [{ actId: 'exit_ticket', sid: 's1', answer: '1', isApproved: true, resetNonce: 1, ts: 100 }],
      1,
    );
    const tsv = formatSheetsTsv(payload);
    expect(tsv).toContain('ต้น');
    expect(tsv).toContain('\t3\t');
  });

  it('computes Lesson Insights and preserves facecam facingMode in storage', () => {
    const insights = computeLessonInsights({
      lessonFlow: transitionLessonPhase(undefined, 'teach', 1000),
      attendance: [{ sid: 's1', no: '1', nickname: 'ต้น', joinedAt: 1000, status: 'present' }],
      trafficStats: { green: 3, yellow: 1, red: 0, total: 4 },
      responses: [
        { actId: 'mini_board', sid: 's1', answer: 'data:image/png;base64,AAA', isApproved: true, ts: 200 },
        { actId: 'private_qa', sid: 's1', answer: 'ขอตัวอย่างเพิ่ม', isApproved: true, ts: 210 },
      ],
      scores: { s1: 5 },
      nowMs: 61000,
    });
    expect(insights.attendanceCount).toBe(1);
    expect(insights.understandingPct).toBe(75);
    expect(insights.miniBoardCount).toBe(1);
    expect(insights.privateQaCount).toBe(1);
    expect(insights.topStudents[0]?.score).toBe(5);

    const board = createDefaultCanvasBoard();
    board.pages[0].items.push(
      createCanvasItem('facecam', {
        data: {
          kind: 'facecam',
          data: { shape: 'circle', mirrored: false, facingMode: 'environment' },
        },
      }),
    );
    const parsed = parseBoardProject(
      serializeBoardProject({ title: 'Cam Facing', board, notes: '', answerKey: '', roster: [] }),
    );
    expect(parsed?.board.pages[0].items[0]?.data).toEqual({
      kind: 'facecam',
      data: { shape: 'circle', mirrored: false, facingMode: 'environment' },
    });
  });
});
