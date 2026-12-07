import { useState } from 'react';
import {
  Award,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Hand,
  Image as ImageIcon,
  Link2,
  MessageSquare,
  Monitor,
  RotateCcw,
  Send,
  Star,
  TrafficCone,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { downloadAttendanceCsv } from '../lib/csvExport';
import { isSafeExternalResourceUrl, isSafeMediaImageSrc } from '../lib/mediaParser';
import { formatRosterText, parseRosterText } from '../lib/namePicker';
import type {
  AttendanceDoc,
  PickedStudentRef,
  ResponseDoc,
  SharedResourcePush,
  TrafficLightStats,
} from '../types';
import { TrafficLightPrivatePanel } from './TrafficLightPrivatePanel';

export type DrawerTab =
  | 'traffic'
  | 'hands'
  | 'attendance'
  | 'scores'
  | 'notes'
  | 'resource'
  | 'boards'
  | 'qa'
  | null;

interface TeacherEdgeDrawersProps {
  activeDrawer: DrawerTab;
  onSelectDrawer: (tab: DrawerTab) => void;
  pin: string;
  sessionTitle?: string;
  trafficStats: TrafficLightStats;
  attendance: AttendanceDoc[];
  activityResponses: ResponseDoc[];
  scores: Record<string, number>;
  notesDraft: string;
  answerKeyDraft: string;
  notesSaved: boolean;
  roster: PickedStudentRef[];
  sharedResource: SharedResourcePush | null;
  activePresenterSid: string | null;
  onTogglePresenter: (student: AttendanceDoc | null) => void;
  onResetTrafficLight: () => void;
  onClearHandRaise: (sid?: string) => void;
  onAwardPoint: (sid: string, delta: number) => void;
  onAwardClassPoint: (delta: number) => void;
  onResetScores: () => void;
  onNotesChange: (val: string) => void;
  onAnswerKeyChange: (val: string) => void;
  onSaveRoster: (nextRoster: PickedStudentRef[]) => void;
  onPushResource: (res: SharedResourcePush | null) => void;
  participationBonus?: Record<string, number>;
  onSyncParticipationScores?: () => void;
  onPrintReportPdf?: () => void;
  onShowcaseMiniBoard?: (dataUrl: string, title: string) => void;
  onPinPrivateQuestion?: (text: string) => void;
  onClearActivityResponse?: (actId: string, sid?: string) => void;
}

export function TeacherEdgeDrawers({
  activeDrawer,
  onSelectDrawer,
  pin,
  sessionTitle,
  trafficStats,
  attendance,
  activityResponses,
  scores,
  notesDraft,
  answerKeyDraft,
  notesSaved,
  roster,
  sharedResource,
  activePresenterSid,
  onTogglePresenter,
  onResetTrafficLight,
  onClearHandRaise,
  onAwardPoint,
  onAwardClassPoint,
  onResetScores,
  onNotesChange,
  onAnswerKeyChange,
  onSaveRoster,
  onPushResource,
  participationBonus,
  onSyncParticipationScores,
  onPrintReportPdf,
  onShowcaseMiniBoard,
  onPinPrivateQuestion,
  onClearActivityResponse,
}: TeacherEdgeDrawersProps) {
  const [attQuery, setAttQuery] = useState('');
  const [showRosterEdit, setShowRosterEdit] = useState(false);
  const [rosterDraft, setRosterDraft] = useState(() => formatRosterText(roster));

  const [resTitle, setResTitle] = useState(sharedResource?.title ?? 'ใบงาน / ลิงก์กิจกรรม');
  const [resUrl, setResUrl] = useState(sharedResource?.url ?? '');
  const [resErr, setResErr] = useState<string | null>(null);
  const [rubricBySid, setRubricBySid] = useState<Record<string, 1 | 2 | 3>>({});

  const handQueue = activityResponses
    .filter((r) => r.actId === 'hand_raise')
    .sort((a, b) => a.ts - b.ts);
  const miniBoards = activityResponses
    .filter((r) => r.actId === 'mini_board' && isSafeMediaImageSrc(r.answer))
    .sort((a, b) => b.ts - a.ts);
  const privateQuestions = activityResponses
    .filter((r) => r.actId === 'private_qa' && r.answer.trim().length > 0)
    .sort((a, b) => b.ts - a.ts);
  const attMap = new Map(attendance.map((a) => [a.sid, a]));

  const filteredAttendance = attendance.filter((a) => {
    const q = attQuery.trim().toLowerCase();
    if (!q) return true;
    return a.nickname.toLowerCase().includes(q) || a.no.toLowerCase().includes(q);
  });

  const sortedByScore = [...attendance].sort(
    (a, b) => (scores[b.sid] ?? 0) - (scores[a.sid] ?? 0),
  );

  const handlePushRes = () => {
    setResErr(null);
    if (!isSafeExternalResourceUrl(resUrl)) {
      setResErr('กรุณาใส่ลิงก์ที่ขึ้นต้นด้วย https:// เท่านั้น');
      return;
    }
    onPushResource({
      title: resTitle.trim() || 'ลิงก์จากคุณครู',
      url: resUrl.trim(),
      pushedAt: Date.now(),
    });
  };

  return (
    <>
      {/* Slim Right-Edge Icon Rail (Shown on < lg where LiveClassroomSidebar is hidden) */}
      <div className="flex shrink-0 flex-col items-center gap-2 border-l border-slate-800 bg-slate-950/90 px-1.5 py-3 lg:hidden">
        <button
          type="button"
          onClick={() => onSelectDrawer(activeDrawer === 'traffic' ? null : 'traffic')}
          title="ระดับความเข้าใจสด (Traffic Light)"
          className={`relative flex flex-col items-center gap-0.5 rounded-2xl p-2 text-[10px] font-bold transition ${
            activeDrawer === 'traffic'
              ? 'bg-indigo-600 text-white'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <TrafficCone className="h-4 w-4 text-cyan-300" />
          <span className="font-mono text-[9px] leading-none">
            {trafficStats.green}/{trafficStats.yellow}/{trafficStats.red}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectDrawer(activeDrawer === 'hands' ? null : 'hands')}
          title="คิวยกมือดิจิทัล"
          className={`relative flex flex-col items-center gap-0.5 rounded-2xl p-2 text-[10px] font-bold transition ${
            activeDrawer === 'hands'
              ? 'bg-amber-500 text-slate-950'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Hand className="h-4 w-4" />
          <span className="font-mono text-[9px] leading-none">{handQueue.length}</span>
          {handQueue.length > 0 && (
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-rose-500 animate-ping" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onSelectDrawer(activeDrawer === 'attendance' ? null : 'attendance')}
          title="รายชื่อ & เช็กชื่อ ปถ.05"
          className={`flex flex-col items-center gap-0.5 rounded-2xl p-2 text-[10px] font-bold transition ${
            activeDrawer === 'attendance'
              ? 'bg-cyan-500 text-slate-950'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Users className="h-4 w-4" />
          <span className="font-mono text-[9px] leading-none">{attendance.length}</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectDrawer(activeDrawer === 'scores' ? null : 'scores')}
          title="สรุป & ให้คะแนนนักเรียน"
          className={`flex flex-col items-center gap-0.5 rounded-2xl p-2 text-[10px] font-bold transition ${
            activeDrawer === 'scores'
              ? 'bg-emerald-500 text-slate-950'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Award className="h-4 w-4" />
          <span className="text-[9px] leading-none">คะแนน</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectDrawer(activeDrawer === 'notes' ? null : 'notes')}
          title="โพยการสอนส่วนตัว"
          className={`flex flex-col items-center gap-0.5 rounded-2xl p-2 text-[10px] font-bold transition ${
            activeDrawer === 'notes'
              ? 'bg-indigo-600 text-white'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <FileText className="h-4 w-4" />
          <span className="text-[9px] leading-none">โพย</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectDrawer(activeDrawer === 'resource' ? null : 'resource')}
          title="ส่งลิงก์ / ใบงานเข้ามือถือนักเรียน"
          className={`flex flex-col items-center gap-0.5 rounded-2xl p-2 text-[10px] font-bold transition ${
            activeDrawer === 'resource'
              ? 'bg-cyan-500 text-slate-950'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Link2 className="h-4 w-4" />
          <span className="text-[9px] leading-none">ส่งลิงก์</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectDrawer(activeDrawer === 'boards' ? null : 'boards')}
          title="แกลเลอรีกระดานคำตอบนักเรียน"
          className={`flex flex-col items-center gap-0.5 rounded-2xl p-2 text-[10px] font-bold transition ${
            activeDrawer === 'boards'
              ? 'bg-purple-500 text-white'
              : miniBoards.length > 0
                ? 'bg-purple-500/20 text-purple-200 ring-1 ring-purple-400/50'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <ImageIcon className="h-4 w-4" />
          <span className="font-mono text-[9px] leading-none">{miniBoards.length}</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectDrawer(activeDrawer === 'qa' ? null : 'qa')}
          title="คำถามส่วนตัวจากนักเรียน"
          className={`flex flex-col items-center gap-0.5 rounded-2xl p-2 text-[10px] font-bold transition ${
            activeDrawer === 'qa'
              ? 'bg-rose-500 text-white'
              : privateQuestions.length > 0
                ? 'bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/50'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <MessageSquare className="h-4 w-4" />
          <span className="font-mono text-[9px] leading-none">{privateQuestions.length}</span>
        </button>
      </div>

      {/* Sliding Private Drawer Overlay */}
      {activeDrawer && (
        <aside className="fixed bottom-12 right-14 top-14 z-40 flex w-96 max-w-[calc(100vw-4.5rem)] flex-col overflow-hidden rounded-3xl border border-slate-700/80 bg-slate-950/95 shadow-2xl backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-300">
              🔒 Teacher Private Drawer
            </span>
            <button
              type="button"
              onClick={() => onSelectDrawer(null)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {activeDrawer === 'traffic' && (
              <TrafficLightPrivatePanel
                trafficStats={trafficStats}
                attendance={attendance}
                onReset={onResetTrafficLight}
              />
            )}

            {activeDrawer === 'hands' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-display text-base font-bold text-white">
                      คิวยกมือดิจิทัล ({handQueue.length})
                    </h3>
                    <p className="text-xs text-slate-400">เรียงลำดับก่อน-หลังตามเวลาที่นักเรียนกด</p>
                  </div>
                  {handQueue.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onClearHandRaise()}
                      className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                    >
                      ล้างคิวทั้งหมด
                    </button>
                  )}
                </div>

                {handQueue.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-800 p-8 text-center text-xs text-slate-500">
                    ยังไม่มีนักเรียนกดยกมือถามในขณะนี้
                  </div>
                ) : (
                  <div className="space-y-2">
                    {handQueue.map((item, idx) => {
                      const stu = attMap.get(item.sid);
                      return (
                        <div
                          key={item.sid}
                          className="flex items-center justify-between rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs"
                        >
                          <div>
                            <div className="font-bold text-white">
                              คิวที่ {idx + 1}: #{stu?.no ?? '-'} {stu?.nickname ?? 'นักเรียน'}
                            </div>
                            <div className="text-[11px] text-amber-200/80">
                              {new Date(item.ts).toLocaleTimeString('th-TH', {
                                hour: '2-digit',
                                minute: '2-digit',
                                second: '2-digit',
                              })}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onClearHandRaise(item.sid)}
                            className="rounded-xl bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-500"
                          >
                            ดูแลแล้ว ✓
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {activeDrawer === 'attendance' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-bold text-white">
                      รายชื่อ & เช็กชื่อ ({attendance.length})
                    </h3>
                    <p className="text-xs text-slate-400">ส่งออก CSV พร้อมคะแนนสำหรับ ปถ.05</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {onPrintReportPdf && (
                      <button
                        type="button"
                        onClick={onPrintReportPdf}
                        className="inline-flex items-center gap-1 rounded-xl border border-indigo-400/50 bg-indigo-500/20 px-2.5 py-2 text-xs font-bold text-indigo-100 hover:bg-indigo-500/30"
                        title="สร้างรายงานสรุป Brainstorm + คะแนนเป็น PDF"
                      >
                        <FileText className="h-3.5 w-3.5" /> สรุป PDF
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={attendance.length === 0}
                      onClick={() =>
                        downloadAttendanceCsv(attendance, {
                          pin,
                          title: sessionTitle,
                          scores,
                          participationBonus,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-40"
                    >
                      <Download className="h-3.5 w-3.5" /> CSV ปถ.05
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  value={attQuery}
                  onChange={(e) => setAttQuery(e.target.value)}
                  placeholder="ค้นหาเลขที่ หรือชื่อเล่น..."
                  className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
                />

                <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                  {filteredAttendance.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-800 p-5 text-center text-xs text-slate-500">
                      ยังไม่มีนักเรียนเช็กชื่อเข้าห้อง
                    </div>
                  ) : (
                    filteredAttendance.map((st) => {
                      const isPresenter = activePresenterSid === st.sid;
                      return (
                        <div
                          key={st.sid}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                            isPresenter
                              ? 'border-emerald-400/60 bg-emerald-950/35'
                              : 'border-slate-800 bg-slate-900/70'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="rounded bg-cyan-500/15 px-2 py-0.5 font-mono font-bold text-cyan-300">
                              {st.no}
                            </span>
                            <span className="truncate font-semibold text-white">{st.nickname}</span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onTogglePresenter(isPresenter ? null : st)}
                              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                                isPresenter
                                  ? 'bg-rose-500/25 text-rose-200 hover:bg-rose-500/35'
                                  : 'bg-indigo-600 text-white hover:bg-indigo-500'
                              }`}
                              title={isPresenter ? 'ยึดสิทธิ์คุมจอคืน' : 'อนุญาตให้นักเรียนคนนี้ควบคุมจอใหญ่'}
                            >
                              <Monitor className="h-3 w-3" />
                              {isPresenter ? 'ยึดสิทธิ์คืน' : 'ให้คุมจอ'}
                            </button>
                            <span className="inline-flex items-center gap-1 text-emerald-300">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Class Roster for Randomizer */}
                <div className="border-t border-slate-800 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-300">
                      รายชื่อสำหรับเครื่องมือสุ่ม ({roster.length} คน)
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowRosterEdit((v) => !v)}
                      className="text-xs font-semibold text-cyan-300 hover:underline"
                    >
                      {showRosterEdit ? 'ปิด' : 'แก้ไขรายชื่อ'}
                    </button>
                  </div>
                  {showRosterEdit && (
                    <div className="mt-2 space-y-2">
                      <textarea
                        rows={5}
                        value={rosterDraft}
                        onChange={(e) => setRosterDraft(e.target.value)}
                        className="w-full rounded-xl border border-slate-700 bg-slate-900 p-2.5 font-mono text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const parsed = parseRosterText(rosterDraft);
                          if (parsed.length > 0) {
                            onSaveRoster(parsed);
                            setShowRosterEdit(false);
                          }
                        }}
                        className="w-full rounded-xl bg-cyan-500 py-2 text-xs font-bold text-slate-950"
                      >
                        บันทึกรายชื่อสุ่ม ({parseRosterText(rosterDraft).length} คน)
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeDrawer === 'scores' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-bold text-white">
                      สรุปคะแนน & เสริมแรงรายคน
                    </h3>
                    <p className="text-xs text-slate-400">
                      บันทึกในพื้นที่ส่วนตัวครูและส่งออกคู่กับ CSV ปถ.05
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {onSyncParticipationScores && (
                      <button
                        type="button"
                        disabled={attendance.length === 0}
                        onClick={onSyncParticipationScores}
                        className="rounded-xl border border-cyan-400/50 bg-cyan-500/20 px-2.5 py-1.5 text-xs font-bold text-cyan-100 hover:bg-cyan-500/30 disabled:opacity-40"
                        title="คำนวณและอัปเดตคะแนนมีส่วนร่วมจากกิจกรรมทั้งหมดลง ปถ.05"
                      >
                        + มีส่วนร่วม ปถ.05
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={attendance.length === 0}
                      onClick={() => onAwardClassPoint(1)}
                      className="rounded-xl bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-40"
                    >
                      +1 ทั้งห้อง
                    </button>
                    <button
                      type="button"
                      onClick={onResetScores}
                      className="rounded-xl border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:bg-slate-800"
                      title="รีเซ็ตคะแนน"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {sortedByScore.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-800 p-8 text-center text-xs text-slate-500">
                    รอนักเรียนเช็กชื่อเข้าห้องเพื่อเริ่มให้คะแนน
                  </div>
                ) : (
                  <div className="space-y-2">
                    {sortedByScore.map((st, idx) => {
                      const pts = scores[st.sid] ?? 0;
                      return (
                        <div
                          key={st.sid}
                          className="flex items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/75 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0 flex-1 truncate">
                            <span className="mr-1.5 font-mono text-[11px] text-slate-400">
                              {idx === 0 && pts > 0 ? '🏆' : `${idx + 1}.`}
                            </span>
                            <span className="font-bold text-white">
                              #{st.no} {st.nickname}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onAwardPoint(st.sid, -1)}
                              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-bold text-rose-300 hover:bg-rose-500/20"
                            >
                              -1
                            </button>
                            <span className="min-w-[2.2rem] text-center font-mono text-sm font-extrabold text-emerald-300">
                              {pts}
                            </span>
                            <button
                              type="button"
                              onClick={() => onAwardPoint(st.sid, 1)}
                              className="rounded-lg bg-emerald-600/90 px-2 py-1 font-bold text-white hover:bg-emerald-500"
                            >
                              +1
                            </button>
                            <button
                              type="button"
                              onClick={() => onAwardPoint(st.sid, 5)}
                              className="rounded-lg bg-indigo-600/90 px-2 py-1 font-bold text-white hover:bg-indigo-500"
                            >
                              +5
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {activeDrawer === 'notes' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-white">
                    โพยสอน & เฉลยส่วนตัว
                  </h3>
                  <span className="text-[11px] text-emerald-300">
                    {notesSaved ? 'บันทึกแล้ว' : 'ซิงก์อัตโนมัติ'}
                  </span>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Speaker Notes (เห็นเฉพาะบนแท็บเล็ตครู)
                  </label>
                  <textarea
                    rows={6}
                    value={notesDraft}
                    onChange={(e) => onNotesChange(e.target.value)}
                    placeholder="จดขั้นตอนการสอน จุดเน้น หรือคำถามชวนคิด..."
                    className="w-full rounded-xl border border-slate-800 bg-slate-900 p-3 text-xs text-white outline-none focus:border-indigo-400"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Answer Key (เฉลยส่วนตัว)
                  </label>
                  <textarea
                    rows={4}
                    value={answerKeyDraft}
                    onChange={(e) => onAnswerKeyChange(e.target.value)}
                    placeholder="บันทึกเฉลยไว้ดูเองขณะสอน..."
                    className="w-full rounded-xl border border-slate-800 bg-slate-900 p-3 text-xs text-white outline-none focus:border-emerald-400"
                  />
                </div>
              </div>
            )}

            {activeDrawer === 'resource' && (
              <div className="space-y-4">
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    ส่งลิงก์ / ใบงานเข้ามือถือนักเรียน
                  </h3>
                  <p className="text-xs text-slate-400">
                    ส่งลิงก์ Google Forms, ใบงาน PDF หรือเว็บไซต์ให้เด้งบนหน้าจอนักเรียนทุกคนทันที
                  </p>
                </div>

                {resErr && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 p-2.5 text-xs text-rose-200">
                    {resErr}
                  </div>
                )}

                <input
                  type="text"
                  value={resTitle}
                  onChange={(e) => setResTitle(e.target.value)}
                  placeholder="ชื่อใบงาน / กิจกรรม"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
                <input
                  type="url"
                  value={resUrl}
                  onChange={(e) => setResUrl(e.target.value)}
                  placeholder="https://forms.gle/... หรือ https://..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handlePushRes}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-cyan-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-cyan-400"
                  >
                    <Send className="h-3.5 w-3.5" /> ส่งเข้ามือถือทุกคน
                  </button>
                  {sharedResource && (
                    <button
                      type="button"
                      onClick={() => onPushResource(null)}
                      className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300"
                    >
                      ยกเลิก
                    </button>
                  )}
                </div>

                {sharedResource && isSafeExternalResourceUrl(sharedResource.url) && (
                  <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/30 p-3 text-xs">
                    <div className="font-bold text-emerald-300">กำลังแสดงบนมือถือนักเรียน:</div>
                    <a
                      href={sharedResource.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1 break-all text-cyan-300 underline"
                    >
                      {sharedResource.title} <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  </div>
                )}
              </div>
            )}

            {activeDrawer === 'boards' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-purple-300">
                    แกลเลอรีกระดานนักเรียน ({miniBoards.length})
                  </h3>
                  {miniBoards.length > 0 && onClearActivityResponse && (
                    <button
                      type="button"
                      onClick={() => onClearActivityResponse('mini_board')}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-300 hover:text-rose-300"
                    >
                      ล้างทั้งหมด
                    </button>
                  )}
                </div>
                {miniBoards.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
                    ยังไม่มีนักเรียนส่งภาพวาดจากกระดานส่วนตัว
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-3">
                    {miniBoards.map((mb) => {
                      const stu = attMap.get(mb.sid);
                      const label = stu ? `#${stu.no} ${stu.nickname}` : `นักเรียน`;
                      return (
                        <div
                          key={mb.sid}
                          className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 p-2"
                        >
                          <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-200">
                            <span>{label}</span>
                            <div className="flex items-center gap-1">
                              {onShowcaseMiniBoard && (
                                <button
                                  type="button"
                                  onClick={() => onShowcaseMiniBoard(mb.answer, `ผลงาน: ${label}`)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-500 px-2 py-1 text-[11px] font-bold text-slate-950 hover:bg-cyan-400"
                                >
                                  <Monitor className="h-3 w-3" /> โชว์ขึ้นจอใหญ่
                                </button>
                              )}
                              {onClearActivityResponse && (
                                <button
                                  type="button"
                                  onClick={() => onClearActivityResponse('mini_board', mb.sid)}
                                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-rose-300"
                                  title="ลบ"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                          <img
                            src={mb.answer}
                            alt={label}
                            className="aspect-video w-full rounded-xl border border-slate-800 bg-[#090D16] object-contain"
                          />
                          <div className="mt-1.5 flex items-center justify-between gap-1 text-[11px]">
                            <span className="text-slate-400">Rubric ด่วน:</span>
                            <div className="flex items-center gap-1">
                              {([1, 2, 3] as const).map((stars) => {
                                const current = rubricBySid[mb.sid] ?? 0;
                                const active = current === stars;
                                return (
                                  <button
                                    key={stars}
                                    type="button"
                                    onClick={() => {
                                      const prev = rubricBySid[mb.sid] ?? 0;
                                      const delta = stars - prev;
                                      setRubricBySid((old) => ({ ...old, [mb.sid]: stars }));
                                      if (delta !== 0) {
                                        onAwardPoint(mb.sid, delta);
                                      }
                                    }}
                                    className={`inline-flex items-center gap-0.5 rounded-lg border px-2 py-0.5 font-bold transition ${
                                      active
                                        ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                                        : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-amber-400/50'
                                    }`}
                                    title={`ให้ ${stars} ดาว (+${stars} คะแนน)`}
                                  >
                                    <Star
                                      className={`h-3 w-3 ${
                                        current >= stars ? 'fill-amber-400 text-amber-400' : ''
                                      }`}
                                    />
                                    <span>{stars}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {activeDrawer === 'qa' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-rose-300">
                    คำถามส่วนตัวจากนักเรียน ({privateQuestions.length})
                  </h3>
                  {privateQuestions.length > 0 && onClearActivityResponse && (
                    <button
                      type="button"
                      onClick={() => onClearActivityResponse('private_qa')}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-300 hover:text-rose-300"
                    >
                      ล้างทั้งหมด
                    </button>
                  )}
                </div>
                {privateQuestions.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
                    ยังไม่มีคำถามส่วนตัว (เพื่อนในห้องจะมองไม่เห็นคำถามเหล่านี้)
                  </p>
                ) : (
                  <div className="space-y-2">
                    {privateQuestions.map((pq) => {
                      const stu = attMap.get(pq.sid);
                      const label = stu ? `#${stu.no} ${stu.nickname}` : `นักเรียน`;
                      return (
                        <div
                          key={pq.sid}
                          className="rounded-2xl border border-slate-800 bg-slate-900 p-3 text-xs"
                        >
                          <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-rose-300">
                            <span>{label}</span>
                            <div className="flex items-center gap-1">
                              {onPinPrivateQuestion && (
                                <button
                                  type="button"
                                  onClick={() => onPinPrivateQuestion(pq.answer)}
                                  className="rounded-lg bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/35"
                                >
                                  ปักหมุดขึ้นกระดาน
                                </button>
                              )}
                              {onClearActivityResponse && (
                                <button
                                  type="button"
                                  onClick={() => onClearActivityResponse('private_qa', pq.sid)}
                                  className="rounded p-1 text-slate-400 hover:text-rose-300"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="whitespace-pre-wrap text-slate-100">{pq.answer}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      )}
    </>
  );
}
