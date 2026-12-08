export interface SpeakThaiOptions {
  rate?: number;
  lang?: string;
  cancelPrevious?: boolean;
}

/**
 * Announces Thai text via the browser Web Speech API (`speechSynthesis`).
 * Returns `true` when speech is queued, or `false` if unavailable, blank, or failed.
 */
export function speakThaiAnnouncement(text: string, options?: SpeakThaiOptions): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !window.speechSynthesis) {
    return false;
  }
  const trimmed = text.trim();
  if (!trimmed) return false;

  try {
    const synth = window.speechSynthesis;
    if (options?.cancelPrevious !== false) {
      synth.cancel();
    }

    const utter = new SpeechSynthesisUtterance(trimmed);
    utter.lang = options?.lang?.trim() || 'th-TH';

    const rawRate = typeof options?.rate === 'number' && Number.isFinite(options.rate) ? options.rate : 0.98;
    utter.rate = Math.min(2.0, Math.max(0.5, rawRate));

    const voices = synth.getVoices?.() ?? [];
    const thaiVoice = voices.find((v) => v.lang?.toLowerCase().startsWith('th'));
    if (thaiVoice) {
      utter.voice = thaiVoice;
    }

    synth.speak(utter);
    return true;
  } catch {
    return false;
  }
}

/**
 * Speaks Thai text via `speakThaiAnnouncement` for fire-and-forget callers.
 */
export function speakThai(text: string, options?: SpeakThaiOptions): void {
  speakThaiAnnouncement(text, options);
}
