import { useCallback, useEffect, useRef, useState } from 'react';

export const SOUND_METER_UI_INTERVAL_MS = 66;

export function shouldCommitSoundMeterFrame(
  lastCommitMs: number,
  nowMs: number,
  intervalMs = SOUND_METER_UI_INTERVAL_MS,
): boolean {
  return nowMs - lastCommitMs >= intervalMs;
}

export interface SoundMeterSnapshot {
  isListening: boolean;
  db: number;
  peakDb: number;
  bars: number[];
  error: string | null;
}

/**
 * Stage-only Microphone Sound Level Meter via Web Audio API.
 * Never invoked on Controller or Student screens.
 */
export function useStageSoundMeter() {
  const [state, setState] = useState<SoundMeterSnapshot>({
    isListening: false,
    db: 32,
    peakDb: 32,
    bars: Array.from({ length: 16 }, () => 8),
    error: null,
  });

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const peakRef = useRef<number>(32);
  const smoothDbRef = useRef<number>(32);
  const lastCommitRef = useRef<number>(-SOUND_METER_UI_INTERVAL_MS);

  const stopListening = useCallback(() => {
    lastCommitRef.current = -SOUND_METER_UI_INTERVAL_MS;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (ctxRef.current) {
      void ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
    }
    setState((prev) => ({
      ...prev,
      isListening: false,
      bars: Array.from({ length: 16 }, () => 8),
    }));
  }, []);

  const startListening = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setState((prev) => ({
        ...prev,
        error: 'เบราว์เซอร์นี้ไม่รองรับการเข้าถึงไมโครโฟน',
      }));
      return;
    }

    stopListening();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        throw new Error('AudioContext unavailable');
      }

      const ctx = new AudioCtx();
      ctxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);

      const timeData = new Uint8Array(analyser.fftSize);
      const freqData = new Uint8Array(analyser.frequencyBinCount);
      peakRef.current = 35;
      smoothDbRef.current = 35;
      lastCommitRef.current = -SOUND_METER_UI_INTERVAL_MS;

      const tick = (frameTime?: number) => {
        analyser.getByteTimeDomainData(timeData);
        analyser.getByteFrequencyData(freqData);

        let sumSquares = 0;
        for (let i = 0; i < timeData.length; i += 1) {
          const normalized = (timeData[i] - 128) / 128;
          sumSquares += normalized * normalized;
        }
        const rms = Math.sqrt(sumSquares / timeData.length);
        // Map RMS [0.001..0.5] roughly into classroom dB scale [30..100]
        const rawDb = rms > 0.0005 ? 20 * Math.log10(rms) + 96 : 30;
        const clampedDb = Math.max(30, Math.min(100, rawDb));
        smoothDbRef.current = smoothDbRef.current * 0.75 + clampedDb * 0.25;
        const roundedDb = Math.round(smoothDbRef.current);

        if (roundedDb > peakRef.current) {
          peakRef.current = roundedDb;
        } else {
          peakRef.current = Math.max(30, peakRef.current - 0.08);
        }

        const now = typeof frameTime === 'number' ? frameTime : performance.now();
        if (shouldCommitSoundMeterFrame(lastCommitRef.current, now)) {
          lastCommitRef.current = now;

          const bars: number[] = [];
          const stride = Math.max(1, Math.floor(freqData.length / 24));
          for (let b = 0; b < 16; b += 1) {
            const val = freqData[b * stride] ?? 0;
            bars.push(Math.max(8, Math.round((val / 255) * 100)));
          }

          setState({
            isListening: true,
            db: roundedDb,
            peakDb: Math.round(peakRef.current),
            bars,
            error: null,
          });
        }

        rafRef.current = requestAnimationFrame(tick);
      };

      setState((prev) => ({ ...prev, isListening: true, error: null }));
      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      stopListening();
      const message =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'ไม่ได้รับอนุญาตให้ใช้ไมโครโฟน กรุณากด Allow ที่แถบ URL ของเบราว์เซอร์'
          : 'ไม่พบอุปกรณ์ไมโครโฟนบนเครื่อง Stage นี้';
      setState((prev) => ({
        ...prev,
        isListening: false,
        error: message,
      }));
    }
  }, [stopListening]);

  useEffect(() => {
    return () => {
      stopListening();
    };
  }, [stopListening]);

  return {
    ...state,
    startListening,
    stopListening,
  };
}
