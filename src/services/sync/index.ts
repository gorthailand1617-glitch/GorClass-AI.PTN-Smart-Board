import { isFirebaseConfigured } from '../../lib/firebase';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  createFirestoreControllerSync,
  createFirestoreStageSync,
  createFirestoreStudentSync,
} from './firestoreSyncAdapter';
import {
  createLanControllerSync,
  createLanStageSync,
  createLanStudentSync,
  deriveLanHttpOrigin,
  getLanWsUrl,
  isLanWsConfigured,
  isMixedContentLanBlocked,
  isValidWsUrl,
  normalizeLanWsInput,
  setLanWsUrl,
} from './lanWsSyncAdapter';
import {
  createLocalControllerSync,
  createLocalStageSync,
  createLocalStudentSync,
} from './localSyncAdapter';
import {
  createSupabaseControllerSync,
  createSupabaseStageSync,
  createSupabaseStudentSync,
} from './supabaseSyncAdapter';
import type { ControllerSyncClient, StageSyncClient, StudentSyncClient, SyncMode } from './types';

const SYNC_OVERRIDE_KEY = 'gorclass_sync_mode_override_v1';

const VALID_MODES = new Set<SyncMode>(['supabase', 'lan', 'firebase', 'local']);

export function getSyncModeOverride(): SyncMode | 'auto' {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const paramMode = params.get('sync')?.trim() as SyncMode | 'auto' | undefined;
    // Use ?sync= ephemerally for current navigation only — never overwrite localStorage from URL
    if (paramMode === 'auto') {
      return 'auto';
    }
    if (paramMode && VALID_MODES.has(paramMode)) {
      return paramMode;
    }

    const stored = window.localStorage.getItem(SYNC_OVERRIDE_KEY)?.trim() as SyncMode | undefined;
    if (stored && VALID_MODES.has(stored)) {
      return stored;
    }
  }

  const envMode = import.meta.env.VITE_SYNC_MODE?.trim() as SyncMode | 'auto' | undefined;
  if (envMode && VALID_MODES.has(envMode as SyncMode)) {
    return envMode as SyncMode;
  }
  return 'auto';
}

export function setSyncModeOverride(mode: SyncMode | 'auto'): void {
  if (typeof window === 'undefined') return;
  if (mode === 'auto') {
    window.localStorage.removeItem(SYNC_OVERRIDE_KEY);
  } else if (VALID_MODES.has(mode)) {
    window.localStorage.setItem(SYNC_OVERRIDE_KEY, mode);
  }
}

export function getSyncMode(): SyncMode {
  const override = getSyncModeOverride();
  if (override !== 'auto') {
    if (override === 'supabase' && !isSupabaseConfigured()) return 'local';
    if (override === 'firebase' && !isFirebaseConfigured()) return 'local';
    return override;
  }

  if (isSupabaseConfigured()) return 'supabase';
  if (isLanWsConfigured()) return 'lan';
  if (isFirebaseConfigured()) return 'firebase';
  return 'local';
}

export function getAvailableSyncModes(): Array<{
  mode: SyncMode;
  label: string;
  available: boolean;
  note: string;
}> {
  return [
    {
      mode: 'supabase',
      label: 'Supabase Cloud (ฟรี)',
      available: isSupabaseConfigured(),
      note: isSupabaseConfigured()
        ? 'พร้อมใช้งาน — Realtime + Postgres + RLS'
        : 'ตั้งค่า VITE_SUPABASE_URL และ VITE_SUPABASE_PUBLISHABLE_KEY (หรือ ANON_KEY) ใน .env',
    },
    {
      mode: 'lan',
      label: 'LAN Classroom Server',
      available: true,
      note: `รันในวง Wi-Fi ห้องเรียน (WS: ${getLanWsUrl()})`,
    },
    {
      mode: 'firebase',
      label: 'Firebase Cloud',
      available: isFirebaseConfigured(),
      note: isFirebaseConfigured()
        ? 'พร้อมใช้งาน — Firestore + Anonymous Auth'
        : 'ตั้งค่า VITE_FIREBASE_* ใน .env',
    },
    {
      mode: 'local',
      label: 'Local Browser Sync',
      available: true,
      note: 'ซิงก์ข้ามแท็บในเครื่องเดียวกัน (ทดสอบ/ออฟไลน์)',
    },
  ];
}

export {
  deriveLanHttpOrigin,
  getLanWsUrl,
  isMixedContentLanBlocked,
  isValidWsUrl,
  normalizeLanWsInput,
  setLanWsUrl,
};

export function buildStageUrl(pin?: string, origin?: string): string {
  const baseOrigin =
    origin ?? (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173');
  const cleanPin = pin?.replace(/\D/g, '').slice(0, 4);
  const path = cleanPin && /^\d{4}$/.test(cleanPin) ? `/stage/${cleanPin}` : '/stage';
  const mode = getSyncMode();
  const url = new URL(path, baseOrigin);
  url.searchParams.set('sync', mode);
  if (mode === 'lan') {
    const wsUrl = getLanWsUrl();
    const defaultSameOrigin = `${url.protocol === 'https:' ? 'wss:' : 'ws:'}//${url.host}/ws`;
    if (wsUrl && wsUrl !== defaultSameOrigin && isValidWsUrl(wsUrl)) {
      url.searchParams.set('ws', wsUrl);
    }
  }
  return url.toString();
}

export function buildStudentJoinUrl(pin: string, origin?: string): string {
  const baseOrigin =
    origin ?? (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173');
  const mode = getSyncMode();
  const url = new URL(`/join`, baseOrigin);
  url.searchParams.set('pin', pin);
  url.searchParams.set('sync', mode);
  if (mode === 'lan') {
    const wsUrl = getLanWsUrl();
    const defaultSameOrigin = `${url.protocol === 'https:' ? 'wss:' : 'ws:'}//${url.host}/ws`;
    if (wsUrl && wsUrl !== defaultSameOrigin && isValidWsUrl(wsUrl)) {
      url.searchParams.set('ws', wsUrl);
    }
  }
  return url.toString();
}

export function createControllerSync(): ControllerSyncClient {
  const mode = getSyncMode();
  if (mode === 'supabase') return createSupabaseControllerSync();
  if (mode === 'lan') return createLanControllerSync();
  if (mode === 'firebase') return createFirestoreControllerSync();
  return createLocalControllerSync();
}

export function createStageSync(): StageSyncClient {
  const mode = getSyncMode();
  if (mode === 'supabase') return createSupabaseStageSync();
  if (mode === 'lan') return createLanStageSync();
  if (mode === 'firebase') return createFirestoreStageSync();
  return createLocalStageSync();
}

export function createStudentSync(): StudentSyncClient {
  const mode = getSyncMode();
  if (mode === 'supabase') return createSupabaseStudentSync();
  if (mode === 'lan') return createLanStudentSync();
  if (mode === 'firebase') return createFirestoreStudentSync();
  return createLocalStudentSync();
}
