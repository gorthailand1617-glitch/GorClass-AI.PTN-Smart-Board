import type { TimerPayload, TimerPhase } from '../types';

export interface TimerPreset {
  id: string;
  name: string;
  description: string;
  phases: TimerPhase[];
}

export const TIMER_PRESETS: TimerPreset[] = [
  {
    id: 'think-pair-share',
    name: 'Think-Pair-Share',
    description: 'คิดเดี่ยว 1 นาที → จับคู่ 2 นาที → แชร์ 3 นาที',
    phases: [
      { id: 'think', label: 'คิดเดี่ยว (Think)', durationSec: 60, color: 'cyan' },
      { id: 'pair', label: 'จับคู่แลกเปลี่ยน (Pair)', durationSec: 120, color: 'amber' },
      { id: 'share', label: 'แชร์หน้าชั้น (Share)', durationSec: 180, color: 'emerald' },
    ],
  },
  {
    id: 'quick-sprint',
    name: 'Quick Sprint',
    description: 'ทำโจทย์ 3 นาที → สรุปคำตอบ 1 นาที',
    phases: [
      { id: 'work', label: 'ลงมือทำโจทย์', durationSec: 180, color: 'indigo' },
      { id: 'wrap', label: 'สรุปและตรวจคำตอบ', durationSec: 60, color: 'emerald' },
    ],
  },
  {
    id: 'group-discussion',
    name: 'Group Discussion',
    description: 'วางแผน 2 นาที → ลงมือทำ 5 นาที → นำเสนอ 2 นาที',
    phases: [
      { id: 'plan', label: 'วางแผนกลุ่ม', durationSec: 120, color: 'cyan' },
      { id: 'build', label: 'ร่วมกันลงมือทำ', durationSec: 300, color: 'amber' },
      { id: 'present', label: 'นำเสนอสรุปผล', durationSec: 120, color: 'rose' },
    ],
  },
];

export function createInitialTimerPayload(
  preset: TimerPreset = TIMER_PRESETS[0],
  ttsEnabled = true,
  nowMs = Date.now(),
): TimerPayload {
  const firstPhase = preset.phases[0];
  return {
    mode: 'countdown',
    phases: preset.phases.map((p) => ({ ...p })),
    currentPhaseIndex: 0,
    remainingSec: firstPhase ? firstPhase.durationSec : 60,
    isRunning: false,
    startedAtMs: null,
    updatedAtMs: nowMs,
    ttsEnabled,
  };
}

export function createCustomTimerPayload(
  mode: 'countdown' | 'stopwatch',
  durationSec: number,
  label?: string,
  ttsEnabled = true,
  nowMs = Date.now(),
): TimerPayload {
  const safeDuration =
    mode === 'stopwatch'
      ? Math.max(0, Math.min(86400, Math.round(durationSec)))
      : Math.max(5, Math.min(86400, Math.round(durationSec)));
  return {
    mode,
    phases: [
      {
        id: mode === 'stopwatch' ? 'stopwatch' : 'custom',
        label: label?.trim() || (mode === 'stopwatch' ? 'จับเวลาเดินหน้า' : 'จับเวลากำหนดเอง'),
        durationSec: safeDuration,
        color: mode === 'stopwatch' ? 'indigo' : 'cyan',
      },
    ],
    currentPhaseIndex: 0,
    remainingSec: mode === 'stopwatch' ? 0 : safeDuration,
    isRunning: false,
    startedAtMs: null,
    updatedAtMs: nowMs,
    ttsEnabled,
  };
}

export interface ComputedTimerState {
  phaseIndex: number;
  currentPhase: TimerPhase | null;
  remainingSec: number;
  isRunning: boolean;
  isCompleted: boolean;
  progressRatio: number;
}

/**
 * Pure timestamp-based multi-phase timer calculation.
 * Works identically online and offline without interval drift.
 */
export function computeTimerDisplay(payload: TimerPayload, nowMs = Date.now()): ComputedTimerState {
  const { phases } = payload;
  if (!phases.length) {
    return {
      phaseIndex: 0,
      currentPhase: null,
      remainingSec: 0,
      isRunning: false,
      isCompleted: true,
      progressRatio: 0,
    };
  }

  const rawIdx = Number.isInteger(payload.currentPhaseIndex) ? payload.currentPhaseIndex : 0;
  const safeIndex = Math.min(Math.max(0, rawIdx), phases.length - 1);
  const basePhase = phases[safeIndex];
  const safeDuration = Number.isFinite(basePhase.durationSec)
    ? Math.max(0, basePhase.durationSec)
    : 60;
  const safeRemaining = Number.isFinite(payload.remainingSec)
    ? Math.max(0, payload.remainingSec)
    : safeDuration;
  const safeStartedAt =
    typeof payload.startedAtMs === 'number' && Number.isFinite(payload.startedAtMs)
      ? payload.startedAtMs
      : null;

  // Count-up Stopwatch mode (`remainingSec` holds accumulated elapsed seconds)
  if (payload.mode === 'stopwatch') {
    const liveDelta =
      payload.isRunning && safeStartedAt !== null
        ? Math.max(0, (nowMs - safeStartedAt) / 1000)
        : 0;
    const elapsedSec = Math.floor(safeRemaining + liveDelta);
    const progressRatio =
      safeDuration > 0 ? Math.min(1, elapsedSec / safeDuration) : (elapsedSec % 60) / 60;
    return {
      phaseIndex: 0,
      currentPhase: basePhase,
      remainingSec: elapsedSec,
      isRunning: Boolean(payload.isRunning),
      isCompleted: false,
      progressRatio,
    };
  }

  if (!payload.isRunning || safeStartedAt === null) {
    const clampedRemaining = Math.max(0, Math.min(safeDuration, Math.ceil(safeRemaining)));
    const ratio = safeDuration > 0 ? clampedRemaining / safeDuration : 0;
    return {
      phaseIndex: safeIndex,
      currentPhase: basePhase,
      remainingSec: clampedRemaining,
      isRunning: false,
      isCompleted: safeIndex === phases.length - 1 && clampedRemaining === 0,
      progressRatio: ratio,
    };
  }

  let elapsedSec = Math.max(0, (nowMs - safeStartedAt) / 1000);
  let idx = safeIndex;
  let rem = safeRemaining;

  while (elapsedSec >= rem) {
    elapsedSec -= rem;
    if (idx < phases.length - 1) {
      idx += 1;
      const nextDur = phases[idx].durationSec;
      rem = Number.isFinite(nextDur) ? Math.max(1, nextDur) : 60;
    } else {
      return {
        phaseIndex: phases.length - 1,
        currentPhase: phases[phases.length - 1],
        remainingSec: 0,
        isRunning: false,
        isCompleted: true,
        progressRatio: 0,
      };
    }
  }

  const remainingSec = Math.max(0, Math.ceil(rem - elapsedSec));
  const activePhase = phases[idx];
  const activeDur = Number.isFinite(activePhase.durationSec)
    ? Math.max(0, activePhase.durationSec)
    : 60;
  const progressRatio = activeDur > 0 ? remainingSec / activeDur : 0;

  return {
    phaseIndex: idx,
    currentPhase: activePhase,
    remainingSec,
    isRunning: true,
    isCompleted: false,
    progressRatio,
  };
}

export function startTimerPayload(payload: TimerPayload, nowMs = Date.now()): TimerPayload {
  const computed = computeTimerDisplay(payload, nowMs);
  if (payload.mode === 'stopwatch') {
    return {
      ...payload,
      currentPhaseIndex: 0,
      remainingSec: computed.remainingSec,
      isRunning: true,
      startedAtMs: nowMs,
      updatedAtMs: nowMs,
    };
  }
  if (computed.isCompleted) {
    const first = payload.phases[0];
    return {
      ...payload,
      currentPhaseIndex: 0,
      remainingSec: first ? first.durationSec : 60,
      isRunning: true,
      startedAtMs: nowMs,
      updatedAtMs: nowMs,
    };
  }
  return {
    ...payload,
    currentPhaseIndex: computed.phaseIndex,
    remainingSec: computed.remainingSec,
    isRunning: true,
    startedAtMs: nowMs,
    updatedAtMs: nowMs,
  };
}

export function pauseTimerPayload(payload: TimerPayload, nowMs = Date.now()): TimerPayload {
  const computed = computeTimerDisplay(payload, nowMs);
  return {
    ...payload,
    currentPhaseIndex: computed.phaseIndex,
    remainingSec: computed.remainingSec,
    isRunning: false,
    startedAtMs: null,
    updatedAtMs: nowMs,
  };
}

export function skipTimerPhasePayload(payload: TimerPayload, nowMs = Date.now()): TimerPayload {
  if (payload.mode === 'stopwatch' || !payload.phases.length) return payload;
  const computed = computeTimerDisplay(payload, nowMs);
  const nextIdx = Math.min(payload.phases.length - 1, computed.phaseIndex + 1);
  const nextPhase = payload.phases[nextIdx];
  return {
    ...payload,
    currentPhaseIndex: nextIdx,
    remainingSec: nextPhase.durationSec,
    isRunning: payload.isRunning,
    startedAtMs: payload.isRunning ? nowMs : null,
    updatedAtMs: nowMs,
  };
}

export function resetTimerPayload(payload: TimerPayload, nowMs = Date.now()): TimerPayload {
  if (payload.mode === 'stopwatch') {
    return {
      ...payload,
      currentPhaseIndex: 0,
      remainingSec: 0,
      isRunning: false,
      startedAtMs: null,
      updatedAtMs: nowMs,
    };
  }
  const first = payload.phases[0];
  return {
    ...payload,
    currentPhaseIndex: 0,
    remainingSec: first ? first.durationSec : 60,
    isRunning: false,
    startedAtMs: null,
    updatedAtMs: nowMs,
  };
}

export function formatMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function playPhaseChime(type: 'phase' | 'complete' | 'pick'): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const notes =
      type === 'complete'
        ? [523.25, 659.25, 783.99, 1046.5]
        : type === 'pick'
          ? [587.33, 880]
          : [523.25, 659.25];

    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.12;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.16, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.38);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1200);
  } catch {
    // Ignore audio context block before user interaction
  }
}

/**
 * Distinct urgent dual-tone alarm when classroom sound exceeds teacher threshold.
 */
export function playSoundAlertBeep(): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    [880, 1174.66, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.13;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.24, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.12);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 800);
  } catch {
    // Ignore autoplay restriction
  }
}

export function speakThai(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'th-TH';
    utterance.rate = 0.98;
    const voices = window.speechSynthesis.getVoices();
    const thaiVoice = voices.find((v) => v.lang.toLowerCase().startsWith('th'));
    if (thaiVoice) {
      utterance.voice = thaiVoice;
    }
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore speech synthesis errors on unsupported browsers
  }
}
