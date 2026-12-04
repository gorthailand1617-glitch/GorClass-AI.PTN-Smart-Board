import type { PickedStudentRef } from '../types';

export const DEFAULT_CLASS_ROSTER: PickedStudentRef[] = [
  { sid: 'roster-1', no: '1', nickname: 'ต้นกล้า' },
  { sid: 'roster-2', no: '2', nickname: 'น้ำฟ้า' },
  { sid: 'roster-3', no: '3', nickname: 'ข้าวปั้น' },
  { sid: 'roster-4', no: '4', nickname: 'ใบบัว' },
  { sid: 'roster-5', no: '5', nickname: 'ภูผา' },
  { sid: 'roster-6', no: '6', nickname: 'มะลิ' },
  { sid: 'roster-7', no: '7', nickname: 'กาฟิวส์' },
  { sid: 'roster-8', no: '8', nickname: 'โมจิ' },
  { sid: 'roster-9', no: '9', nickname: 'สายหมอก' },
  { sid: 'roster-10', no: '10', nickname: 'ปันปัน' },
  { sid: 'roster-11', no: '11', nickname: 'ทีเจ' },
  { sid: 'roster-12', no: '12', nickname: 'อิงดาว' },
];

const ROSTER_STORAGE_KEY = 'gorclass_teacher_roster_v1';

export function loadTeacherRoster(): PickedStudentRef[] {
  if (typeof window === 'undefined') return DEFAULT_CLASS_ROSTER;
  try {
    const raw = window.localStorage.getItem(ROSTER_STORAGE_KEY);
    if (!raw) return DEFAULT_CLASS_ROSTER;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_CLASS_ROSTER;
    return parsed.filter(
      (item): item is PickedStudentRef =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as PickedStudentRef).sid === 'string' &&
        typeof (item as PickedStudentRef).no === 'string' &&
        typeof (item as PickedStudentRef).nickname === 'string',
    );
  } catch {
    return DEFAULT_CLASS_ROSTER;
  }
}

export function saveTeacherRoster(roster: PickedStudentRef[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ROSTER_STORAGE_KEY, JSON.stringify(roster));
  } catch {
    // Ignore quota errors
  }
}

/**
 * Parses lines like "1 ต้นกล้า" or "ต้นกล้า" into clean roster items.
 */
export function parseRosterText(text: string): PickedStudentRef[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return lines.map((line, idx) => {
    const match = line.match(/^(\d+)\s+(.+)$/);
    if (match) {
      return {
        sid: `roster-${idx + 1}-${match[1]}`,
        no: match[1],
        nickname: match[2].trim().slice(0, 40),
      };
    }
    return {
      sid: `roster-${idx + 1}`,
      no: String(idx + 1),
      nickname: line.slice(0, 40),
    };
  });
}

export function formatRosterText(roster: PickedStudentRef[]): string {
  return roster.map((r) => `${r.no} ${r.nickname}`).join('\n');
}

export interface PickResult {
  picked: PickedStudentRef | null;
  remainingPool: PickedStudentRef[];
  nextPickedIds: string[];
  exhausted: boolean;
}

/**
 * Pure no-repeat student picker.
 * Guarantees no student is selected twice until `pickedIds` is reset.
 */
export function pickNextStudent(
  roster: PickedStudentRef[],
  pickedIds: string[],
  randomFn: () => number = Math.random,
): PickResult {
  const pickedSet = new Set(pickedIds);
  const available = roster.filter((student) => !pickedSet.has(student.sid));

  if (available.length === 0) {
    return {
      picked: null,
      remainingPool: [],
      nextPickedIds: [...pickedIds],
      exhausted: true,
    };
  }

  const index = Math.min(available.length - 1, Math.floor(randomFn() * available.length));
  const picked = available[index];
  const remainingPool = available.filter((s) => s.sid !== picked.sid);

  return {
    picked,
    remainingPool,
    nextPickedIds: [...pickedIds, picked.sid],
    exhausted: remainingPool.length === 0,
  };
}
