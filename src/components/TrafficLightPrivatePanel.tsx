import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  detectTrafficVoteChanges,
  getTrafficVoteLabel,
  groupTrafficVoters,
  type TrafficToastEvent,
} from '../lib/trafficLightDiff';
import type { AttendanceDoc, TrafficLightStats, TrafficLightVote } from '../types';

interface TrafficLightPrivatePanelProps {
  trafficStats: TrafficLightStats;
  attendance: AttendanceDoc[];
  onReset: () => void;
}

/**
 * Teacher Private Layer ONLY:
 * Displays live percentage bars, named student roster per understanding level,
 * and transient auto-dismiss toast popups when any student changes their status.
 */
export function TrafficLightPrivatePanel({
  trafficStats,
  attendance,
  onReset,
}: TrafficLightPrivatePanelProps) {
  const [filter, setFilter] = useState<'all' | TrafficLightVote>('all');
  const [toasts, setToasts] = useState<TrafficToastEvent[]>([]);

  const prevVotesRef = useRef<Map<string, TrafficLightVote>>(new Map());
  const prevNonceRef = useRef<number>(trafficStats.resetNonce);
  const timersRef = useRef<Map<string, number>>(new Map());

  const voters = trafficStats.voters ?? [];

  useEffect(() => {
    if (trafficStats.resetNonce !== prevNonceRef.current) {
      prevNonceRef.current = trafficStats.resetNonce;
      prevVotesRef.current = new Map();
      setToasts([]);
      return;
    }

    const { events, nextMap } = detectTrafficVoteChanges(prevVotesRef.current, voters, attendance);
    prevVotesRef.current = nextMap;

    if (events.length === 0) return;

    setToasts((prev) => {
      const existingIds = new Set(prev.map((t) => t.id));
      const fresh = events.filter((e) => !existingIds.has(e.id));
      return [...fresh, ...prev].slice(0, 3);
    });

    for (const ev of events) {
      if (timersRef.current.has(ev.id)) continue;
      const timerId = window.setTimeout(() => {
        setToasts((curr) => curr.filter((t) => t.id !== ev.id));
        timersRef.current.delete(ev.id);
      }, 3500);
      timersRef.current.set(ev.id, timerId);
    }
  }, [voters, attendance, trafficStats.resetNonce]);

  useEffect(() => {
    return () => {
      for (const tid of timersRef.current.values()) {
        window.clearTimeout(tid);
      }
      timersRef.current.clear();
    };
  }, []);

  const grouped = useMemo(() => groupTrafficVoters(voters, attendance), [voters, attendance]);

  const visibleStudents =
    filter === 'all'
      ? grouped.all
      : filter === 'green'
        ? grouped.green
        : filter === 'yellow'
          ? grouped.yellow
          : grouped.red;

  return (
    <>
      {/* Auto-Dismiss Floating Toast Popups (Teacher Screen ONLY) */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed right-4 top-20 z-50 flex w-72 flex-col gap-2"
        >
          {toasts.map((toast) => {
            const nextInfo = getTrafficVoteLabel(toast.nextVote);
            const prevInfo = toast.prevVote ? getTrafficVoteLabel(toast.prevVote) : null;
            return (
              <div
                key={toast.id}
                className={`animate-spotlight rounded-2xl border px-3.5 py-2.5 text-xs shadow-2xl backdrop-blur-xl ${nextInfo.badgeCls}`}
              >
                <div className="flex items-center justify-between gap-2 font-bold">
                  <span>
                    {nextInfo.emoji} เลขที่ {toast.no} • {toast.nickname}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] opacity-90">
                  {prevInfo
                    ? `เปลี่ยนจาก ${prevInfo.short} → ${nextInfo.short}`
                    : `ส่งสถานะ: ${nextInfo.short}`}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="rounded-3xl border border-indigo-500/30 bg-gradient-to-b from-indigo-950/35 to-slate-900/90 p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-indigo-500/20 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-indigo-200 ring-1 ring-indigo-400/30">
              🔒 Private Layer (ครูเห็นคนเดียว)
            </span>
          </div>
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" /> รีเซ็ตไฟ
          </button>
        </div>

        <h2 className="font-display mt-3 text-lg font-bold text-white">
          Traffic Light ความเข้าใจสด
        </h2>
        <p className="text-xs text-slate-400">
          สรุปสัดส่วนและรายชื่อนักเรียนแต่ละระดับความเข้าใจ ({trafficStats.total} คน — จอ Stage และเพื่อนไม่เห็น)
        </p>

        {/* Progress Bars */}
        <div className="mt-4 space-y-3">
          {(
            [
              {
                key: 'green',
                label: 'เข้าใจดีมาก',
                count: trafficStats.green,
                bar: 'bg-emerald-500',
                badge: 'text-emerald-300',
              },
              {
                key: 'yellow',
                label: 'เริ่มงง / ขอช้าลงนิด',
                count: trafficStats.yellow,
                bar: 'bg-amber-400',
                badge: 'text-amber-300',
              },
              {
                key: 'red',
                label: 'ยังไม่เข้าใจ / ขอทวนใหม่',
                count: trafficStats.red,
                bar: 'bg-rose-500',
                badge: 'text-rose-300',
              },
            ] as const
          ).map((item) => {
            const pct =
              trafficStats.total > 0 ? Math.round((item.count / trafficStats.total) * 100) : 0;
            return (
              <div key={item.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">{item.label}</span>
                  <span className={`font-mono font-bold ${item.badge}`}>
                    {item.count} คน ({pct}%)
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-950">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${item.bar}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Live Student Breakdown Filter + Named Chips */}
        <div className="mt-5 border-t border-slate-800/80 pt-4">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: `ทั้งหมด (${grouped.all.length})` },
                { id: 'green', label: `🟢 เข้าใจ (${grouped.green.length})` },
                { id: 'yellow', label: `🟡 เริ่มงง (${grouped.yellow.length})` },
                { id: 'red', label: `🔴 ไม่เข้าใจ (${grouped.red.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition ${
                  filter === tab.id
                    ? 'bg-cyan-500 text-slate-950'
                    : 'border border-slate-800 bg-slate-950 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="mt-3 max-h-40 overflow-y-auto pr-1">
            {visibleStudents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 p-3 text-center text-xs text-slate-500">
                ยังไม่มีรายชื่อในสถานะนี้
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {visibleStudents.map((st) => {
                  const info = getTrafficVoteLabel(st.vote);
                  return (
                    <span
                      key={st.sid}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${info.badgeCls}`}
                    >
                      <span>{info.emoji}</span>
                      <span>
                        #{st.no} {st.nickname}
                      </span>
                      <span className="font-mono text-[10px] opacity-75">
                        {new Date(st.ts).toLocaleTimeString('th-TH', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
