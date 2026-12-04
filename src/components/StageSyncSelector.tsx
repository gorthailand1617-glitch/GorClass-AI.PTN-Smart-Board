import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AlertTriangle, Cloud, ExternalLink, Router, Sparkles, Wifi } from 'lucide-react';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  deriveLanHttpOrigin,
  getLanWsUrl,
  getSyncMode,
  getSyncModeOverride,
  isMixedContentLanBlocked,
  normalizeLanWsInput,
  setLanWsUrl,
  setSyncModeOverride,
} from '../services/sync';
import type { SyncMode } from '../services/sync/types';

interface StageSyncSelectorProps {
  pin?: string | null;
  compact?: boolean;
  onSyncConfigChanged: (nextMode: SyncMode | 'auto') => void;
}

export function StageSyncSelector({
  pin,
  compact = false,
  onSyncConfigChanged,
}: StageSyncSelectorProps) {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const urlSyncParam = params.get('sync')?.trim() || null;

  const [lanInput, setLanInput] = useState<string>(() => getLanWsUrl());
  const [lanError, setLanError] = useState<string | null>(null);
  const [lanSavedMsg, setLanSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setLanInput(getLanWsUrl());
  }, [location.search]);

  const supabaseAvailable = isSupabaseConfigured();
  const modeOverride = getSyncModeOverride();
  const effectiveMode = getSyncMode();
  const selectedKey: 'auto' | 'supabase' | 'lan' | 'other' = urlSyncParam
    ? effectiveMode === 'supabase'
      ? 'supabase'
      : effectiveMode === 'lan'
        ? 'lan'
        : 'other'
    : modeOverride === 'auto'
      ? 'auto'
      : modeOverride === 'supabase'
        ? 'supabase'
        : modeOverride === 'lan'
          ? 'lan'
          : 'other';

  const handleSelect = (next: 'auto' | 'supabase' | 'lan') => {
    setLanError(null);
    setLanSavedMsg(null);
    setSyncModeOverride(next);
    onSyncConfigChanged(next);
  };

  const handleApplyLanUrl = () => {
    const trimmed = lanInput.trim();
    if (!trimmed) {
      setLanError(null);
      setLanWsUrl(null);
      setLanInput(getLanWsUrl());
      setSyncModeOverride('lan');
      setLanSavedMsg('ใช้ค่าเริ่มต้นแล้ว');
      onSyncConfigChanged('lan');
      return;
    }
    const normalized = normalizeLanWsInput(trimmed);
    if (!normalized) {
      setLanError('รูปแบบไม่ถูกต้อง (ตัวอย่าง: 192.168.1.50:4173 หรือ ws://...)');
      setLanSavedMsg(null);
      return;
    }
    setLanError(null);
    setLanWsUrl(normalized);
    setLanInput(normalized);
    setSyncModeOverride('lan');
    setLanSavedMsg('เชื่อมต่อค่า LAN แล้ว');
    onSyncConfigChanged('lan');
  };

  const showLanPanel = effectiveMode === 'lan' || modeOverride === 'lan';
  const effectiveWsUrl = normalizeLanWsInput(lanInput) ?? getLanWsUrl();
  const mixedBlocked = showLanPanel && isMixedContentLanBlocked(effectiveWsUrl);
  const lanHttpOrigin = showLanPanel ? deriveLanHttpOrigin(effectiveWsUrl) : null;
  const cleanPin = (pin ?? '').replace(/\D/g, '').slice(0, 4);
  const httpStageHref = lanHttpOrigin
    ? `${lanHttpOrigin}${cleanPin.length === 4 ? `/stage/${cleanPin}` : '/stage'}?sync=lan`
    : null;
  const isHttpsVercelDefaultLan =
    showLanPanel &&
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:' &&
    effectiveWsUrl === `wss://${window.location.host}/ws`;

  return (
    <div
      className={`rounded-2xl border border-slate-800 bg-slate-950/75 text-left ${
        compact ? 'p-3' : 'mt-5 p-3.5'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-300">
          <Router className="h-3.5 w-3.5 text-cyan-400" />
          ช่องทางรับสัญญาณจอ Stage
        </div>
        <span className="rounded-full border border-slate-800 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-cyan-300">
          {urlSyncParam
            ? `จากลิงก์: ${effectiveMode === 'lan' ? 'LAN / Wi-Fi' : effectiveMode === 'supabase' ? 'Supabase' : effectiveMode}`
            : `ใช้อยู่: ${effectiveMode === 'lan' ? 'LAN / Wi-Fi' : effectiveMode === 'supabase' ? 'Supabase' : effectiveMode}`}
        </span>
      </div>

      <div className="mt-2.5 grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => handleSelect('auto')}
          className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-bold transition ${
            selectedKey === 'auto'
              ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200'
              : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-700'
          }`}
          title="อิงตามลิงก์หรือโหมดระบบอัตโนมัติ"
        >
          <Sparkles className="h-3 w-3 shrink-0" />
          อัตโนมัติ
        </button>

        <button
          type="button"
          disabled={!supabaseAvailable}
          onClick={() => handleSelect('supabase')}
          className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-bold transition ${
            selectedKey === 'supabase'
              ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
              : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-700'
          } disabled:cursor-not-allowed disabled:opacity-40`}
          title={supabaseAvailable ? 'รับสัญญาณผ่าน Supabase Cloud' : 'ยังไม่ได้ตั้งค่า Supabase'}
        >
          <Cloud className="h-3 w-3 shrink-0" />
          Supabase
        </button>

        <button
          type="button"
          onClick={() => handleSelect('lan')}
          className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-bold transition ${
            selectedKey === 'lan'
              ? 'border-indigo-400/70 bg-indigo-500/25 text-indigo-100'
              : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-700'
          }`}
          title="รับสัญญาณผ่าน Wi-Fi / LAN ภายในห้องเรียน"
        >
          <Wifi className="h-3 w-3 shrink-0" />
          LAN / Wi-Fi
        </button>
      </div>

      {showLanPanel && (
        <div className="mt-2.5 space-y-2 border-t border-slate-800/80 pt-2.5">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={lanInput}
              onChange={(e) => {
                setLanInput(e.target.value);
                setLanError(null);
                setLanSavedMsg(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleApplyLanUrl();
                }
              }}
              placeholder="192.168.1.50:4173 หรือ ws://..."
              aria-label="LAN WebSocket URL"
              className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-[11px] text-cyan-200 outline-none focus:border-indigo-400"
            />
            <button
              type="button"
              onClick={handleApplyLanUrl}
              className="shrink-0 rounded-xl bg-indigo-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-500"
            >
              ใช้ค่านี้
            </button>
          </div>

          {lanError && <p className="text-[11px] text-rose-300">{lanError}</p>}
          {lanSavedMsg && !lanError && <p className="text-[11px] text-emerald-300">{lanSavedMsg}</p>}

          {isHttpsVercelDefaultLan && (
            <p className="text-[11px] text-slate-400">
              กรอก IP เครื่องครูที่รัน LAN Server (เช่น <code className="font-mono text-slate-200">192.168.1.50:4173</code>) แล้วกด &quot;ใช้ค่านี้&quot;
            </p>
          )}

          {mixedBlocked && httpStageHref && lanHttpOrigin && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] text-amber-100">
              <div className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                <div>
                  <span className="font-bold">เบราว์เซอร์บล็อก LAN (ws://) จากหน้า HTTPS</span>
                  <p className="mt-0.5 text-amber-200/85">
                    กดเปิดหน้า Stage ผ่าน HTTP ของเครื่องครูโดยตรง:
                  </p>
                </div>
              </div>
              <a
                href={httpStageHref}
                target="_blank"
                rel="noreferrer"
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-[11px] font-extrabold text-slate-950 hover:bg-amber-300"
              >
                เปิดหน้าจอใหญ่ผ่าน LAN ({lanHttpOrigin})
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
