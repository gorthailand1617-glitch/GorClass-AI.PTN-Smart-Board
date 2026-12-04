import { useState } from 'react';
import { Bell, Router, Sliders, X } from 'lucide-react';
import {
  getAvailableSyncModes,
  getSyncMode,
  getSyncModeOverride,
  setSyncModeOverride,
} from '../services/sync';
import { getLanWsUrl, isValidWsUrl, setLanWsUrl } from '../services/sync/lanWsSyncAdapter';
import type { SyncMode } from '../services/sync/types';
import type { TeacherSettings } from '../types';

interface BoardSettingsModalProps {
  settings: TeacherSettings;
  onChangeSettings: (next: TeacherSettings) => void;
  onClose: () => void;
}

export function BoardSettingsModal({
  settings,
  onChangeSettings,
  onClose,
}: BoardSettingsModalProps) {
  const [modeOverride, setModeOverride] = useState<SyncMode | 'auto'>(() => getSyncModeOverride());
  const [lanUrlInput, setLanUrlInput] = useState(() => getLanWsUrl());
  const [lanErr, setLanErr] = useState<string | null>(null);
  const [needReloadHint, setNeedReloadHint] = useState(false);

  const activeMode = getSyncMode();
  const availableModes = getAvailableSyncModes();

  const handleSelectMode = (next: SyncMode | 'auto') => {
    setSyncModeOverride(next);
    setModeOverride(next);
    setNeedReloadHint(true);
  };

  const handleSaveLanUrl = () => {
    const trimmed = lanUrlInput.trim();
    if (trimmed && !isValidWsUrl(trimmed)) {
      setLanErr('URL ต้องขึ้นต้นด้วย ws:// หรือ wss://');
      return;
    }
    setLanErr(null);
    setLanWsUrl(trimmed || null);
    setNeedReloadHint(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 p-6 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2">
            <Sliders className="h-5 w-5 text-cyan-400" />
            <h2 className="font-display text-lg font-bold text-white">
              ตั้งค่ากระดานสอน & การเชื่อมต่อ
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-slate-800 p-2 text-slate-300 hover:bg-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-6">
          {/* 1. Sync Connection */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-cyan-300">
                <Router className="h-4 w-4" />
                โหมดการเชื่อมต่อ (Sync Backend)
              </div>
              <button
                type="button"
                onClick={() => handleSelectMode('auto')}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                  modeOverride === 'auto'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'border border-slate-700 bg-slate-950 text-slate-300'
                }`}
              >
                Auto
              </button>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {availableModes.map((item) => {
                const selected =
                  modeOverride === item.mode || (modeOverride === 'auto' && activeMode === item.mode);
                return (
                  <button
                    key={item.mode}
                    type="button"
                    disabled={!item.available}
                    onClick={() => handleSelectMode(item.mode)}
                    className={`rounded-2xl border p-3 text-left transition ${
                      selected
                        ? 'border-cyan-400/60 bg-cyan-500/15'
                        : 'border-slate-800 bg-slate-950 hover:border-slate-700'
                    } disabled:opacity-40`}
                  >
                    <div className="text-xs font-bold text-white">{item.label}</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">{item.note}</div>
                  </button>
                );
              })}
            </div>

            {(modeOverride === 'lan' || activeMode === 'lan') && (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-indigo-500/30 bg-indigo-950/20 p-3">
                <input
                  type="text"
                  value={lanUrlInput}
                  onChange={(e) => setLanUrlInput(e.target.value)}
                  className="min-w-[200px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs text-cyan-200"
                />
                <button
                  type="button"
                  onClick={handleSaveLanUrl}
                  className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white"
                >
                  บันทึก WS URL
                </button>
                {lanErr && <div className="w-full text-xs text-rose-300">{lanErr}</div>}
              </div>
            )}

            {needReloadHint && (
              <div className="flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs text-amber-200">
                <span>เปลี่ยนโหมดเชื่อมต่อแล้ว — กดรีเฟรชหน้าเพื่อเริ่มเชื่อมต่อโหมดใหม่</span>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="rounded-lg bg-amber-400 px-2.5 py-1 font-bold text-slate-950"
                >
                  รีเฟรชเลย
                </button>
              </div>
            )}
          </section>

          {/* 2. Classroom & Audio Settings */}
          <section className="space-y-3 border-t border-slate-800 pt-4">
            <div className="text-sm font-bold text-cyan-300">การสอนและเสียงแจ้งเตือน</div>
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  { key: 'ttsEnabled', label: 'เปิดเสียงอ่านภาษาไทย (TTS)' },
                  { key: 'soundEffectsEnabled', label: 'เปิดเสียงเอฟเฟกต์แจ้งเตือน' },
                  { key: 'autoApproveComments', label: 'แสดงความคิดเห็นนักเรียนทันที (ไม่กรองก่อน)' },
                ] as const
              ).map(({ key, label }) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-center justify-between rounded-2xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs"
                >
                  <span className="font-semibold text-slate-200">{label}</span>
                  <input
                    type="checkbox"
                    checked={settings[key]}
                    onChange={(e) =>
                      onChangeSettings({ ...settings, [key]: e.target.checked })
                    }
                    className="h-4 w-4 accent-cyan-400"
                  />
                </label>
              ))}
            </div>
          </section>

          {/* 3. Smart Popup Notifications */}
          <section className="space-y-3 border-t border-slate-800 pt-4">
            <div className="flex items-center gap-2 text-sm font-bold text-cyan-300">
              <Bell className="h-4 w-4" />
              ป๊อปอัปแจ้งเตือนมุมขวาบนจอครู
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  { key: 'notifyTraffic', label: '🚦 นักเรียนเปลี่ยนระดับความเข้าใจ' },
                  { key: 'notifyHand', label: '✋ นักเรียนกดยกมือถาม' },
                  { key: 'notifyAttendance', label: '👋 นักเรียนเช็กชื่อเข้าห้องใหม่' },
                  { key: 'notifyComments', label: '💬 นักเรียนส่งความคิดเห็นใหม่' },
                  { key: 'notifyBuzzer', label: '⚡ นักเรียนกดไฟแย่งตอบคนแรก' },
                ] as const
              ).map(({ key, label }) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-center justify-between rounded-2xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs"
                >
                  <span className="font-semibold text-slate-200">{label}</span>
                  <input
                    type="checkbox"
                    checked={settings[key]}
                    onChange={(e) =>
                      onChangeSettings({ ...settings, [key]: e.target.checked })
                    }
                    className="h-4 w-4 accent-cyan-400"
                  />
                </label>
              ))}
            </div>
          </section>
        </div>

        <div className="mt-6 flex justify-end border-t border-slate-800 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-cyan-500 px-6 py-2.5 text-xs font-bold text-slate-950 hover:bg-cyan-400"
          >
            เสร็จสิ้น
          </button>
        </div>
      </div>
    </div>
  );
}
