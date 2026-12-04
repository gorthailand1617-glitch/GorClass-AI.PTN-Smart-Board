import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Monitor,
  Router,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tablet,
  Timer,
  Volume2,
  WifiOff,
} from 'lucide-react';
import { BrandFooter } from '../components/BrandFooter';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import {
  getAvailableSyncModes,
  getSyncModeOverride,
  setSyncModeOverride,
} from '../services/sync';
import { getLanWsUrl, isValidWsUrl, setLanWsUrl } from '../services/sync/lanWsSyncAdapter';
import type { SyncMode } from '../services/sync/types';

export function LandingPage() {
  const navigate = useNavigate();
  const { isOnline, syncState, syncMode } = useNetworkStatus();
  const [quickPin, setQuickPin] = useState('');
  const [modeOverride, setModeOverride] = useState<SyncMode | 'auto'>(() => getSyncModeOverride());
  const [lanUrlInput, setLanUrlInput] = useState<string>(() => getLanWsUrl());
  const [lanSaved, setLanSaved] = useState(false);
  const [lanUrlError, setLanUrlError] = useState<string | null>(null);
  const availableModes = getAvailableSyncModes();

  const handleSelectMode = (next: SyncMode | 'auto') => {
    setSyncModeOverride(next);
    setModeOverride(next);
  };

  const handleSaveLanUrl = () => {
    const trimmed = lanUrlInput.trim();
    if (trimmed && !isValidWsUrl(trimmed)) {
      setLanUrlError('URL ต้องขึ้นต้นด้วย ws:// หรือ wss:// และมีชื่อโฮสต์ที่ถูกต้อง');
      setLanSaved(false);
      return;
    }
    setLanUrlError(null);
    setLanWsUrl(trimmed || null);
    setLanSaved(true);
    window.setTimeout(() => setLanSaved(false), 1800);
  };

  const cleanPin = quickPin.replace(/\D/g, '').slice(0, 4);

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (cleanPin.length === 4) {
      navigate(`/join?pin=${cleanPin}`);
    } else {
      navigate('/join');
    }
  };

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-950/60 via-slate-950 to-slate-950 text-slate-100 flex flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 to-indigo-600 shadow-lg shadow-cyan-500/20">
            <Sparkles className="h-6 w-6 text-slate-950" />
          </div>
          <div>
            <div className="font-display text-lg font-bold tracking-tight text-white">
              GorClass AI <span className="text-cyan-400">/ PTN Smart Board</span>
            </div>
            <div className="text-xs text-slate-400">Smart Classroom Command Center • MVP Phase 1</div>
          </div>
        </div>
        <ConnectionBadge syncState={syncState} syncMode={syncMode} isOnline={isOnline} />
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-6 pb-12 pt-4">
        {/* Hero Bento Banner */}
        <section className="relative overflow-hidden rounded-3xl border border-slate-800/90 bg-slate-900/60 p-8 shadow-2xl backdrop-blur-xl md:p-10">
          <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-cyan-500/10 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-indigo-500/10 blur-3xl" />

          <div className="relative grid gap-8 lg:grid-cols-[1.3fr_0.9fr] lg:items-center">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/25 bg-cyan-500/10 px-3.5 py-1 text-xs font-semibold text-cyan-300">
                <ShieldCheck className="h-4 w-4" />
                3-Screen Ecosystem • Strict PDPA & Role Isolation
              </div>
              <h1 className="font-display mt-4 text-3xl font-extrabold leading-tight text-white md:text-5xl">
                เปลี่ยนห้องเรียนให้ลื่นไหล
                <span className="block bg-gradient-to-r from-cyan-300 via-sky-300 to-indigo-300 bg-clip-text text-transparent">
                  คุมทั้งห้องจาก iPad ในมือครู
                </span>
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-300">
                เชื่อม 3 หน้าจอเข้าด้วยกันในไม่กี่วินาที — ครูเดินสอนอิสระ จอใหญ่หน้าห้องคมชัดสูง Read-Only
                และนักเรียนร่วมตอบเช็กชื่อได้ทันทีด้วยรหัส PIN 4 หลัก
              </p>

              <div className="mt-6 flex flex-wrap gap-3 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
                  <Timer className="h-4 w-4 text-cyan-400" />
                  Multi-phase Timer + TTS
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
                  <Volume2 className="h-4 w-4 text-emerald-400" />
                  Stage Sound Level Meter
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
                  <WifiOff className="h-4 w-4 text-amber-400" />
                  Offline-First Fallback
                </span>
              </div>
            </div>

            {/* Quick PIN Shortcut */}
            <form
              onSubmit={handleJoinSubmit}
              className="rounded-2xl border border-slate-800 bg-slate-950/80 p-6 shadow-inner"
            >
              <div className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                เข้าห้องเรียนทันทีด้วย PIN
              </div>
              <p className="mt-1 text-sm text-slate-400">
                กรอกรหัส PIN 4 หลักเพื่อเปิดจอ Stage หรือหน้าจอนักเรียน
              </p>
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={cleanPin}
                onChange={(e) => setQuickPin(e.target.value)}
                placeholder="เช่น 4829"
                className="mt-4 w-full rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3.5 text-center font-mono text-3xl font-extrabold tracking-[0.35em] text-white outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30"
              />
              <div className="mt-4 grid grid-cols-2 gap-3">
                <button
                  type="submit"
                  className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-cyan-500/20 transition hover:brightness-110 active:scale-[0.98]"
                >
                  เข้าเรียน (Student)
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate(cleanPin.length === 4 ? `/stage/${cleanPin}` : '/stage')}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-800 active:scale-[0.98]"
                >
                  เปิดจอ Stage
                </button>
              </div>
            </form>
          </div>
        </section>

        {/* 3 Role Bento Cards */}
        <section className="grid gap-5 md:grid-cols-3">
          <Link
            to="/controller"
            className="group flex flex-col justify-between rounded-3xl border border-indigo-500/30 bg-gradient-to-b from-indigo-950/60 to-slate-900/90 p-7 transition duration-200 hover:-translate-y-1 hover:border-indigo-400/60 hover:shadow-xl hover:shadow-indigo-500/15"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-400/30">
                  <Tablet className="h-6 w-6" />
                </div>
                <span className="rounded-full bg-indigo-500/20 px-3 py-1 text-xs font-semibold text-indigo-200">
                  สำหรับครู (iPad)
                </span>
              </div>
              <h2 className="font-display mt-5 text-xl font-bold text-white">Teacher Controller</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                สร้างห้องรับรหัส PIN 4 หลัก คุม Blackout, Lock คำตอบ, จับเวลาหลายขั้น, สุ่มชื่อไม่ซ้ำ
                และดูผล Traffic Light + โพยสอนส่วนตัว
              </p>
            </div>
            <div className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-indigo-300 group-hover:text-indigo-200">
              เปิดหน้าจอครู (/controller)
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </Link>

          <Link
            to="/stage"
            className="group flex flex-col justify-between rounded-3xl border border-cyan-500/30 bg-gradient-to-b from-cyan-950/50 to-slate-900/90 p-7 transition duration-200 hover:-translate-y-1 hover:border-cyan-400/60 hover:shadow-xl hover:shadow-cyan-500/15"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-400/30">
                  <Monitor className="h-6 w-6" />
                </div>
                <span className="rounded-full bg-cyan-500/20 px-3 py-1 text-xs font-semibold text-cyan-200">
                  จอหน้าห้อง (Read-Only)
                </span>
              </div>
              <h2 className="font-display mt-5 text-xl font-bold text-white">Stage Display</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                แสดง QR Code, นาฬิกาจับเวลา, สุ่มชื่อ, ตัววัดระดับเสียงด้วยไมค์ฝั่งจอ และโหมดสำรองออฟไลน์
                ปลอดภัยไม่หลุดโพยครู
              </p>
            </div>
            <div className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-cyan-300 group-hover:text-cyan-200">
              เปิดจอใหญ่หน้าห้อง (/stage)
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </Link>

          <Link
            to="/join"
            className="group flex flex-col justify-between rounded-3xl border border-emerald-500/30 bg-gradient-to-b from-emerald-950/50 to-slate-900/90 p-7 transition duration-200 hover:-translate-y-1 hover:border-emerald-400/60 hover:shadow-xl hover:shadow-emerald-500/15"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30">
                  <Smartphone className="h-6 w-6" />
                </div>
                <span className="rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-200">
                  นักเรียน (ไม่ต้องล็อกอิน)
                </span>
              </div>
              <h2 className="font-display mt-5 text-xl font-bold text-white">Student View</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                กรอกชื่อเล่น/เลขที่เพื่อเช็กชื่ออัตโนมัติ (PDPA-Safe) กดไฟสัญญาณความเข้าใจ
                และติดตามกิจกรรมบนจอแบบ Real-time
              </p>
            </div>
            <div className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-emerald-300 group-hover:text-emerald-200">
              เปิดหน้าจอนักเรียน (/join)
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </Link>
        </section>

        {/* Sync Backend Selector (Free Cloud / LAN / Local) */}
        <section className="rounded-3xl border border-slate-800/90 bg-slate-900/65 p-6 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Router className="h-5 w-5 text-cyan-400" />
              <div>
                <h2 className="font-display text-base font-bold text-white">
                  โหมดเชื่อมต่อห้องเรียน (Sync Backend)
                </h2>
                <p className="text-xs text-slate-400">
                  เลือกได้ทั้ง Supabase (ฟรีไม่ต้องผูกบัตร), LAN WebSocket Server ในห้องเรียน หรือ Local Browser
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleSelectMode('auto')}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                modeOverride === 'auto'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              Auto Detect
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {availableModes.map((item) => {
              const isSelected =
                modeOverride === item.mode || (modeOverride === 'auto' && syncMode === item.mode);
              return (
                <button
                  key={item.mode}
                  type="button"
                  disabled={!item.available}
                  onClick={() => handleSelectMode(item.mode)}
                  className={`rounded-2xl border p-4 text-left transition ${
                    isSelected
                      ? 'border-cyan-400/60 bg-cyan-500/15 ring-1 ring-cyan-400/30'
                      : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                  } disabled:cursor-not-allowed disabled:opacity-45`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-white">{item.label}</span>
                    {isSelected && (
                      <span className="rounded-full bg-cyan-400/20 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                        ใช้งานอยู่
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">{item.note}</p>
                </button>
              );
            })}
          </div>

          {(modeOverride === 'lan' || syncMode === 'lan') && (
            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-indigo-500/30 bg-indigo-950/25 p-4">
              <div className="text-xs font-semibold text-indigo-200">LAN WebSocket URL:</div>
              <input
                type="text"
                value={lanUrlInput}
                onChange={(e) => setLanUrlInput(e.target.value)}
                placeholder="ws://192.168.1.50:4173/ws"
                className="min-w-[240px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-cyan-200 outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                onClick={handleSaveLanUrl}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500"
              >
                {lanSaved ? 'บันทึกแล้ว!' : 'บันทึก URL'}
              </button>
              {lanUrlError && (
                <span className="w-full text-xs font-semibold text-rose-300">{lanUrlError}</span>
              )}
              <span className="w-full text-[11px] text-slate-400">
                รันเซิร์ฟเวอร์ห้องเรียนด้วยคำสั่ง <code className="text-cyan-300">npm run lan:start</code>{' '}
                แล้วเปิด URL Wi-Fi LAN ที่แสดงในเทอร์มินัล
              </span>
            </div>
          )}
        </section>
      </main>

      <BrandFooter />
    </div>
  );
}
