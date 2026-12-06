import { useState } from 'react';
import { Plus, Shuffle, Users2, X } from 'lucide-react';
import { buildBalancedTeams, type ClassroomTeam } from '../lib/teamGrouping';
import type { AttendanceDoc, PickedStudentRef } from '../types';

interface TeamGroupingModalProps {
  open: boolean;
  roster: PickedStudentRef[];
  attendance: AttendanceDoc[];
  scores: Record<string, number>;
  onAwardPoint: (sid: string, delta: number) => void;
  onPlaceTeamsSticky?: (teams: ClassroomTeam[]) => void;
  onClose: () => void;
}

export function TeamGroupingModal({
  open,
  roster,
  attendance,
  scores,
  onAwardPoint,
  onPlaceTeamsSticky,
  onClose,
}: TeamGroupingModalProps) {
  const [teamCount, setTeamCount] = useState(4);
  const [teams, setTeams] = useState<ClassroomTeam[]>(() =>
    buildBalancedTeams(roster, attendance, 4),
  );

  if (!open) return null;

  const handleShuffle = (count = teamCount) => {
    setTeams(buildBalancedTeams(roster, attendance, count));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-line bg-paper p-5 text-ink shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
          <div className="flex items-center gap-2">
            <Users2 className="h-5 w-5 text-ink" />
            <div>
              <h3 className="font-display text-lg font-extrabold text-ink">
                จัดกลุ่ม / ผังที่นั่ง & คะแนนทีม
              </h3>
              <p className="text-xs text-muted">
                ดึงรายชื่อจากเช็กชื่อและรายชื่อห้องอัตโนมัติ (บวกคะแนนให้ทั้งกลุ่มได้ใน 1 คลิก)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างจัดกลุ่ม"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-white text-ink hover:bg-line/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold text-ink">จำนวนกลุ่ม:</span>
            {[2, 3, 4, 5, 6, 8].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => {
                  setTeamCount(n);
                  handleShuffle(n);
                }}
                className={`min-h-[36px] min-w-[36px] rounded-xl border px-2.5 text-xs font-bold ${
                  teamCount === n
                    ? 'border-ink bg-ink text-paper'
                    : 'border-line bg-white text-ink hover:bg-sun-soft/60'
                }`}
              >
                {n}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleShuffle(teamCount)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-sun px-3.5 text-xs font-extrabold text-ink hover:bg-sun/90"
            >
              <Shuffle className="h-3.5 w-3.5" />
              สุ่มจัดกลุ่มใหม่
            </button>
            {onPlaceTeamsSticky && (
              <button
                type="button"
                onClick={() => {
                  onPlaceTeamsSticky(teams);
                  onClose();
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-ink px-3.5 text-xs font-bold text-paper hover:bg-ink/90"
              >
                วางผังกลุ่มบนกระดาน
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {teams.map((team) => {
            const teamTotal = team.members.reduce((sum, m) => sum + (scores[m.id] ?? 0), 0);
            return (
              <div key={team.id} className="rounded-2xl border border-line bg-white p-3.5 shadow-xs">
                <div className="flex items-center justify-between border-b border-line pb-2">
                  <div>
                    <div className="font-display text-sm font-extrabold text-ink">{team.name}</div>
                    <div className="text-[11px] font-semibold text-muted">
                      สมาชิก {team.members.length} คน • คะแนนรวม {teamTotal}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={team.members.length === 0}
                    onClick={() => team.members.forEach((m) => onAwardPoint(m.id, 1))}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-mint-soft px-2.5 text-xs font-bold text-ink hover:bg-mint disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    +1 ทั้งทีม
                  </button>
                </div>

                {team.members.length === 0 ? (
                  <p className="mt-2 text-xs text-muted">ยังไม่มีสมาชิก</p>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {team.members.map((m) => (
                      <span
                        key={m.id}
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-paper px-2 py-1 text-xs font-semibold text-ink"
                      >
                        #{m.no} {m.nickname}
                        {(scores[m.id] ?? 0) > 0 && (
                          <span className="rounded bg-mint-soft px-1 font-mono text-[10px] font-bold">
                            +{scores[m.id]}
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
