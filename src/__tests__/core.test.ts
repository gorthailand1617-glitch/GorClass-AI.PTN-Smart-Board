import { beforeEach, describe, expect, it } from 'vitest';
import { buildAttendanceCsv, sanitizeCsvCell } from '../lib/csvExport';
import { pickNextStudent } from '../lib/namePicker';
import {
  TIMER_PRESETS,
  computeTimerDisplay,
  createInitialTimerPayload,
  pauseTimerPayload,
  startTimerPayload,
} from '../lib/timerEngine';
import { MAX_UNDO_HISTORY, popUndo, pushUndo } from '../lib/undoStack';
import {
  clearLocalSyncMemoryForTests,
  createLocalControllerSync,
  createLocalStageSync,
  createLocalStudentSync,
  purgeExpiredLocalSessions,
} from '../services/sync/localSyncAdapter';
import type { PickedStudentRef, StageState, TrafficLightStats } from '../types';

describe('timerEngine', () => {
  it('advances smoothly across multi-phase Think-Pair-Share and completes at 0', () => {
    const startMs = 1_000_000;
    const initial = createInitialTimerPayload(TIMER_PRESETS[0], true, startMs); // 60s -> 120s -> 180s
    const running = startTimerPayload(initial, startMs);

    const midPhase1 = computeTimerDisplay(running, startMs + 30_000);
    expect(midPhase1.phaseIndex).toBe(0);
    expect(midPhase1.remainingSec).toBe(30);
    expect(midPhase1.isCompleted).toBe(false);

    const inPhase2 = computeTimerDisplay(running, startMs + 65_000);
    expect(inPhase2.phaseIndex).toBe(1);
    expect(inPhase2.remainingSec).toBe(115);

    const inPhase3 = computeTimerDisplay(running, startMs + 185_000);
    expect(inPhase3.phaseIndex).toBe(2);
    expect(inPhase3.remainingSec).toBe(175);

    const completed = computeTimerDisplay(running, startMs + 365_000);
    expect(completed.isCompleted).toBe(true);
    expect(completed.remainingSec).toBe(0);
    expect(completed.isRunning).toBe(false);
  });

  it('preserves remaining time when paused and resumed', () => {
    const t0 = 5_000_000;
    const initial = createInitialTimerPayload(TIMER_PRESETS[0], false, t0);
    const running = startTimerPayload(initial, t0);
    const paused = pauseTimerPayload(running, t0 + 20_000);
    expect(paused.isRunning).toBe(false);
    expect(paused.remainingSec).toBe(40);

    const resumed = startTimerPayload(paused, t0 + 50_000);
    const check = computeTimerDisplay(resumed, t0 + 60_000);
    expect(check.remainingSec).toBe(30);
  });
});

describe('namePicker', () => {
  it('picks every student once without repeats until exhausted', () => {
    const roster: PickedStudentRef[] = [
      { sid: 's1', no: '1', nickname: 'เอ' },
      { sid: 's2', no: '2', nickname: 'บี' },
      { sid: 's3', no: '3', nickname: 'ซี' },
    ];
    let pickedIds: string[] = [];
    const seen = new Set<string>();

    for (let i = 0; i < 3; i += 1) {
      const res = pickNextStudent(roster, pickedIds, () => 0);
      expect(res.picked).not.toBeNull();
      expect(seen.has(res.picked!.sid)).toBe(false);
      seen.add(res.picked!.sid);
      pickedIds = res.nextPickedIds;
    }

    expect(seen.size).toBe(3);
    const exhausted = pickNextStudent(roster, pickedIds);
    expect(exhausted.picked).toBeNull();
    expect(exhausted.exhausted).toBe(true);
  });
});

describe('csvExport', () => {
  it('prefixes formula-like cells and includes UTF-8 BOM + Thai headers', () => {
    expect(sanitizeCsvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(sanitizeCsvCell('+cmd|calc')).toBe("'+cmd|calc");
    expect(sanitizeCsvCell('  @evil')).toBe("'  @evil");

    const csv = buildAttendanceCsv(
      [
        {
          sid: 'stu-1',
          no: '7',
          nickname: '=HYPERLINK("http://bad")',
          joinedAt: 1_700_000_000_000,
          status: 'present',
        },
      ],
      { pin: '4829', title: 'วิทยาการคำนวณ' },
    );
    expect(csv.startsWith('\uFEFFเลขที่,ชื่อเล่น,สถานะ')).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""http://bad"")"`);
  });
});

describe('undoStack', () => {
  const sampleStage: StageState = {
    widget: 'welcome',
    payload: { kind: 'welcome', data: { title: 'A', subtitle: 'B' } },
    isBlackout: false,
    blackoutMessage: 'วางปากกา มองครู',
    isRevealed: false,
    trafficResetNonce: 0,
    updatedAt: 1,
  };

  it('maintains LIFO order and caps at MAX_UNDO_HISTORY', () => {
    let stack = [] as ReturnType<typeof pushUndo>;
    for (let i = 0; i < MAX_UNDO_HISTORY + 5; i += 1) {
      stack = pushUndo(stack, {
        stage: sampleStage,
        isLocked: false,
        label: `step-${i}`,
        timestamp: i,
      });
    }
    expect(stack).toHaveLength(MAX_UNDO_HISTORY);
    const popped = popUndo(stack);
    expect(popped.snapshot?.label).toBe(`step-${MAX_UNDO_HISTORY + 4}`);
    expect(popped.remaining).toHaveLength(MAX_UNDO_HISTORY - 1);
  });
});

describe('localSyncAdapter role isolation & lock enforcement', () => {
  beforeEach(() => {
    clearLocalSyncMemoryForTests();
  });

  it('isolates private notes/answerKey from Stage & Student, and blocks Traffic Light when locked', async () => {
    const controller = createLocalControllerSync();
    const stage = createLocalStageSync();
    const student = createLocalStudentSync();

    const tid = await controller.getTeacherId();
    const session = await controller.createOrResumeSession({
      pin: '4829',
      title: 'Test Class',
      durationHours: 1,
    });
    expect(session.pin).toBe('4829');

    await controller.savePrivateData('4829', tid, {
      notes: 'โพยลับของครู',
      answerKey: 'คำตอบคือ 42',
    });

    // Stage is read-only and has no method to read private/{tid}
    expect('savePrivateData' in stage).toBe(false);
    expect('subscribePrivateData' in stage).toBe(false);
    expect('updateStage' in stage).toBe(false);

    // Pushing prompt with isRevealed=false must NOT leak answerPreview into stage payload
    await controller.updateStage('4829', {
      ...session.stage,
      widget: 'prompt',
      isRevealed: false,
      payload: {
        kind: 'prompt',
        data: { title: 'Q1', question: '6x7=?', answerPreview: 'should-be-stripped' },
      },
    });
    const stageSession = await stage.getSession('4829');
    expect(stageSession?.stage.payload.kind).toBe('prompt');
    if (stageSession?.stage.payload.kind === 'prompt') {
      expect(stageSession.stage.payload.data.answerPreview).toBeUndefined();
    }

    // Student joins & submits Traffic Light
    await student.joinSession('4829', { sid: 'stu-7', no: '7', nickname: 'น้องต้น' });
    let latestStats: TrafficLightStats | null = null;
    const unsub = controller.subscribeTrafficLight('4829', 0, (s) => {
      latestStats = s;
    });
    await student.submitTrafficLight('4829', 'stu-7', 'yellow', 0);
    expect(latestStats).toMatchObject({ yellow: 1, total: 1 });
    unsub();

    // Lock blocks student submissions
    await controller.setLocked('4829', true);
    await expect(student.submitTrafficLight('4829', 'stu-7', 'green', 0)).rejects.toThrow();

    // Expiration purges session
    purgeExpiredLocalSessions(Date.now() + 2 * 60 * 60 * 1000);
    expect(await stage.getSession('4829')).toBeNull();
  });
});
