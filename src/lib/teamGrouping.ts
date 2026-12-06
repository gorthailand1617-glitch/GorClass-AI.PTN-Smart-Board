import type { AttendanceDoc, PickedStudentRef } from '../types';

export interface ClassroomTeam {
  id: string;
  name: string;
  members: Array<{ id: string; no: string; nickname: string }>;
}

const TEAM_NAMES = [
  'ทีมมินต์',
  'ทีมตะวัน',
  'ทีมปะการัง',
  'ทีมไพลิน',
  'ทีมอัญชัน',
  'ทีมมะลิ',
  'ทีมทับทิม',
  'ทีมมรกต',
];

export function buildBalancedTeams(
  roster: PickedStudentRef[],
  attendance: AttendanceDoc[],
  teamCount: number,
  seedRandom = Math.random,
): ClassroomTeam[] {
  const safeCount = Math.max(2, Math.min(8, Math.round(teamCount) || 2));

  // Merge checked-in attendance + teacher roster uniquely by student number/nickname
  const seen = new Set<string>();
  const pool: Array<{ id: string; no: string; nickname: string }> = [];

  for (const st of attendance) {
    const key = `${st.no.trim()}:${st.nickname.trim()}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    pool.push({ id: st.sid, no: st.no, nickname: st.nickname });
  }
  for (const r of roster) {
    const key = `${r.no.trim()}:${r.nickname.trim()}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    pool.push({ id: r.sid, no: r.no, nickname: r.nickname });
  }

  // Fisher-Yates shuffle
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(seedRandom() * (i + 1));
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }

  const teams: ClassroomTeam[] = Array.from({ length: safeCount }, (_, idx) => ({
    id: `team-${idx + 1}`,
    name: TEAM_NAMES[idx] ?? `ทีมที่ ${idx + 1}`,
    members: [],
  }));

  shuffled.forEach((student, idx) => {
    teams[idx % safeCount].members.push(student);
  });

  return teams;
}
