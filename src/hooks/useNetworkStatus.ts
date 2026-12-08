import { useEffect, useRef, useState } from 'react';
import { getSyncMode } from '../services/sync';
import type { SyncMode } from '../services/sync/types';

export type ConnectionState = 'connected' | 'reconnecting' | 'offline-local';

function isLiveRemoteMode(mode: SyncMode): boolean {
  return mode === 'supabase' || mode === 'lan' || mode === 'firebase';
}

export function resolveConnectionState(isOnline: boolean, mode: SyncMode): ConnectionState {
  if (!isOnline && mode !== 'lan') {
    return 'offline-local';
  }
  return isLiveRemoteMode(mode) ? 'connected' : 'offline-local';
}

export function useNetworkStatus(
  onHeartbeat?: () => Promise<void> | void,
  beatKey?: string | null,
) {
  const currentMode = getSyncMode();
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [syncState, setSyncState] = useState<ConnectionState>(() => {
    const initialOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    return resolveConnectionState(initialOnline, currentMode);
  });
  const [lastHeartbeatAt, setLastHeartbeatAt] = useState<number>(Date.now());
  const onHeartbeatRef = useRef(onHeartbeat);
  const hasHeartbeat = Boolean(onHeartbeat);

  useEffect(() => {
    onHeartbeatRef.current = onHeartbeat;
  }, [onHeartbeat]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setSyncState('reconnecting');
      Promise.resolve(onHeartbeatRef.current?.())
        .then(() => {
          setLastHeartbeatAt(Date.now());
          setSyncState(resolveConnectionState(true, getSyncMode()));
        })
        .catch(() => {
          setSyncState('offline-local');
        });
    };

    const handleOffline = () => {
      setIsOnline(false);
      // LAN server still works over local Wi-Fi even without internet
      if (getSyncMode() !== 'lan') {
        setSyncState('offline-local');
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!hasHeartbeat) return;
    let mounted = true;
    const runBeat = async () => {
      try {
        await onHeartbeatRef.current?.();
        if (mounted) {
          setLastHeartbeatAt(Date.now());
          const mode = getSyncMode();
          const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
          setSyncState(resolveConnectionState(online, mode));
        }
      } catch {
        if (mounted) setSyncState('reconnecting');
      }
    };

    void runBeat();
    const timer = window.setInterval(() => {
      void runBeat();
    }, 15000);

    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [hasHeartbeat, beatKey]);

  return {
    isOnline,
    syncState,
    syncMode: getSyncMode(),
    lastHeartbeatAt,
  };
}
