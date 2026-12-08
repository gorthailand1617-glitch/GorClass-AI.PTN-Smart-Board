import { describe, expect, it } from 'vitest';
import {
  SOUND_METER_UI_INTERVAL_MS,
  shouldCommitSoundMeterFrame,
} from '../hooks/useStageSoundMeter';
import { resolveConnectionState } from '../hooks/useNetworkStatus';

describe('shouldCommitSoundMeterFrame (Phase 2.3)', () => {
  it('uses 66ms (~15fps) as the default UI commit interval', () => {
    expect(SOUND_METER_UI_INTERVAL_MS).toBe(66);
  });

  it('commits immediately on the first frame from the initial sentinel', () => {
    expect(shouldCommitSoundMeterFrame(-SOUND_METER_UI_INTERVAL_MS, 0)).toBe(true);
    expect(shouldCommitSoundMeterFrame(-SOUND_METER_UI_INTERVAL_MS, 16.6)).toBe(true);
  });

  it('gates frames below the interval and commits at or above the interval', () => {
    expect(shouldCommitSoundMeterFrame(100, 100)).toBe(false);
    expect(shouldCommitSoundMeterFrame(100, 165.9)).toBe(false);
    expect(shouldCommitSoundMeterFrame(100, 166)).toBe(true);
    expect(shouldCommitSoundMeterFrame(100, 200)).toBe(true);
  });

  it('respects a custom intervalMs and guards against non-monotonic timestamps', () => {
    expect(shouldCommitSoundMeterFrame(100, 199, 100)).toBe(false);
    expect(shouldCommitSoundMeterFrame(100, 200, 100)).toBe(true);
    expect(shouldCommitSoundMeterFrame(200, 150)).toBe(false);
  });
});

describe('resolveConnectionState (Phase 2.3)', () => {
  it('resolves online remote modes as connected and online local mode as offline-local', () => {
    expect(resolveConnectionState(true, 'supabase')).toBe('connected');
    expect(resolveConnectionState(true, 'firebase')).toBe('connected');
    expect(resolveConnectionState(true, 'lan')).toBe('connected');
    expect(resolveConnectionState(true, 'local')).toBe('offline-local');
  });

  it('keeps lan connected when browser reports offline, and marks cloud/local modes offline-local', () => {
    expect(resolveConnectionState(false, 'lan')).toBe('connected');
    expect(resolveConnectionState(false, 'supabase')).toBe('offline-local');
    expect(resolveConnectionState(false, 'firebase')).toBe('offline-local');
    expect(resolveConnectionState(false, 'local')).toBe('offline-local');
  });
});
