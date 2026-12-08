import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SOUND_LIVE_METER_STALE_MS,
  createTimeoutRegistry,
  shouldTickCanvasClock,
  shouldTickStageClock,
  shouldTickStudentClock,
} from '../lib/clockGate';
import {
  createCustomTimerPayload,
  pauseTimerPayload,
  startTimerPayload,
} from '../lib/timerEngine';
import type {
  CanvasBoardPayload,
  CanvasItem,
  CanvasPage,
  SessionDoc,
  StageState,
  TimerPayload,
} from '../types';

function makeCanvasPage(items: CanvasItem[], id = 'page-1'): CanvasPage {
  return {
    id,
    title: 'Page 1',
    background: 'dark',
    items,
    strokes: [],
    shade: { enabled: false, heightRatio: 0.5 },
  };
}

function makeTimerItem(id: string, timer: TimerPayload): CanvasItem {
  return {
    id,
    type: 'timer',
    x: 0.1,
    y: 0.1,
    w: 0.25,
    h: 0.2,
    zIndex: 1,
    data: { kind: 'timer', data: timer },
  };
}

function makeSoundItem(id: string, ts: number | null): CanvasItem {
  return {
    id,
    type: 'sound',
    x: 0.4,
    y: 0.1,
    w: 0.25,
    h: 0.2,
    zIndex: 2,
    data: {
      kind: 'sound',
      data: {
        thresholdDb: 70,
        sensitivity: 'normal',
        label: 'Noise Meter',
        liveMeter:
          ts === null
            ? null
            : {
                db: 52,
                peakDb: 60,
                bars: [10, 20, 30],
                ts,
              },
      },
    },
  };
}

function makeSession(payload: StageState['payload']): SessionDoc {
  const widgetMap: Record<StageState['payload']['kind'], StageState['widget']> = {
    welcome: 'welcome',
    timer: 'timer',
    picker: 'picker',
    sound: 'sound',
    prompt: 'prompt',
    media: 'media',
    whiteboard: 'whiteboard',
    canvas: 'canvas',
  };
  return {
    pin: '1234',
    cid: 'class-1',
    tid: 'teacher-1',
    title: 'Demo Lesson',
    status: 'active',
    isLocked: false,
    createdAt: 1_000,
    expiresAt: 100_000,
    stage: {
      widget: widgetMap[payload.kind],
      payload,
      isBlackout: false,
      blackoutMessage: '',
      isRevealed: false,
      trafficResetNonce: 0,
      updatedAt: 1_000,
    },
  };
}

describe('shouldTickCanvasClock (Phase 2.4a)', () => {
  it('uses 3500ms as the liveMeter stale threshold', () => {
    expect(SOUND_LIVE_METER_STALE_MS).toBe(3500);
  });

  it('returns false when page is undefined or has no time-sensitive widgets', () => {
    expect(shouldTickCanvasClock(undefined, 10_000)).toBe(false);
    expect(shouldTickCanvasClock(makeCanvasPage([]), 10_000)).toBe(false);
    const noteItem: CanvasItem = {
      id: 'n1',
      type: 'note',
      x: 0,
      y: 0,
      w: 0.2,
      h: 0.2,
      zIndex: 1,
      data: { kind: 'note', data: { title: 'Note', text: 'Static', color: 'amber' } },
    };
    expect(shouldTickCanvasClock(makeCanvasPage([noteItem]), 10_000)).toBe(false);
  });

  it('ticks only while a countdown timer widget is actively running and stops upon completion', () => {
    const t0 = 100_000;
    const paused = createCustomTimerPayload('countdown', 10, 'Sprint', true, t0);
    const running = startTimerPayload(paused, t0);

    expect(shouldTickCanvasClock(makeCanvasPage([makeTimerItem('t1', paused)]), t0)).toBe(false);
    expect(shouldTickCanvasClock(makeCanvasPage([makeTimerItem('t1', running)]), t0 + 5_000)).toBe(
      true,
    );
    // Elapsed past 10s duration -> computeTimerDisplay reports isRunning: false, isCompleted: true
    expect(shouldTickCanvasClock(makeCanvasPage([makeTimerItem('t1', running)]), t0 + 10_000)).toBe(
      false,
    );
  });

  it('ticks for a running stopwatch timer widget and stops when paused', () => {
    const t0 = 50_000;
    const sw = createCustomTimerPayload('stopwatch', 60, 'Count Up', false, t0);
    const running = startTimerPayload(sw, t0);
    const paused = pauseTimerPayload(running, t0 + 12_000);

    expect(shouldTickCanvasClock(makeCanvasPage([makeTimerItem('sw', running)]), t0 + 120_000)).toBe(
      true,
    );
    expect(shouldTickCanvasClock(makeCanvasPage([makeTimerItem('sw', paused)]), t0 + 120_000)).toBe(
      false,
    );
  });

  it('ticks while a sound widget has a fresh liveMeter (< 3500ms) and stops once stale', () => {
    const meterTs = 20_000;
    const pageWithMeter = makeCanvasPage([makeSoundItem('s1', meterTs)]);

    expect(shouldTickCanvasClock(pageWithMeter, meterTs + 3499)).toBe(true);
    expect(shouldTickCanvasClock(pageWithMeter, meterTs + 3500)).toBe(false);
    expect(shouldTickCanvasClock(pageWithMeter, meterTs + 5000)).toBe(false);
    expect(shouldTickCanvasClock(makeCanvasPage([makeSoundItem('s1', null)]), meterTs)).toBe(false);
    expect(shouldTickCanvasClock(makeCanvasPage([makeSoundItem('s1', Number.NaN)]), meterTs)).toBe(
      false,
    );
    expect(
      shouldTickCanvasClock(makeCanvasPage([makeSoundItem('s1', Number.POSITIVE_INFINITY)]), meterTs),
    ).toBe(false);
  });
});

describe('shouldTickStageClock (Phase 2.4a)', () => {
  it('ticks when activeTimerPayload is running regardless of offlineStandby', () => {
    const t0 = 10_000;
    const paused = createCustomTimerPayload('countdown', 30, undefined, true, t0);
    const running = startTimerPayload(paused, t0);

    expect(
      shouldTickStageClock({
        activeTimerPayload: null,
        offlineStandby: false,
        nowMs: t0,
      }),
    ).toBe(false);

    expect(
      shouldTickStageClock({
        activeTimerPayload: paused,
        offlineStandby: false,
        nowMs: t0,
      }),
    ).toBe(false);

    expect(
      shouldTickStageClock({
        activeTimerPayload: running,
        offlineStandby: false,
        nowMs: t0 + 5_000,
      }),
    ).toBe(true);

    expect(
      shouldTickStageClock({
        activeTimerPayload: running,
        offlineStandby: true,
        nowMs: t0 + 5_000,
      }),
    ).toBe(true);
  });

  it('gates canvas ticks on !offlineStandby', () => {
    const t0 = 30_000;
    const running = startTimerPayload(
      createCustomTimerPayload('countdown', 60, undefined, true, t0),
      t0,
    );
    const activeCanvasPage = makeCanvasPage([makeTimerItem('t1', running)]);

    expect(
      shouldTickStageClock({
        activeTimerPayload: null,
        activeCanvasPage,
        offlineStandby: false,
        nowMs: t0 + 1_000,
      }),
    ).toBe(true);

    expect(
      shouldTickStageClock({
        activeTimerPayload: null,
        activeCanvasPage,
        offlineStandby: true,
        nowMs: t0 + 1_000,
      }),
    ).toBe(false);
  });
});

describe('shouldTickStudentClock (Phase 2.4a)', () => {
  it('returns false when not joined or session is null', () => {
    const t0 = 40_000;
    const running = startTimerPayload(
      createCustomTimerPayload('countdown', 60, undefined, true, t0),
      t0,
    );
    const session = makeSession({ kind: 'timer', data: running });

    expect(
      shouldTickStudentClock({
        joined: false,
        session,
        isPresenterOrCoBoardVisible: true,
        stickyCooldownUntil: t0 + 5_000,
        nowMs: t0,
      }),
    ).toBe(false);

    expect(
      shouldTickStudentClock({
        joined: true,
        session: null,
        isPresenterOrCoBoardVisible: true,
        stickyCooldownUntil: t0 + 5_000,
        nowMs: t0,
      }),
    ).toBe(false);
  });

  it('ticks during stickyCooldownUntil and stops once cooldown expires', () => {
    const t0 = 60_000;
    const session = makeSession({
      kind: 'welcome',
      data: { title: 'Hi', subtitle: 'Class' },
    });

    expect(
      shouldTickStudentClock({
        joined: true,
        session,
        isPresenterOrCoBoardVisible: false,
        stickyCooldownUntil: t0 + 2500,
        nowMs: t0 + 2499,
      }),
    ).toBe(true);

    expect(
      shouldTickStudentClock({
        joined: true,
        session,
        isPresenterOrCoBoardVisible: false,
        stickyCooldownUntil: t0 + 2500,
        nowMs: t0 + 2500,
      }),
    ).toBe(false);
  });

  it('ticks for running standalone stage timer and gates canvas ticks on presenter/co-board visibility', () => {
    const t0 = 80_000;
    const running = startTimerPayload(
      createCustomTimerPayload('countdown', 60, undefined, true, t0),
      t0,
    );
    const paused = pauseTimerPayload(running, t0 + 5_000);

    expect(
      shouldTickStudentClock({
        joined: true,
        session: makeSession({ kind: 'timer', data: running }),
        isPresenterOrCoBoardVisible: false,
        stickyCooldownUntil: 0,
        nowMs: t0 + 5_000,
      }),
    ).toBe(true);

    expect(
      shouldTickStudentClock({
        joined: true,
        session: makeSession({ kind: 'timer', data: paused }),
        isPresenterOrCoBoardVisible: false,
        stickyCooldownUntil: 0,
        nowMs: t0 + 5_000,
      }),
    ).toBe(false);

    const canvasPayload: CanvasBoardPayload = {
      pages: [
        makeCanvasPage([], 'page-idle'),
        makeCanvasPage([makeSoundItem('s1', t0 + 4_000)], 'page-active'),
      ],
      activePageIndex: 1,
    };
    const canvasSession = makeSession({ kind: 'canvas', data: canvasPayload });

    expect(
      shouldTickStudentClock({
        joined: true,
        session: canvasSession,
        isPresenterOrCoBoardVisible: false,
        stickyCooldownUntil: 0,
        nowMs: t0 + 5_000,
      }),
    ).toBe(false);

    expect(
      shouldTickStudentClock({
        joined: true,
        session: canvasSession,
        isPresenterOrCoBoardVisible: true,
        stickyCooldownUntil: 0,
        nowMs: t0 + 5_000,
      }),
    ).toBe(true);

    // Switching back to idle page 0 stops ticks even when presenter/co-board is visible
    const idlePageSession = makeSession({
      kind: 'canvas',
      data: { ...canvasPayload, activePageIndex: 0 },
    });
    expect(
      shouldTickStudentClock({
        joined: true,
        session: idlePageSession,
        isPresenterOrCoBoardVisible: true,
        stickyCooldownUntil: 0,
        nowMs: t0 + 5_000,
      }),
    ).toBe(false);
  });
});

describe('createTimeoutRegistry (Phase 2.4a)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('schedules, fires, and auto-clears completed timeouts', () => {
    vi.useFakeTimers();
    const registry = createTimeoutRegistry();
    const cb = vi.fn();

    expect(registry.size()).toBe(0);
    registry.schedule('feedback', cb, 500);
    expect(registry.size()).toBe(1);

    vi.advanceTimersByTime(499);
    expect(cb).not.toHaveBeenCalled();
    expect(registry.size()).toBe(1);

    vi.advanceTimersByTime(1);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(registry.size()).toBe(0);
  });

  it('replaces an existing pending timeout when scheduled with the same key', () => {
    vi.useFakeTimers();
    const registry = createTimeoutRegistry();
    const first = vi.fn();
    const second = vi.fn();

    registry.schedule('toast', first, 500);
    vi.advanceTimersByTime(300);
    registry.schedule('toast', second, 500);
    expect(registry.size()).toBe(1);

    vi.advanceTimersByTime(250);
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();

    vi.advanceTimersByTime(250);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(registry.size()).toBe(0);
  });

  it('clears individual keys and supports clearAll without firing cancelled callbacks', () => {
    vi.useFakeTimers();
    const registry = createTimeoutRegistry();
    const cbA = vi.fn();
    const cbB = vi.fn();
    const cbC = vi.fn();

    registry.schedule('a', cbA, 200);
    registry.schedule('b', cbB, 400);
    registry.schedule('c', cbC, 600);
    expect(registry.size()).toBe(3);

    registry.clear('missing-key');
    expect(registry.size()).toBe(3);

    registry.clear('b');
    expect(registry.size()).toBe(2);

    vi.advanceTimersByTime(200);
    expect(cbA).toHaveBeenCalledTimes(1);
    expect(registry.size()).toBe(1);

    registry.clearAll();
    expect(registry.size()).toBe(0);

    vi.advanceTimersByTime(1000);
    expect(cbB).not.toHaveBeenCalled();
    expect(cbC).not.toHaveBeenCalled();
  });

  it('allows rescheduling the same key from inside its own callback', () => {
    vi.useFakeTimers();
    const registry = createTimeoutRegistry();
    const second = vi.fn();

    registry.schedule(
      'loop',
      () => {
        registry.schedule('loop', second, 100);
      },
      100,
    );

    vi.advanceTimersByTime(100);
    expect(registry.size()).toBe(1);
    expect(second).not.toHaveBeenCalled();

    vi.advanceTimersByTime(100);
    expect(second).toHaveBeenCalledTimes(1);
    expect(registry.size()).toBe(0);
  });
});
