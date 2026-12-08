import { afterEach, describe, expect, it, vi } from 'vitest';
import { speakThai as speakThaiFromTimer } from '../lib/timerEngine';
import { speakThai, speakThaiAnnouncement } from '../lib/ttsAnnounce';

const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
const originalUtteranceDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  'SpeechSynthesisUtterance',
);

interface MockUtterance {
  text: string;
  lang: string;
  rate: number;
  voice: SpeechSynthesisVoice | null;
}

function setGlobalProp(key: 'window' | 'SpeechSynthesisUtterance', value: unknown): void {
  Object.defineProperty(globalThis, key, {
    value,
    configurable: true,
    writable: true,
    enumerable: true,
  });
}

function restoreGlobalProp(
  key: 'window' | 'SpeechSynthesisUtterance',
  descriptor: PropertyDescriptor | undefined,
): void {
  if (descriptor) {
    Object.defineProperty(globalThis, key, descriptor);
  } else {
    delete (globalThis as Record<string, unknown>)[key];
  }
}

function setupSpeechMocks(options?: {
  voices?: Array<Partial<SpeechSynthesisVoice>>;
  omitGetVoices?: boolean;
  speakImpl?: (utter: MockUtterance) => void;
}) {
  const cancel = vi.fn();
  const speak = vi.fn(options?.speakImpl);
  const voices = (options?.voices ?? []) as SpeechSynthesisVoice[];
  const getVoices = options?.omitGetVoices ? undefined : vi.fn(() => voices);

  const speechSynthesis: Partial<SpeechSynthesis> = {
    cancel,
    speak: speak as SpeechSynthesis['speak'],
    ...(getVoices ? { getVoices } : {}),
  };

  const UtteranceMock = vi.fn(function (this: MockUtterance, text: string) {
    this.text = text;
    this.lang = '';
    this.rate = 1;
    this.voice = null;
  });

  setGlobalProp('window', { speechSynthesis });
  setGlobalProp('SpeechSynthesisUtterance', UtteranceMock);

  return { cancel, speak, getVoices, UtteranceMock };
}

afterEach(() => {
  restoreGlobalProp('window', originalWindowDescriptor);
  restoreGlobalProp('SpeechSynthesisUtterance', originalUtteranceDescriptor);
  vi.restoreAllMocks();
});

describe('ttsAnnounce', () => {
  it('returns false when window is undefined', () => {
    setGlobalProp('window', undefined);
    expect(speakThaiAnnouncement('สวัสดี')).toBe(false);
  });

  it('returns false when speechSynthesis is not in window', () => {
    setGlobalProp('window', {});
    expect(speakThaiAnnouncement('สวัสดี')).toBe(false);
  });

  it('returns false for empty or whitespace-only text without calling speechSynthesis', () => {
    const { cancel, speak } = setupSpeechMocks();
    expect(speakThaiAnnouncement('   \n\t  ')).toBe(false);
    expect(cancel).not.toHaveBeenCalled();
    expect(speak).not.toHaveBeenCalled();
  });

  it('trims text, uses default lang and rate, cancels previous, and speaks', () => {
    const { cancel, speak } = setupSpeechMocks();

    const result = speakThaiAnnouncement('  หมดเวลาแล้วครับ  ');

    expect(result).toBe(true);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(speak).toHaveBeenCalledTimes(1);
    const utter = speak.mock.calls[0][0] as MockUtterance;
    expect(utter.text).toBe('หมดเวลาแล้วครับ');
    expect(utter.lang).toBe('th-TH');
    expect(utter.rate).toBe(0.98);
    expect(utter.voice).toBeNull();
  });

  it('clamps rate to [0.5, 2.0] and falls back to 0.98 for non-finite values', () => {
    const { speak } = setupSpeechMocks();

    speakThaiAnnouncement('ช้ามาก', { rate: 0.1 });
    expect((speak.mock.calls[0][0] as MockUtterance).rate).toBe(0.5);

    speakThaiAnnouncement('เร็วมาก', { rate: 5.0 });
    expect((speak.mock.calls[1][0] as MockUtterance).rate).toBe(2.0);

    speakThaiAnnouncement('ปกติ', { rate: 1.35 });
    expect((speak.mock.calls[2][0] as MockUtterance).rate).toBe(1.35);

    speakThaiAnnouncement('ค่าไม่ถูกต้อง', { rate: Number.NaN });
    expect((speak.mock.calls[3][0] as MockUtterance).rate).toBe(0.98);
  });

  it('respects custom lang and cancelPrevious: false', () => {
    const { cancel, speak } = setupSpeechMocks();

    const result = speakThaiAnnouncement('ทดสอบ', {
      lang: 'th',
      cancelPrevious: false,
    });

    expect(result).toBe(true);
    expect(cancel).not.toHaveBeenCalled();
    const utter = speak.mock.calls[0][0] as MockUtterance;
    expect(utter.lang).toBe('th');
  });

  it('attaches the first Thai voice from getVoices() case-insensitively', () => {
    const enVoice = { name: 'English', lang: 'en-US' };
    const missingLangVoice = { name: 'Unknown' };
    const thaiVoice = { name: 'Premwadee', lang: 'TH-th' };
    const { speak } = setupSpeechMocks({
      voices: [enVoice, missingLangVoice, thaiVoice],
    });

    const result = speakThaiAnnouncement('สวัสดีนักเรียน');

    expect(result).toBe(true);
    const utter = speak.mock.calls[0][0] as MockUtterance;
    expect(utter.voice).toBe(thaiVoice);
  });

  it('handles missing getVoices safely', () => {
    const { speak } = setupSpeechMocks({ omitGetVoices: true });

    expect(speakThaiAnnouncement('ไม่มีรายการเสียง')).toBe(true);
    const utter = speak.mock.calls[0][0] as MockUtterance;
    expect(utter.voice).toBeNull();
  });

  it('returns false when speechSynthesis.speak throws', () => {
    setupSpeechMocks({
      speakImpl: () => {
        throw new Error('Speech failed');
      },
    });

    expect(speakThaiAnnouncement('ทดสอบข้อผิดพลาด')).toBe(false);
  });

  it('delegates speakThai and timerEngine re-export to speakThaiAnnouncement', () => {
    const { speak } = setupSpeechMocks();

    expect(speakThai('เสียงจาก ttsAnnounce', { rate: 1.1 })).toBeUndefined();
    expect(speakThaiFromTimer('เสียงจาก timerEngine', { cancelPrevious: false })).toBeUndefined();

    expect(speak).toHaveBeenCalledTimes(2);
    expect((speak.mock.calls[0][0] as MockUtterance).text).toBe('เสียงจาก ttsAnnounce');
    expect((speak.mock.calls[0][0] as MockUtterance).rate).toBe(1.1);
    expect((speak.mock.calls[1][0] as MockUtterance).text).toBe('เสียงจาก timerEngine');
  });
});
