import { useEffect, useState } from 'react';
import { getSyncMode } from '../services/sync';
import type { SyncMode } from '../services/sync/types';

export type ConnectionState = 'connected' | 'reconnecting' | 'offline-local';

function isLiveRemoteMode(mode: SyncMode): boolean {
  return mode === 'supabase' || mode === 'lan' || mode === 'firebase';
}

export function useNetworkStatus(onHeartbeat?: () => Promise<void> | void) {
  const currentMode = getSyncMode();
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [syncState, setSyncState] = useState<ConnectionState>(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine && currentMode !== 'lan') {
      return 'offline-local';
    }
    return isLiveRemoteMode(currentMode) ? 'connected' : 'offline-local';
  });
  const [lastHeartbeatAt, setLastHeartbeatAt] = useState<number>(Date.now());

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setSyncState('reconnecting');
      Promise.resolve(onHeartbeat?.())
        .then(() => {
          setLastHeartbeatAt(Date.now());
          const mode = getSyncMode();
          setSyncState(isLiveRemoteMode(mode) ? 'connected' : 'offline-local');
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
  }, [onHeartbeat]);

  useEffect(() => {
    if (!onHeartbeat) return;
    let mounted = true;
    const runBeat = async () => {
      try {
        await onHeartbeat();
        if (mounted) {
          setLastHeartbeatAt(Date.now());
          const mode = getSyncMode();
          if (!navigator.onLine && mode !== 'lan') {
            setSyncState('offline-local');
          } else {
            setSyncState(isLiveRemoteMode(mode) ? 'connected' : 'offline-local');
          }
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
  }, [onHeartbeat]);

  return {
    isOnline,
    syncState,
    syncMode: getSyncMode(),
    lastHeartbeatAt,
  };
}
