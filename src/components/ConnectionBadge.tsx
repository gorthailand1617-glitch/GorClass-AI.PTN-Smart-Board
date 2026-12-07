import { Cloud, RefreshCw, Router, WifiOff } from 'lucide-react';
import type { ConnectionState } from '../hooks/useNetworkStatus';
import type { SyncMode } from '../services/sync/types';

interface ConnectionBadgeProps {
  syncState: ConnectionState;
  syncMode: SyncMode;
  isOnline: boolean;
}

export function ConnectionBadge({ syncState, syncMode, isOnline }: ConnectionBadgeProps) {
  if (syncState === 'reconnecting') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-sun bg-sun-soft px-3 py-1 text-xs font-bold text-ink">
        <RefreshCw className="h-3.5 w-3.5 animate-spin text-ink" />
        กำลังเชื่อมต่อใหม่...
      </span>
    );
  }

  if (syncMode === 'lan') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-ink/30 bg-paper px-3 py-1 text-xs font-bold text-ink">
        <Router className="h-3.5 w-3.5 text-ink" />
        LAN Classroom Server
      </span>
    );
  }

  if (!isOnline || syncState === 'offline-local') {
    const label =
      syncMode === 'local' && isOnline
        ? 'Local Browser Sync (พร้อมใช้งาน)'
        : 'Offline Fallback (ทำงานในเครื่อง)';
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-sun bg-sun-soft px-3 py-1 text-xs font-bold text-ink">
        {isOnline && syncMode === 'local' ? (
          <span className="h-2 w-2 rounded-full bg-mint animate-pulse" />
        ) : (
          <WifiOff className="h-3.5 w-3.5 text-ink" />
        )}
        {label}
      </span>
    );
  }

  const cloudLabel = syncMode === 'supabase' ? 'Supabase Cloud Sync' : 'Firebase Cloud Sync';

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-mint/70 bg-mint-soft px-3 py-1 text-xs font-bold text-ink">
      <Cloud className="h-3.5 w-3.5 text-ink" />
      {cloudLabel}
    </span>
  );
}
