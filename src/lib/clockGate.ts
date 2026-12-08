import type { CanvasPage, SessionDoc, TimerPayload } from '../types';
import { computeTimerDisplay } from './timerEngine';

/**
 * Duration (ms) after which a remote Sound Meter `liveMeter` snapshot is
 * considered stale and no longer requires active UI clock ticks.
 */
export const SOUND_LIVE_METER_STALE_MS = 3500;

export interface TimeoutRegistry {
  schedule(key: string, fn: () => void, delayMs: number): void;
  clear(key: string): void;
  clearAll(): void;
  size(): number;
}

/**
 * Returns true when the given canvas page has any widget that actively depends
 * on `nowMs` updates (a running timer or a fresh sound liveMeter snapshot).
 */
export function shouldTickCanvasClock(page: CanvasPage | undefined, nowMs: number): boolean {
  if (!page) return false;

  for (const item of page.items) {
    if (item.data.kind === 'timer') {
      if (computeTimerDisplay(item.data.data, nowMs).isRunning) {
        return true;
      }
    } else if (item.data.kind === 'sound') {
      const liveMeter = item.data.data.liveMeter;
      if (
        liveMeter &&
        Number.isFinite(liveMeter.ts) &&
        nowMs - liveMeter.ts < SOUND_LIVE_METER_STALE_MS
      ) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Returns true when StagePage needs its display clock to tick:
 * - Either `activeTimerPayload` (synced timer or offline local timer) is running, or
 * - Stage is online/connected (`!offlineStandby`) and the active canvas page needs ticks.
 */
export function shouldTickStageClock(params: {
  activeTimerPayload: TimerPayload | null;
  activeCanvasPage?: CanvasPage;
  offlineStandby: boolean;
  nowMs: number;
}): boolean {
  const { activeTimerPayload, activeCanvasPage, offlineStandby, nowMs } = params;

  if (activeTimerPayload && computeTimerDisplay(activeTimerPayload, nowMs).isRunning) {
    return true;
  }

  if (!offlineStandby && shouldTickCanvasClock(activeCanvasPage, nowMs)) {
    return true;
  }

  return false;
}

/**
 * Returns true when StudentPage needs its display clock to tick:
 * - Student is joined with a loaded session, AND at least one of:
 *   1. Sticky-note submit cooldown is currently active (`nowMs < stickyCooldownUntil`),
 *   2. Stage is showing a running standalone timer widget,
 *   3. Presenter deck or Co-Board is visible and the active canvas page needs ticks.
 */
export function shouldTickStudentClock(params: {
  joined: boolean;
  session: SessionDoc | null;
  isPresenterOrCoBoardVisible: boolean;
  stickyCooldownUntil: number;
  nowMs: number;
}): boolean {
  const { joined, session, isPresenterOrCoBoardVisible, stickyCooldownUntil, nowMs } = params;

  if (!joined || !session) return false;

  if (nowMs < stickyCooldownUntil) {
    return true;
  }

  if (session.stage.payload.kind === 'timer') {
    if (computeTimerDisplay(session.stage.payload.data, nowMs).isRunning) {
      return true;
    }
  }

  if (isPresenterOrCoBoardVisible && session.stage.payload.kind === 'canvas') {
    const board = session.stage.payload.data;
    const activePage = board.pages[board.activePageIndex] ?? board.pages[0];
    if (shouldTickCanvasClock(activePage, nowMs)) {
      return true;
    }
  }

  return false;
}

/**
 * Creates a keyed timeout registry backed by `globalThis.setTimeout`/`clearTimeout`
 * so transient UI timers replace prior pending timers for the same key and can be
 * bulk-cleared on unmount without relying on `window`.
 */
export function createTimeoutRegistry(): TimeoutRegistry {
  type TimeoutHandle = ReturnType<typeof globalThis.setTimeout>;
  const timers = new Map<string, TimeoutHandle>();

  const clear = (key: string): void => {
    const existing = timers.get(key);
    if (existing !== undefined) {
      globalThis.clearTimeout(existing);
      timers.delete(key);
    }
  };

  const schedule = (key: string, fn: () => void, delayMs: number): void => {
    clear(key);
    const safeDelay = Math.max(0, Number.isFinite(delayMs) ? delayMs : 0);
    const handle = globalThis.setTimeout(() => {
      if (timers.get(key) === handle) {
        timers.delete(key);
      }
      fn();
    }, safeDelay);
    timers.set(key, handle);
  };

  const clearAll = (): void => {
    for (const handle of timers.values()) {
      globalThis.clearTimeout(handle);
    }
    timers.clear();
  };

  const size = (): number => timers.size;

  return { schedule, clear, clearAll, size };
}
