import type { AttendanceDoc, TrafficLightVote, TrafficLightVoter } from '../types';

export interface NamedTrafficVoter {
  sid: string;
  no: string;
  nickname: string;
  vote: TrafficLightVote;
  ts: number;
}

export interface TrafficToastEvent {
  id: string;
  sid: string;
  no: string;
  nickname: string;
  prevVote: TrafficLightVote | null;
  nextVote: TrafficLightVote;
  ts: number;
}

export interface GroupedTrafficVoters {
  green: NamedTrafficVoter[];
  yellow: NamedTrafficVoter[];
  red: NamedTrafficVoter[];
  all: NamedTrafficVoter[];
}

export function groupTrafficVoters(
  voters: TrafficLightVoter[],
  attendance: AttendanceDoc[],
): GroupedTrafficVoters {
  const attendanceMap = new Map<string, AttendanceDoc>();
  for (const row of attendance) {
    attendanceMap.set(row.sid, row);
  }

  const resolved: NamedTrafficVoter[] = voters
    .map((v) => {
      const stu = attendanceMap.get(v.sid);
      return {
        sid: v.sid,
        no: stu?.no ?? '-',
        nickname: stu?.nickname ?? 'นักเรียน',
        vote: v.vote,
        ts: v.ts,
      };
    })
    .sort((a, b) => b.ts - a.ts);

  return {
    green: resolved.filter((v) => v.vote === 'green'),
    yellow: resolved.filter((v) => v.vote === 'yellow'),
    red: resolved.filter((v) => v.vote === 'red'),
    all: resolved,
  };
}

/**
 * Pure diff helper for Teacher Private Layer toast popups.
 * Emits a toast event only when a student votes for the first time or changes their understanding vote.
 */
export function detectTrafficVoteChanges(
  prevMap: Map<string, TrafficLightVote>,
  nextVoters: TrafficLightVoter[],
  attendance: AttendanceDoc[],
): { events: TrafficToastEvent[]; nextMap: Map<string, TrafficLightVote> } {
  const attendanceMap = new Map<string, AttendanceDoc>();
  for (const row of attendance) {
    attendanceMap.set(row.sid, row);
  }

  const nextMap = new Map<string, TrafficLightVote>();
  const events: TrafficToastEvent[] = [];

  for (const v of nextVoters) {
    nextMap.set(v.sid, v.vote);
    const prevVote = prevMap.get(v.sid) ?? null;
    if (prevVote !== v.vote) {
      const stu = attendanceMap.get(v.sid);
      events.push({
        id: `${v.sid}-${v.vote}-${v.ts}`,
        sid: v.sid,
        no: stu?.no ?? '-',
        nickname: stu?.nickname ?? 'นักเรียน',
        prevVote,
        nextVote: v.vote,
        ts: v.ts,
      });
    }
  }

  events.sort((a, b) => b.ts - a.ts);
  return { events, nextMap };
}

export function getTrafficVoteLabel(vote: TrafficLightVote): {
  emoji: string;
  short: string;
  badgeCls: string;
} {
  if (vote === 'green') {
    return {
      emoji: '🟢',
      short: 'เข้าใจดี',
      badgeCls: 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200',
    };
  }
  if (vote === 'yellow') {
    return {
      emoji: '🟡',
      short: 'เริ่มงง',
      badgeCls: 'border-amber-400/40 bg-amber-500/20 text-amber-200',
    };
  }
  return {
    emoji: '🔴',
    short: 'ไม่เข้าใจ',
    badgeCls: 'border-rose-400/40 bg-rose-500/20 text-rose-200',
  };
}
