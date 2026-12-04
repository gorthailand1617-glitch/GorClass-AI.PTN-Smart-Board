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
      <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-500/15 px-3 py-1 text-xs font-medium text-cyan-200">
        <RefreshCw className="h-3.5 w-3.5 animate-spin text-cyan-300" />
        กำลังเชื่อมต่อใหม่...
      </span>
    );
  }

  if (syncMode === 'lan') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/35 bg-indigo-500/15 px-3 py-1 text-xs font-medium text-indigo-200">
        <Router className="h-3.5 w-3.5 text-indigo-300" />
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
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/15 px-3 py-1 text-xs font-medium text-amber-200">
        {isOnline && syncMode === 'local' ? (
          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
        ) : (
          <WifiOff className="h-3.5 w-3.5 text-amber-300" />
        )}
        {label}
      </span>
    );
  }

  const cloudLabel = syncMode === 'supabase' ? 'Supabase Cloud Sync' : 'Firebase Cloud Sync';

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-200">
      <Cloud className="h-3.5 w-3.5 text-emerald-300" />
      {cloudLabel}
    </span>
  );
}
