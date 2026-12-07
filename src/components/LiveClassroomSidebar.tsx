import {
  AlertCircle,
  Award,
  Check,
  CheckCircle2,
  FileText,
  Hand,
  HelpCircle,
  Image as ImageIcon,
  Lightbulb,
  Link2,
  Megaphone,
  MessageSquare,
  Users,
} from 'lucide-react';
import { LESSON_PHASES } from '../lib/lessonFlow';
import type { LessonFlowState, TrafficLightStats } from '../types';
import type { DrawerTab } from './TeacherEdgeDrawers';

interface LiveClassroomSidebarProps {
  trafficStats: TrafficLightStats;
  lessonFlow?: LessonFlowState;
  handRaiseCount: number;
  miniBoardCount: number;
  privateQaCount: number;
  onOpenDrawer: (tab: DrawerTab) => void;
}

export function LiveClassroomSidebar({
  trafficStats,
  lessonFlow,
  handRaiseCount,
  miniBoardCount,
  privateQaCount,
  onOpenDrawer,
}: LiveClassroomSidebarProps) {
  const maxStat = Math.max(1, trafficStats.green, trafficStats.yellow, trafficStats.red);
  const activePhase = lessonFlow?.activePhase ?? 'warm_up';
  const activeIdx = Math.max(
    0,
    LESSON_PHASES.findIndex((p) => p.id === activePhase),
  );

  return (
    <aside className="hidden w-52 shrink-0 flex-col gap-2.5 overflow-y-auto rounded-3xl border border-sky-200/80 bg-white/90 p-2.5 shadow-sm backdrop-blur-md lg:flex">
      {/* Blue Pill Header */}
      <button
        type="button"
        onClick={() => onOpenDrawer('traffic')}
        className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-sky-500 to-blue-600 px-3 py-2 text-sm font-extrabold text-white shadow-sm transition hover:brightness-105"
      >
        <Megaphone className="h-4 w-4 text-amber-200" />
        <span>ห้องเรียนสด</span>
      </button>

      {/* Traffic Light Live Counters */}
      <div className="space-y-1.5">
        <button
          type="button"
          onClick={() => onOpenDrawer('traffic')}
          className="flex w-full items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/90 px-2.5 py-1.5 text-left transition hover:bg-emerald-100"
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            เข้าใจดีเยี่ยม
          </span>
          <span className="font-mono text-sm font-extrabold text-emerald-700">
            {trafficStats.green}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onOpenDrawer('traffic')}
          className="flex w-full items-center justify-between rounded-xl border border-amber-200 bg-amber-50/90 px-2.5 py-1.5 text-left transition hover:bg-amber-100"
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <HelpCircle className="h-4 w-4 text-amber-500" />
            ยังไม่แน่ใจ
          </span>
          <span className="font-mono text-sm font-extrabold text-amber-700">
            {trafficStats.yellow}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onOpenDrawer('traffic')}
          className="flex w-full items-center justify-between rounded-xl border border-rose-200 bg-rose-50/90 px-2.5 py-1.5 text-left transition hover:bg-rose-100"
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <AlertCircle className="h-4 w-4 text-rose-500" />
            ตามไม่ทัน
          </span>
          <span className="font-mono text-sm font-extrabold text-rose-700">
            {trafficStats.red}
          </span>
        </button>
      </div>

      {/* Mini Bar Chart */}
      <div className="flex h-12 items-end justify-center gap-2 rounded-2xl border border-sky-100 bg-sky-50/50 px-4 py-2">
        <div
          style={{ height: `${Math.max(18, Math.round((trafficStats.green / maxStat) * 100))}%` }}
          className="w-5 rounded-t-md bg-emerald-400 transition-all"
          title={`เข้าใจดีเยี่ยม: ${trafficStats.green}`}
        />
        <div
          style={{ height: `${Math.max(18, Math.round((trafficStats.yellow / maxStat) * 100))}%` }}
          className="w-5 rounded-t-md bg-amber-400 transition-all"
          title={`ยังไม่แน่ใจ: ${trafficStats.yellow}`}
        />
        <div
          style={{ height: `${Math.max(18, Math.round((trafficStats.red / maxStat) * 100))}%` }}
          className="w-5 rounded-t-md bg-rose-400 transition-all"
          title={`ตามไม่ทัน: ${trafficStats.red}`}
        />
      </div>

      {/* Today's Activities Card */}
      <div className="rounded-2xl border border-amber-200/80 bg-[#FFFBF0] p-2.5">
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
          <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
          <span>กิจกรรมวันนี้</span>
        </div>
        <div className="space-y-1">
          {LESSON_PHASES.map((p, idx) => {
            const doneOrActive = idx <= activeIdx;
            return (
              <div
                key={p.id}
                className={`flex items-center gap-1.5 text-[11px] font-semibold ${
                  idx === activeIdx ? 'text-sky-700 font-bold' : 'text-slate-600'
                }`}
              >
                <Check
                  className={`h-3 w-3 shrink-0 ${
                    doneOrActive ? 'text-emerald-500' : 'text-slate-300'
                  }`}
                />
                <span className="truncate">{p.hint}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Quick Live Drawer Shortcuts (replaces duplicate right rail on desktop) */}
      <div className="grid grid-cols-3 gap-1 pt-0.5">
        <button
          type="button"
          onClick={() => onOpenDrawer('hands')}
          className="flex flex-col items-center rounded-xl border border-sky-100 bg-sky-50/70 py-1.5 text-[10px] font-bold text-slate-700 hover:bg-sky-100"
        >
          <Hand className="h-3.5 w-3.5 text-amber-500" />
          <span>ยกมือ {handRaiseCount}</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenDrawer('boards')}
          className="flex flex-col items-center rounded-xl border border-sky-100 bg-sky-50/70 py-1.5 text-[10px] font-bold text-slate-700 hover:bg-sky-100"
        >
          <ImageIcon className="h-3.5 w-3.5 text-sky-600" />
          <span>งาน {miniBoardCount}</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenDrawer('qa')}
          className="flex flex-col items-center rounded-xl border border-sky-100 bg-sky-50/70 py-1.5 text-[10px] font-bold text-slate-700 hover:bg-sky-100"
        >
          <MessageSquare className="h-3.5 w-3.5 text-rose-500" />
          <span>ถาม {privateQaCount}</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenDrawer('attendance')}
          className="flex flex-col items-center rounded-xl border border-sky-100 bg-sky-50/70 py-1.5 text-[10px] font-bold text-slate-700 hover:bg-sky-100"
        >
          <Users className="h-3.5 w-3.5 text-emerald-600" />
          <span>รายชื่อ</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenDrawer('scores')}
          className="flex flex-col items-center rounded-xl border border-sky-100 bg-sky-50/70 py-1.5 text-[10px] font-bold text-slate-700 hover:bg-sky-100"
        >
          <Award className="h-3.5 w-3.5 text-amber-500" />
          <span>คะแนน</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenDrawer('notes')}
          className="flex flex-col items-center rounded-xl border border-sky-100 bg-sky-50/70 py-1.5 text-[10px] font-bold text-slate-700 hover:bg-sky-100"
        >
          <FileText className="h-3.5 w-3.5 text-indigo-500" />
          <span>โพย</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenDrawer('resource')}
          className="col-span-3 flex items-center justify-center gap-1.5 rounded-xl border border-sky-100 bg-sky-50/70 py-1.5 text-[10px] font-bold text-slate-700 hover:bg-sky-100"
        >
          <Link2 className="h-3.5 w-3.5 text-sky-600" />
          <span>ส่งลิงก์ / ใบงานให้นักเรียน</span>
        </button>
      </div>
    </aside>
  );
}
